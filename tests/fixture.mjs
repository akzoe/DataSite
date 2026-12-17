import { Miniflare, Response as WorkerResponse } from 'miniflare'
import { randomBytes } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

export async function setup(t, { live = true, browser = false, feeds = new Map() } = {}) {
  const out = resolve('.cloudflare/output/v1/workers/default')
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
    observed.push({
      url: u.href,
      auth: req.headers.get('authorization'),
      cookie: req.headers.has('cookie'),
    })
    const value = u.searchParams.get('q') ?? 'data'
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
          name: 'datasite',
          compatibilityDate: '2026-12-10',
          compatibilityFlags: ['nodejs_compat'],
          manifest: { mainModule: 'index.js', modulesRoot, modules },
          env,
          ...(browser
            ? {
                assets: {
                  directory: out + '/assets',
                  hasUserWorker: true,
                  runWorkerFirst: ['/api/*', '/v1/*'],
                  notFoundHandling: 'single-page-application',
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
      .split(/;\s*\n(?=CREATE |INSERT INTO settings)/)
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

export function createClient(url) {
  let cookie = ''
  async function request(path, method, data, expected, headers = {}) {
    const response = await fetch(url + path, {
      method,
      headers: { origin: url, 'content-type': 'application/json', cookie, ...headers },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    const items = response.headers.getSetCookie()
    if (items.length) cookie = items.map((s) => s.split(';')[0]).join('; ')
    const body = await response.json()
    if (expected)
      assert.equal(
        response.status,
        expected,
        method + ' ' + path + ' returned ' + response.status + ' ' + (body.error ?? ''),
      )
    return { body, status: response.status, headers: response.headers }
  }
  return {
    request,
    get: async (path, status = 200) => (await request(path, 'GET', undefined, status)).body,
    post: async (path, data, status = 200) => (await request(path, 'POST', data, status)).body,
    del: async (path, status = 200) => (await request(path, 'DELETE', undefined, status)).body,
    call: (slug, key, nonce, input = {}, status) =>
      request('/v1/' + slug, 'POST', input, status, {
        authorization: 'Bearer ' + key,
        'idempotency-key': nonce,
      }),
  }
}
export async function product(
  admin,
  { currency = 'TST', slug = 'places', price = 3, parameter = 'q', auth } = {},
) {
  const { id } = await admin.post(
    '/api/ops/sources',
    {
      name: 'Public observatory',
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
