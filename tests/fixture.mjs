import { createClient } from '../scripts/client.mjs'
import { Miniflare, Response as WorkerResponse } from 'miniflare'
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

export async function setup(t, { live = true, browser = false, feeds = new Map(), provider } = {}) {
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
  for (const name of readdirSync('migrations').sort()) {
    const statements = readFileSync('migrations/' + name, 'utf8')
      .trim()
      .split(/;\s*\n(?=ALTER TABLE |CREATE |INSERT INTO settings|INSERT INTO trial_window)/)
    await db.batch(statements.map((s) => db.prepare(s)))
  }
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
  const client = () => createClient(url)
  async function register(name, admin = false) {
    const c = client()
    const email = name + '@example.org'
    const { loginKey } = await c.post('/api/auth/register', { name, email }, 201)
    assert.ok(loginKey?.startsWith('ds_login_'))
    const { member } = await c.get('/api/me')
    if (admin) await exec('INSERT INTO operators(user_id) VALUES(?)', member.id)
    return Object.assign(c, { id: member.id, loginKey, email })
  }
  return { mf, db, observed, url, first, exec, client, register }
}

export async function product(
  admin,
  { currency = 'TST', slug = 'places', price = 3, parameter = 'q', auth, method } = {},
) {
  const { id } = await admin.post(
    '/api/ops/sources',
    {
      name: 'Public observatory',
      method,
      currency,
      url: 'https://api.example.org/feed',
      parameter,
      field: 'data',
      attribution: 'Example source',
      auth,
    },
    201,
  )
  await admin.post(
    '/api/ops/products',
    { slug, sourceId: id, title: 'Places', description: 'Fresh observations', price },
    201,
  )
  await admin.post('/api/ops/products/' + slug, { published: true, rightsConfirmed: true })
  return id
}
