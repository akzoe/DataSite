import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { login, operator, origin, query } from './remote.mjs'

const feeds = [
  ['earthquakes', 3, 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson'],
  [
    'population',
    2,
    'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5',
  ],
  ['weather-alerts', 1, 'https://api.weather.gov/alerts/active/count'],
]
const hash = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex')
function observation(slug, v) {
  if (slug === 'earthquakes') {
    const rows = v.features
      .map((f) => [f.id, f.properties.mag, f.properties.time, ...f.geometry.coordinates])
      .sort()
    return { count: rows.length, digest: hash(rows) }
  }
  if (slug === 'population') {
    const rows = v[1].map((r) => [r.countryiso3code, r.indicator.id, r.date, r.value]).sort()
    return { count: rows.length, digest: hash(rows) }
  }
  const rows = Object.entries(v.areas)
    .filter(([, n]) => n > 0)
    .sort()
  return { count: v.total, activeAreas: rows.length, digest: hash([v.total, v.land, v.marine, rows]) }
}
async function measure(url, options) {
  const start = performance.now()
  try {
    const r = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(18000) })
    const data = await r.text()
    const ms = Math.round(performance.now() - start)
    const body = JSON.parse(data)
    return {
      status: r.status,
      ms,
      bytes: Buffer.byteLength(data),
      body,
      replay: r.headers.get('idempotency-replayed'),
    }
  } catch (e) {
    return { status: 0, ms: Math.round(performance.now() - start), error: e.name }
  }
}
const rounds = 3
const spend = rounds * feeds.reduce((n, [, value]) => n + value, 0)
const run = randomUUID()
const report = { run, currency: 'TST', started: new Date().toISOString(), rounds, pairs: [] }
const [check] = query('SELECT active,(SELECT count(*) FROM discrepancies) AS issues FROM settings')
assert.deepEqual(check, { active: 0, issues: 0 })
const buyer = await login('.validation.local', 'Validation')
let admin, issued
const calls = []
try {
  const { member, keys, wallets } = buyer.profile
  assert.ok(!member.operator && /^validation-[a-f0-9-]+@example\.invalid$/.test(member.email))
  assert.ok(keys.every((k) => k.revoked_at))
  const wallet = wallets.find((w) => w.currency === 'TST')
  assert.equal(wallet?.held, 0)
  report.opening = wallet.available
  const needed = spend - wallet.available
  if (needed > 0) {
    admin = await operator()
    const payment = { currency: 'TST', amount: needed, nonce: run }
    const invoice = await buyer.post('/api/me/payments', payment, 201)
    await admin.post('/api/ops/payments/' + invoice.id, {
      state: 'approved',
      amount: needed,
      currency: 'TST',
      reference: 'QA-' + run.toUpperCase(),
    })
    report.funded = needed
  }
  issued = await buyer.post(
    '/api/me/keys',
    { currency: 'TST', label: 'QA compare ' + run.slice(0, 8) },
    201,
  )
  for (let i = 0; i < rounds; i++) {
    if (i) await delay(75000)
    for (let j = 0; j < feeds.length; j++) {
      const [slug, price, url] = feeds[(j + i) % feeds.length]
      const nonce = randomUUID()
      const call = () =>
        measure(origin + '/v1/' + slug, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: 'Bearer ' + issued.key,
            'idempotency-key': nonce,
          },
          body: '{}',
        })
      const started = new Date().toISOString()
      const [raw, api] = await Promise.all([
        measure(url, { headers: { accept: 'application/json', 'user-agent': 'DataSite/1' } }),
        call(),
      ])
      const row = { round: i + 1, slug, started }
      for (const [name, result] of [
        ['direct', raw],
        ['gateway', api],
      ]) {
        const { body, ...stats } = result
        row[name] = stats
        if (result.status === 200) {
          const data = name === 'direct' ? body : body.data
          Object.assign(stats, observation(slug, data), { payloadHash: hash(data) })
        }
      }
      if (api.status === 200) {
        assert.equal(api.body.charged, price)
        assert.equal(api.body.currency, 'TST')
        assert.equal(api.replay, 'false')
        calls.push({ call, saved: hash(api.body), row })
        if (raw.status === 200) {
          row.sameObservation = row.direct.digest === row.gateway.digest
          row.sameParsedPayload = row.direct.payloadHash === row.gateway.payloadHash
        }
      }
      report.pairs.push(row)
      console.error(i + 1, slug, raw.status, api.status, row.sameObservation)
    }
  }
  report.replaysStarted = new Date().toISOString()
  for (const { call, saved, row } of calls) {
    const retry = await call()
    row.replay = {
      status: retry.status,
      ms: retry.ms,
      confirmed: retry.replay === 'true' && hash(retry.body) === saved,
    }
    assert.equal(row.replay.confirmed, true)
  }
  report.replaysFinished = new Date().toISOString()
  const [audit] = query(
    `SELECT count(*) orders, sum(state='succeeded') succeeded, sum(state='released') released,
    sum(state='reserved') held, sum(CASE WHEN state='succeeded' THEN price ELSE 0 END) charged,
    (SELECT sum(-held_delta) FROM ledger l JOIN calls c ON c.id=l.event_id WHERE c.key_id=? AND l.kind='capture') captured,
    (SELECT available FROM wallets WHERE user_id=? AND currency='TST') closing,
    (SELECT count(*) FROM discrepancies) differences FROM calls WHERE key_id=?`,
    [issued.id, member.id, issued.id],
  )
  report.audit = audit
  assert.equal(audit.differences, 0)
  assert.equal(audit.held, 0)
  assert.equal(audit.succeeded, calls.length)
  assert.equal(audit.captured, audit.charged)
  assert.equal(audit.closing, report.opening + (report.funded ?? 0) - audit.charged)
} finally {
  try {
    if (issued) await buyer.del('/api/me/keys/' + issued.id)
  } finally {
    await Promise.all([buyer.logout(), admin?.logout()])
    report.finished = new Date().toISOString()
    console.log(JSON.stringify(report, null, 2))
  }
}
