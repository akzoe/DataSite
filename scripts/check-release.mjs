import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
import { client, dbId, operator, origin, query } from './remote.mjs'

const cf = (...args) =>
  JSON.parse(execFileSync('cf', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
const base = '.cloudflare/output/v1/workers/default/'
const config = JSON.parse(readFileSync(base + 'worker.config.json', 'utf8'))
assert.equal(config.name, 'datasite')
assert.equal(config.env.DB.id, dbId)
assert.equal(config.env.LIVE_CAPABLE.value, 'no')
assert.deepEqual(config.triggers, [{ type: 'scheduled', schedule: '*/2 * * * *' }])
const [active] = cf('workers', 'deployments', 'list', '--worker', config.name).deployments
assert.equal(active.versions.length, 1)
const [{ version_id: version, percentage }] = active.versions
assert.equal(percentage, 100)
assert.equal(version, process.argv[2], 'Pass the expected active Worker version as the argument')
const migrations = cf('d1', 'migrations', 'list', dbId)
assert.deepEqual(migrations, [])
const applied = query('SELECT name FROM d1_migrations ORDER BY name').map((row) => row.name)
assert.deepEqual(applied, readdirSync('migrations').sort())
const subscriptions = cf('accounts', 'subscriptions', 'get')
const paid = subscriptions.some((row) => row.rate_plan?.id === 'workers_paid' && row.state === 'Paid')
const bindings = Object.keys(config.env).filter((name) => config.env[name].type === 'd1')
assert.deepEqual(bindings, ['DB'])
const assets = {}
const directory = base + 'assets/'
for (const path of readdirSync(directory, { recursive: true }).sort()) {
  if (path === '_headers' || !statSync(directory + path).isFile()) continue
  const target = path === 'index.html' ? '/' : '/' + path
  const response = await fetch(origin + target, {
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  })
  assert.equal(response.status, 200, target)
  const data = Buffer.from(await response.arrayBuffer())
  assert.ok(data.equals(readFileSync(directory + path)), target + ' differs from the verified build')
  assets[target] = createHash('sha256').update(data).digest('hex')
}
const anon = client()
const health = await anon.get('/api/health')
assert.equal(health.ready, true)
const catalog = await anon.get('/api/catalog')
assert.equal(catalog.currency, null)
assert.ok(catalog.products.length >= 3 && catalog.products.every((p) => p.currency === 'TST'))
await anon.get('/api/ops', 401)
const admin = await operator()
try {
  const { settings, canActivate } = await admin.get('/api/ops')
  assert.equal(canActivate, false)
  assert.equal(settings.active, 0)
  const [cash] = query(`SELECT (SELECT count(*) FROM payments WHERE currency<>'TST') AS payments,
    (SELECT count(*) FROM calls WHERE currency<>'TST') AS calls,
    (SELECT count(*) FROM wallets WHERE currency<>'TST') AS wallets,
    (SELECT count(*) FROM ledger WHERE currency<>'TST') AS postings`)
  assert.deepEqual(cash, { payments: 0, calls: 0, wallets: 0, postings: 0 })
  console.log(
    JSON.stringify(
      {
        checkedAt: new Date().toISOString(),
        origin,
        version,
        percentage,
        worker: config.name,
        compatibilityDate: config.compatibilityDate,
        d1: config.env.DB.name,
        pendingMigrations: migrations,
        applied,
        workersPaidActive: paid,
        canActivate,
        active: !!settings.active,
        cash,
        productCount: catalog.products.length,
        assets,
        health,
      },
      null,
      2,
    ),
  )
} finally {
  await admin.logout()
}
