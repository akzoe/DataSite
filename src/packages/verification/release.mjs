import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
export function verifyVersion(expected, active) {
  assert.equal(active.versions.length, 1)
  const [{ version_id: version, percentage }] = active.versions
  assert.equal(percentage, 100)
  assert.equal(version, expected, 'Pass the expected active Worker version as the argument')

  return { version, percentage }
}
export function verifyAsset(target, expected, status, data) {
  assert.equal(status, 200, target)

  assert.ok(data.equals(expected), target + ' differs from the verified build')
  assert.doesNotMatch(target, /bright[ _-]*data/i)
  if (!target.endsWith('.woff2'))
    assert.ok(!/bright[ _-]*data|web unlocker/i.test(data.toString()), target)
}

export async function verifyAssets(targets, readBuild, download) {
  const hashes = {}
  const batchSize = 12
  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize)
    const results = await Promise.all(
      batch.map(async (target) => {
        const response = await download(target)
        const data = Buffer.from(await response.arrayBuffer())
        verifyAsset(target, readBuild(target), response.status, data)
        return createHash('sha256').update(data).digest('hex')
      }),
    )
    batch.forEach((target, index) => {
      hashes[target] = results[index]
    })
  }
  return hashes
}

export function verifyOffers(offers, trialRows, release) {
  const expectedOffers = new Map(offers.map((o) => [o.slug, o]))
  for (const row of trialRows) {
    const expected = expectedOffers.get(row.slug)
    assert.equal(row.site, row.target, row.slug)
    assert.equal(row.contract, release.version === 'baseline' ? 'v1' : expected.contract, row.slug)
    for (const key of ['parameter', 'title', 'description'])
      assert.equal(row[key], expected[key], row.slug + ' ' + key)
  }
}

export function verifyStorefront(
  { offers, release, trialRows, enabled, feeds },
  { catalog, listings, storefront, status },
) {
  assert.equal(catalog.currency, null)
  assert.doesNotMatch(JSON.stringify(catalog), /bright[ _-]*data/i)

  assert.deepEqual(catalog.directoryOffer, { currency: 'USD', price: 5, unitsPerCurrency: 1000 })
  assert.equal(catalog.directoryUrl, '/directory.json')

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

  assert.equal(storefront.release, release.version)
  assert.deepEqual(
    storefront.trials.sort(bySlug),
    trialRows
      .map(({ slug, directoryId, price, enabled, contract, pause }) => ({
        slug,
        directoryId,
        price,
        enabled,
        pause,
        contract,
      }))
      .sort(bySlug),
  )
  assert.deepEqual(
    storefront.products,
    catalog.products.filter((p) => !p.directoryId),
  )
  assert.equal(status.revision, storefront.revision)
  assert.equal(catalog.sponsorship.total, 1000)
  assert.equal(catalog.sponsorship.perAccount, 10)
  assert.ok(catalog.sponsorship.used <= 1000)
}
