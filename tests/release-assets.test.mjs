import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { verifyAssets } from '../src/packages/verification/release.mjs'

const files = Array.from({ length: 27 }, (_, i) => '/asset-' + i)
const expected = (target) => Buffer.from(target)
const response = (target) => new Response(expected(target))

test('Release assets have bounded parallel reads and stable hashes in build order', async () => {
  let active = 0
  let peak = 0
  const calls = []
  const assets = await verifyAssets(files, expected, async (target) => {
    calls.push(target)
    peak = Math.max(peak, ++active)
    await new Promise((resolve) => setImmediate(resolve))
    active--
    return response(target)
  })
  assert.equal(peak, 12)
  assert.deepEqual(calls, files)
  assert.deepEqual(Object.keys(assets), files)
  for (const target of files)
    assert.equal(assets[target], createHash('sha256').update(expected(target)).digest('hex'))
})

test('Release verification rejects bad status, stale bytes and network failures', async () => {
  for (const bad of [
    () => new Response('missing', { status: 404 }),
    () => new Response('stale'),
    () => Promise.reject(Error('offline')),
  ]) {
    const calls = []
    await assert.rejects(
      verifyAssets(files, expected, async (target) => {
        calls.push(target)
        return target === files[4] ? bad() : response(target)
      }),
      /asset-4|offline/,
    )
    assert.ok(calls.length <= 12)
  }
})
