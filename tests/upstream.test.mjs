import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { setup, product } from './fixture.mjs'

test('GET and POST share receipts across both upstream methods, with no HEAD or query side effects', async (t) => {
  const { client, register, observed, url, first } = await setup(t)
  const admin = await register('ops', true)
  const user = await register('buyer')
  await user.post('/api/me/trial', {}, 201)
  const { key } = await user.post('/api/me/keys', { label: 'test', currency: 'TST' }, 201)
  for (const method of ['POST', 'GET']) {
    const slug = method.toLowerCase()
    await product(admin, { method, slug })
    const nonce = randomUUID()
    const headers = { authorization: 'Bearer ' + key, 'idempotency-key': nonce }
    const path = '/v1/' + slug
    for (const extra of ['?value=x&value=y', '?other=x', '?value=x&unknown=y', '?value=']) {
      await client().request(path + extra, 'GET', undefined, 400, headers)
    }
    await client().request(path + '?value=x', 'POST', { value: 'x' }, 400, headers)
    assert.equal((await fetch(url + path, { method: 'HEAD', headers })).status, 405)
    const value = '香港 A&B+猫'
    const r = await client().request(
      path + '?' + new URLSearchParams({ value }),
      'GET',
      undefined,
      200,
      headers,
    )
    assert.equal(r.body.data.data, value)
    assert.equal(observed.at(-1).method, method)
    assert.equal(new URL(observed.at(-1).url).searchParams.get('q'), method === 'GET' ? value : null)
    assert.deepEqual((await client().call(slug, key, nonce, { value }, 200)).body, r.body)
    await client().call(slug, key, nonce, { value: 'other' }, 409)
  }
  assert.equal(observed.length, 2)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 94, held: 0 })
})

test('Provider catalog, fixed destinations, bounded jobs, live-only settlement and refund', async (t) => {
  const calls = []
  let polls = 0
  const code = 'gd_l1vikfnt1wgvvqz95w'
  const records = [{ name: 'Example' }]
  const provider = async (u, req, R) => {
    const json = (data, status = 200) => R.json(data, { status })
    const path = u.pathname
    if (path === '/scrapers.json')
      return json({
        scrapers: [
          {
            dataset_id: code,
            name: 'Example',
            domain: 'example.org',
            collection_methods: ['collect_by_url', 'discover_by_keyword'],
          },
        ],
      })
    if (path === '/datasets/list') return json([{ id: code, name: 'Companies' }])
    const body = req.method === 'POST' ? await req.json() : null
    calls.push({ u, body, method: req.method })
    if (path === '/request') {
      assert.equal(u.hostname, 'ub.api.brightdata.com')
      if (body.zone === 'cli_unlocker') return new R('# Page')
      assert.equal(body.zone, 'serp')
      const q = new URL(body.url).searchParams.get('q')
      if (q === 'echo') return json({ organic: [req.headers.get('authorization')] })
      if (q === 'invalid') return json({ error: 'bad' })
      if (q === 'oversize') return json({ organic: ['x'.repeat(524288)] })
      if (q === 'redirect') return R.redirect('https://other.example.org')
      if (q === 'pending') return json({ response_id: 'bogus' }, 202)
      if (q === 'empty') return json({ status: 'pending' })
      if (new URL(body.url).hostname === 'www.baidu.com') return new R('<html>test</html>')
      return json({ organic: records })
    }
    if (path === '/serp/req') return json({ response_id: 'r_1' })
    if (path === '/serp/get_result') {
      assert.equal(u.searchParams.get('response_id'), 'r_1')
      return polls++ === 0 ? new R('pending', { status: 202 }) : json({ organic: records })
    }
    if (path === '/datasets/v3/scrape')
      return body.input[0].url ? json(records) : json({ snapshot_id: 'sd_1' }, 202)
    if (path === '/datasets/v3/progress/sd_1' || path === '/datasets/snapshots/snap_1')
      return json({ status: 'ready' })
    if (path === '/datasets/v3/snapshot/sd_1' || path === '/datasets/snapshots/snap_1/download')
      return json(records)
    if (path === '/datasets/filter') return json({ snapshot_id: 'snap_1' })
    if (path === '/datasets/search/' + code) return json({ hits: records })
    if (path === '/search/company') return json({ documents: records })
    throw Error('unexpected endpoint')
  }
  const { client, register, first } = await setup(t, { provider })
  const admin = await register('ops', true),
    user = await register('buyer')
  const currency = 'USD'
  const source = '/api/ops/sources'
  await user.get('/api/ops/directory/tools', 403)
  await admin.post(source, { group: 'tools', directoryId: 'google', currency: 'TST' }, 400)
  await admin.post(source, { group: 'tools', directoryId: 'google', currency }, 409)
  await admin.post('/api/ops/settings', { currency, instructions: 'Fixture only', active: true })
  await admin.post(
    source,
    { group: 'tools', directoryId: 'web', currency, target: 'https://unknown.example.org/' },
    400,
  )
  await admin.post(
    source,
    { group: 'tools', directoryId: 'google', currency, target: 'https://api.example.org/' },
    400,
  )
  await admin.post(source, { group: 'datasets', directoryId: 'filter:gd_forged', currency }, 400)
  const { id } = await user.post('/api/me/payments', { currency, amount: 100, nonce: randomUUID() }, 201)
  await admin.post('/api/ops/payments/' + id, {
    state: 'approved',
    currency,
    amount: 100,
    reference: 'LOCAL-ORDER',
  })
  const { key } = await user.post('/api/me/keys', { currency, label: 'Paid' }, 201)
  const { key: trial } = await user.post('/api/me/keys', { currency: 'TST', label: 'Trial' }, 201)
  const add = async (slug, group, directoryId, target) => {
    const { id } = await admin.post(source, { currency, group, directoryId, target }, 201)
    if (slug === 'google')
      await admin.post(
        '/api/ops/products',
        { slug, sourceId: id, title: slug, description: 'Wrong price', price: 1 },
        409,
      )
    await admin.post(
      '/api/ops/products',
      { slug, sourceId: id, title: slug, description: 'Example', price: 3 },
      201,
    )
    await admin.post('/api/ops/products/' + slug, { published: true, rightsConfirmed: true })
  }
  const invoke = async (slug, value, status = 200, nonce = randomUUID()) =>
    (await client().call(slug, key, nonce, { value }, status)).body
  for (const name of ['google', 'baidu', 'async', 'company']) await add(name, 'tools', name)
  await add('web', 'tools', 'web', 'https://api.example.org/article')
  const scrapers = await admin.get('/api/ops/directory/scrapers')
  assert.equal(scrapers.length, 2)
  assert.deepEqual(Object.keys(scrapers[0]).sort(), ['id', 'name', 'parameter'])
  await add('collect', 'scrapers', scrapers[0].id)
  await add('discover', 'scrapers', scrapers[1].id)
  for (const name of ['search', 'filter']) await add(name, 'datasets', name + ':' + code)
  await client().call('google', trial, randomUUID(), { value: 'test' }, 404)
  await invoke('collect', JSON.stringify({ url: 'https://wrong.example.com/' }), 400)
  await invoke('filter', '{"records_limit":500}', 400)
  await invoke('discover', '{"deliver":"x"}', 400)
  assert.equal(calls.length, 0)
  const q = '香港 &gl=de',
    nonce = randomUUID()
  const receipt = await invoke('google', q, 200, nonce)
  for (const result of [receipt, await admin.get('/api/ops'), await user.get('/api/catalog')])
    assert.doesNotMatch(JSON.stringify(result), /bright[ _-]*data|web unlocker/i)
  assert.equal(receipt.charged, 3)
  assert.equal(receipt.unitsPerCurrency, 1000)
  assert.deepEqual(receipt.data.result.organic, records)
  assert.deepEqual(await invoke('google', q, 200, nonce), receipt)
  assert.equal(calls.length, 1)
  assert.equal(new URL(calls[0].body.url).searchParams.get('q'), q)
  assert.equal(new URL(calls[0].body.url).searchParams.has('gl'), false)
  assert.equal((await invoke('baidu', 'test')).data.result.html, '<html>test</html>')
  await invoke('async', 'test')
  assert.deepEqual(
    calls.slice(-3).map((c) => c.method),
    ['POST', 'GET', 'GET'],
  )
  assert.equal((await invoke('web')).data.result.markdown, '# Page')
  assert.equal(calls.at(-1).body.url, 'https://api.example.org/article')
  assert.deepEqual((await invoke('company', 'coffee')).data.result, records)
  await invoke('collect', '{"url":"https://www.example.org/product"}')
  assert.equal(calls.at(-1).body.limit_per_input, 1)
  await invoke('discover', '{"keyword":"tea"}')
  assert.equal(calls.at(-3).u.searchParams.get('discover_by'), 'keyword')
  const f = JSON.stringify({ name: 'name', operator: 'includes', value: 'Example' })
  await invoke('search', f)
  await invoke('filter', f)
  assert.equal(calls.at(-3).body.records_limit, 1)
  for (const bad of ['invalid', 'oversize', 'echo', 'redirect', 'pending', 'empty'])
    assert.equal((await invoke('google', bad, 502)).charged, 0)
  assert.deepEqual(await first('SELECT available,held FROM wallets'), { available: 73, held: 0 })
  assert.equal((await admin.get('/api/ops/reconcile')).ok, true)
})
