import { source } from './schema.mjs'
import { migrations } from '../database.mjs'

import { Miniflare, Response as WorkerResponse } from 'miniflare'
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

export async function openFixture(
  t,
  { live = true, browser = false, feeds = new Map(), provider } = {},
) {
  const out = resolve('.cloudflare/output/v1/workers/default')
  const config = JSON.parse(readFileSync(out + '/worker.config.json', 'utf8'))
  const observed = []
  const cost = { limit: 4000, period: 60 }
  const modulesRoot = out + '/bundle'
  const modules = Object.fromEntries(
    readdirSync(modulesRoot, { recursive: true })
      .filter((f) => f.endsWith('.js'))
      .map((f) => [f, { type: 'esm', contents: readFileSync(modulesRoot + '/' + f, 'utf8') }]),
  )
  const env = {
    DB: { type: 'd1', id: 'DB' },
    AUTH_SECRET: { type: 'text', value: randomBytes(32).toString('base64url') },
    DATA_KEY: { type: 'text', value: randomBytes(32).toString('base64url') },
    BRIGHTDATA_KEY: { type: 'text', value: randomBytes(32).toString('hex') },
    BRIGHTDATA_ZONE: config.env.BRIGHTDATA_ZONE,
    BRIGHTDATA_UNLOCKER_ZONE: config.env.BRIGHTDATA_UNLOCKER_ZONE,
    UPSTREAM_HOSTS: {
      type: 'text',
      value: ['api.example.org', ...Array.from(feeds.keys(), (url) => new URL(url).hostname)].join(','),
    },
    LIVE_CAPABLE: { type: 'text', value: live ? 'yes' : 'no' },
    AUTH_LIMIT: { type: 'rate-limit', namespace: '93625', simple: cost },
    API_LIMIT: { type: 'rate-limit', namespace: '93626', simple: cost },
  }
  const outbound = async (req) => {
    const u = new URL(req.url)
    if (provider && u.hostname.endsWith('.brightdata.com')) {
      assert.equal(
        req.headers.get('authorization'),
        u.hostname === 'docs.brightdata.com' ? null : 'Bearer ' + env.BRIGHTDATA_KEY.value,
      )
      return provider(u, req, WorkerResponse)
    }
    observed.push({
      method: req.method,
      url: u.href,
      auth: req.headers.get('authorization'),
      cookie: req.headers.has('cookie'),
    })
    const value = (req.method === 'POST' ? (await req.json()).q : u.searchParams.get('q')) ?? 'data'
    const json = (v, init) => WorkerResponse.json(v, init)
    if (feeds.has(u.href)) return json(feeds.get(u.href))
    if (value === 'slow') await new Promise((r) => setTimeout(r, 220))
    if (value === 'timeout') await new Promise((r) => setTimeout(r, 8500))
    if (value === 'fail') return json({ data: 1 }, { status: 503 })
    if (value === 'redirect') return WorkerResponse.redirect('https://example.org/ignored', 302)
    if (value === 'junk')
      return new WorkerResponse('broken', { headers: { 'content-type': 'application/json' } })
    if (value === 'huge') return json({ data: 'x'.repeat(65537) })
    if (value === 'empty') return json({ other: 1 })
    if (value === 'error') return json({ error: 'unsuitable', data: {} })
    return json({ data: value, sequence: observed.length })
  }
  const mf = new Miniflare({
    host: '127.0.0.1',
    cf: false,
    enableDevRegistry: false,
    logRequests: false,
    workers: [
      {
        config: {
          name: config.name,
          compatibilityDate: config.compatibilityDate,
          compatibilityFlags: config.compatibilityFlags,
          manifest: { mainModule: 'index.js', modulesRoot, modules },
          env,
          ...(browser
            ? {
                assets: {
                  directory: out + '/assets',
                  hasUserWorker: true,
                  ...config.assets,
                },
              }
            : {}),
        },
        dev: { outboundService: { type: 'fetcher', handler: outbound } },
      },
    ],
  })
  t.after(() => mf.dispose())
  const url = (await mf.ready).origin
  const db = await mf.getD1Database('DB')
  await migrateD1(db)
  const first = (q, ...args) =>
    db
      .prepare(q)
      .bind(...args)
      .first()
  const exec = (q, ...args) =>
    db
      .prepare(q)
      .bind(...args)
      .run()
  const backdate = async (guard, q, ...args) => {
    const trigger = await first("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?", guard)
    assert.ok(trigger?.sql)
    return db.batch([
      db.prepare('DROP TRIGGER ' + guard),
      db.prepare(q).bind(...args),
      db.prepare(trigger.sql),
    ])
  }
  const backdateSettlement = (q, ...args) => backdate('call_finish', q, ...args)
  const backdateHold = async (id) => {
    const [, result] = await backdate(
      'call_fixed',
      "UPDATE calls SET created_at=unixepoch()-121 WHERE id=? AND state='reserved'",
      id,
    )
    assert.equal(result.meta.changes, 1)
  }
  return { mf, db, observed, url, first, exec, backdateSettlement, backdateHold }
}

async function migrateD1(db) {
  for (const name of migrations()) {
    const statements = source(name)
      .trim()
      .split(/;\s*\n(?=ALTER TABLE |CREATE |INSERT INTO )/)
    await db.batch(statements.map((s) => db.prepare(s)))
  }
}
