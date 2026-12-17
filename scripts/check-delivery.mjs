import { feedUrls } from '../src/packages/delivery/sources.ts'
import assert from 'node:assert/strict'
import { createDecipheriv } from 'node:crypto'
import { validateDelivery } from '../src/packages/delivery/feeds.ts'
import { identity, localFile, query } from './remote.mjs'

const buyer = identity('validation')
const key = Buffer.from(localFile('.deployment.local').DATA_KEY, 'base64url')
const report = {
  checkedAt: new Date().toISOString(),
  scope: 'retained validation account receipts',
  currency: 'TST',
  checked: 0,
  charged: 0,
  orders: {},
}
const [clock] = query('SELECT unixepoch() AS now')
let cursor = 0
for (;;) {
  const page = query(
    `SELECT c.rowid AS n,c.id,c.slug,c.price,c.result,s.url,s.attribution,-l.held_delta AS captured
    FROM calls c JOIN user u ON u.id=c.user_id JOIN products p ON p.slug=c.slug JOIN sources s ON s.id=p.source_id
    LEFT JOIN ledger l ON l.event_id=c.id AND l.kind='capture' AND l.user_id=c.user_id AND l.currency=c.currency
    WHERE u.email=? AND c.currency='TST' AND c.state='succeeded' AND c.finished_at BETWEEN ? AND ?
      AND c.rowid>? AND c.slug IN ('earthquakes','population','weather-alerts') ORDER BY c.rowid LIMIT 8`,
    [buyer.email, clock.now - 86399, clock.now, cursor],
  )
  for (const row of page) {
    assert.ok(row.result, 'Missing result during retention')
    const [iv, raw] = row.result.split('.').map((s) => Buffer.from(s, 'base64url'))
    const decipher = createDecipheriv('aes-256-gcm', key, iv)
    decipher.setAAD(Buffer.from('call:' + row.id))
    decipher.setAuthTag(raw.subarray(-16))
    const r = JSON.parse(
      Buffer.concat([decipher.update(raw.subarray(0, -16)), decipher.final()]).toString(),
    )
    assert.ok(
      r.requestId === row.id &&
        r.source === row.attribution &&
        r.product === row.slug &&
        r.currency === 'TST',
    )
    assert.ok(r.charged === row.price && r.charged === row.captured)
    assert.equal(row.url, feedUrls[row.slug], 'Unexpected source for ' + row.slug)
    assert.ok(validateDelivery(row.url, r.data), 'Missing validator for ' + row.slug)
    report.checked++
    report.charged += r.charged
    report.orders[row.slug] = (report.orders[row.slug] ?? 0) + 1
    cursor = row.n
  }
  if (page.length < 8) break
}
assert.equal(
  Object.keys(report.orders).length,
  3,
  'Run a complete TST acceptance check within the last 24h',
)
console.log(JSON.stringify(report, null, 2))
