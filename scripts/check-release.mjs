import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
import { client, dbId, login, origin, query } from './remote.mjs'
import { offers, verifyTrials } from './sponsor.mjs'
import { base, checkedBuild } from './check-config.mjs'

const cf = (...args) =>
  JSON.parse(execFileSync('cf', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }))
const expected = process.argv[3] ?? 'no'
const config = checkedBuild(expected)
const live = expected === 'yes'
const migrations = cf('d1', 'migrations', 'list', dbId)
assert.deepEqual(migrations, [])
const applied = query('SELECT name FROM d1_migrations ORDER BY name').map((row) => row.name)
assert.deepEqual(applied, readdirSync('migrations').sort())
const subscriptions = cf('accounts', 'subscriptions', 'get')
const paid = subscriptions.some((row) => row.rate_plan?.id === 'workers_paid' && row.state === 'Paid')
if (live) assert.ok(paid, 'Workers Paid is required for a live-capable build')
const [state] = query(`SELECT active,(SELECT count(*) FROM trial_products t JOIN products p USING(slug)
 WHERE p.published=1) AS feeds,(SELECT count(*) FROM discrepancies) AS differences FROM settings`)
assert.deepEqual(state, { active: 0, feeds: 3, differences: 0 })
const trialRows = query(
  `SELECT slug,trial_id AS directoryId,price,currency,published,target,enabled FROM market_products WHERE trial_id IS NOT NULL`,
)
const pauses = query('SELECT scope,target FROM trial_pauses')
const enabled = verifyTrials(trialRows, pauses)
const feeds = query(
  `SELECT slug,price,currency FROM market_products WHERE enabled=1 AND trial_id IS NULL ORDER BY slug`,
)
assert.deepEqual(feeds, [
  { slug: 'earthquakes', price: 3, currency: 'TST' },
  { slug: 'population', price: 2, currency: 'TST' },
  { slug: 'weather-alerts', price: 1, currency: 'TST' },
])
if (process.argv[2] === '--preflight') {
  console.log('Verified migrations, official feeds, reconciliation and paused funding')
  process.exit(0)
}
const [active] = cf('workers', 'deployments', 'list', '--worker', config.name).deployments
assert.equal(active.versions.length, 1)
const [{ version_id: version, percentage }] = active.versions
assert.equal(percentage, 100)
assert.equal(version, process.argv[2], 'Pass the expected active Worker version as the argument')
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
  assert.doesNotMatch(target, /bright[ _-]*data/i)
  if (!target.endsWith('.woff2'))
    assert.ok(!/bright[ _-]*data|web unlocker/i.test(data.toString()), target)
  assets[target] = createHash('sha256').update(data).digest('hex')
}
const anon = client()
const health = await anon.get('/api/health')
assert.equal(health.ready, true)
const catalog = await anon.get('/api/catalog')
assert.equal(catalog.currency, null)
assert.doesNotMatch(JSON.stringify(catalog), /bright[ _-]*data/i)
await anon.get('/api/ops/inbox', 401)
assert.deepEqual(catalog.directoryOffer, { currency: 'USD', price: 3, unitsPerCurrency: 1000 })
assert.equal(catalog.directoryUrl, '/directory.json')
const listings = JSON.parse(readFileSync(directory + catalog.directoryUrl.slice(1)))
assert.equal(new Set(listings.map((i) => i.id)).size, listings.length)
assert.equal(listings.length, 1931)
assert.deepEqual(
  listings.map((i) => i.id),
  offers.map((i) => i.id),
)
assert.equal(catalog.products.length, feeds.length + enabled.length)
const bySlug = (a, b) => a.slug.localeCompare(b.slug)
assert.deepEqual(
  catalog.products
    .filter((p) => p.directoryId)
    .map(({ slug, directoryId, price, currency }) => ({ slug, directoryId, price, currency }))
    .sort(bySlug),
  enabled
    .map(({ slug, directoryId, price, currency }) => ({ slug, directoryId, price, currency }))
    .sort(bySlug),
)
assert.deepEqual(
  catalog.products
    .filter((p) => !p.directoryId)
    .map(({ slug, price, currency }) => ({ slug, price, currency }))
    .sort(bySlug),
  feeds,
)
const storefront = await anon.get('/api/storefront')
assert.deepEqual(
  storefront.trials.sort(bySlug),
  trialRows
    .map(({ slug, directoryId, price, enabled }) => ({ slug, directoryId, price, enabled }))
    .sort(bySlug),
)
assert.deepEqual(
  storefront.products,
  catalog.products.filter((p) => !p.directoryId),
)
assert.equal((await anon.get('/api/status')).revision, storefront.revision)
assert.equal(catalog.sponsorship.total, 1000)
assert.equal(catalog.sponsorship.perAccount, 10)
assert.ok(catalog.sponsorship.used <= 1000)
await anon.get('/api/ops', 401)
const admin = await login('operator')
try {
  const { settings, canActivate } = await admin.get('/api/ops')
  assert.equal(canActivate, live)
  assert.equal(settings.active, 0)
  const [cash] = query(`SELECT (SELECT count(*) FROM payments WHERE currency<>'TST') AS payments,
    (SELECT count(*) FROM calls WHERE currency<>'TST') AS calls,
    (SELECT count(*) FROM wallets WHERE currency<>'TST') AS wallets,
    (SELECT count(*) FROM ledger WHERE currency<>'TST') AS postings`)
  if (!live) assert.deepEqual(cash, { payments: 0, calls: 0, wallets: 0, postings: 0 })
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
        directoryOffer: catalog.directoryOffer,
        directoryListings: listings.length,
        configuredCurrency: settings.currency,
        sponsorship: catalog.sponsorship,
        pausedTrials: trialRows.length - enabled.length,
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
