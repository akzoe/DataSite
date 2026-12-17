import assert from 'node:assert/strict'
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
