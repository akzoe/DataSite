import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
import { client, dbId, login, origin, query } from './remote.mjs'
import { offers, approved, verifyTrials } from './sponsor.mjs'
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
const [release] = query('SELECT version,expected FROM active_catalog')
assert.equal(release?.expected, offers.length)
assert.ok(
  release.version === approved ||
    (release.version === 'baseline' &&
      approved === '5ac61139f554ee62314a62957a24f2d15ac5a1e0b005cfb7df70bd2dc4dbd88d'),
  'Review and activate the matching catalog',
)
const [checks] = query(`SELECT
 (SELECT count(*) FROM calls c LEFT JOIN order_versions v ON c.id=v.call_id WHERE v.call_id IS NULL) AS missingVersions,
 (SELECT count(*) FROM products p LEFT JOIN api_operations o ON o.slug=p.slug WHERE o.operation IS NULL) AS unmapped,
 (SELECT count(*) FROM pragma_foreign_key_check) AS foreignKeys,
 (SELECT count(*) FROM products p JOIN sources s ON s.id=p.source_id
   LEFT JOIN catalog_entries e ON e.slug=p.slug AND e.version=(SELECT version FROM active_catalog)
   WHERE s.sponsored_id IS NOT NULL AND (p.published<>(e.slug IS NOT NULL) OR
   (p.published AND (e.parameter IS NOT s.parameter OR e.operation IS NOT s.sponsored_id OR e.title IS NOT p.title OR e.description IS NOT p.description)))) AS drift`)
assert.deepEqual(checks, { missingVersions: 0, unmapped: 0, foreignKeys: 0, drift: 0 })
const trialRows = query(
  `SELECT p.slug,p.trial_id AS directoryId,p.price,p.currency,p.published,p.target,p.enabled,
      o.contract,o.site,o.title,p.description,o.parameter FROM market_products p JOIN api_operations o ON o.slug=p.slug
      WHERE p.trial_id IS NOT NULL AND p.published=1`,
)
const pauses = query('SELECT scope,target FROM trial_pauses')
const enabled = verifyTrials(trialRows, pauses)
const expectedOffers = new Map(offers.map((o) => [o.slug, o]))
for (const row of trialRows) {
  const expected = expectedOffers.get(row.slug)
  assert.equal(row.site, row.target, row.slug)
  assert.equal(row.contract, release.version === 'baseline' ? 'v1' : expected.contract, row.slug)
  for (const key of ['parameter', 'title', 'description'])
    assert.equal(row[key], expected[key], row.slug + ' ' + key)
}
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
assert.equal(listings.length, release.expected)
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
assert.equal(storefront.release, release.version)
assert.deepEqual(
  storefront.trials.sort(bySlug),
  trialRows
    .map(({ slug, directoryId, price, enabled, contract }) => ({
      slug,
      directoryId,
      price,
      enabled,
      contract,
    }))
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
  const { items } = await admin.get('/api/ops/trials')
  const delivery = {
    mapped: trialRows.length,
    delivered: items.filter((i) => i.published && i.delivered).length,
    paused: trialRows.length - enabled.length,
  }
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
        release,
        delivery,
        checks,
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
