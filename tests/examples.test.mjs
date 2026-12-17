import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createTestMarket } from '../src/packages/verification/market.mjs'
import { activate } from '../src/packages/catalog/release.mjs'
import { requestExample } from '../src/packages/requests/examples.ts'

const execute = promisify(execFile)
const languages = [
  ['cURL', '/bin/sh', '-c'],
  ['Python', 'python3', '-c'],
  ['JavaScript', process.execPath, '-e'],
]
test('Copied examples execute in all three runtimes over GET and POST with exactly one charge per request ID', async (t) => {
  const inputs = []
  const { url, exec, first, register, observed } = await createTestMarket(t, {
    live: false,
    provider: async (u, req, R) => {
      const b = await req.json()
      if (b.input) {
        inputs.push(b.input[0])
        return R.json([{ asin: 'example' }])
      }
      inputs.push(new URL(b.url).searchParams.get('q'))
      return R.json({ organic: [{ title: 'example' }] })
    },
  })
  const admin = await register('staff', true)
  await activate(async (q, v) => (await exec(q, ...v)).results, {
    actor: admin.id,
    reason: 'Fixture',
    previous: 0,
  })
  const { id: sourceId } = await admin.post(
    '/api/ops/sources',
    {
      name: 'Source',
      url: 'https://api.example.org/feed',
      field: 'data',
      currency: 'TST',
      attribution: 'Example',
    },
    201,
  )
  await admin.post(
    '/api/ops/products',
    { slug: 'public-source', title: 'Source', price: 1, description: 'Public source', sourceId },
    201,
  )
  await admin.post('/api/ops/products/public-source', { published: true, rightsConfirmed: true })
  const user = await register('examples')
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { currency: 'TST', label: 'Demo' }, 201)
  const term = '明灯\'s & + "quote" $(date) \\\\ #? %'
  const nested = { keyword: term, all_variations: false }
  const routes = [
    ['try-google', term],
    ['try-amazon-com-c295326934ee', JSON.stringify(nested)],
    ['public-source', undefined],
  ]
  for (const [slug, value] of routes) {
    let requestId, original
    for (const [lang, runtime, flag] of languages)
      for (const method of ['GET', 'POST']) {
        const code = requestExample(url + '/v1/' + slug, method, lang, value)
        assert.ok(!code.includes(key))
        const { stdout, stderr } = await execute(runtime, [flag, code], {
          env: {
            PATH: process.env.PATH,
            LANG: 'en_US.UTF-8',
            PYTHONUTF8: '1',
            DATASITE_KEY: key,
            ...(requestId ? { DATASITE_REQUEST_ID: requestId } : {}),
          },
          timeout: 10000,
        })
        const id = /^Idempotency-Key: ([a-z0-9-]{36})$/im.exec(stderr)?.[1]
        assert.ok(id, lang)
        requestId ??= id
        assert.equal(id, requestId)
        const receipt = JSON.parse(stdout)
        assert.equal(receipt.product, slug)
        assert.equal(receipt.charged, 1)
        original ??= receipt
        assert.deepEqual(receipt, original)
      }
  }
  assert.deepEqual(inputs, [term, nested])
  assert.equal(observed.length, 1)
  assert.deepEqual(await first('SELECT available,held,(SELECT count(*) FROM calls) n FROM wallets'), {
    available: 97,
    held: 0,
    n: 3,
  })
})
