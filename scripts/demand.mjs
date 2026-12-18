import assert from 'node:assert/strict'
import { query } from './remote.mjs'
import { publicOffer, bounds, demandSql, shouldStop } from '../src/packages/demand/report.mjs'

const cohorts = query(demandSql)
for (const r of cohorts) {
  assert.equal(r.answered, r.interested + r.price + r.direct + r.fit)
  assert.ok(r.answered <= r.opened && r.returnedAfter24h <= r.observableAfter24h)
  assert.ok(r.activated <= r.accounts && r.multiProduct <= r.activated)
}
const [cash] = query(`SELECT unixepoch() AS asOf,active,
 (SELECT count(*) FROM products WHERE currency<>'TST' AND published=1) AS liveProducts,
 (SELECT count(*) FROM payments WHERE currency<>'TST' AND state='approved') AS approvedTransfers,
 (SELECT count(*) FROM calls WHERE currency<>'TST' AND state='succeeded') AS paidOrders,
 (SELECT count(*) FROM discrepancies) AS differences FROM settings`)
const prospects = cohorts.find((r) => r.cohort === 'unverified')
const offers = query('SELECT * FROM offer_demand ORDER BY price')
assert.equal(offers.length, 2)
for (const row of offers) {
  assert.ok(row.interested <= row.answered && row.answered <= row.opened)
  assert.ok(row.repeated <= row.first_call && row.repeat_success <= row.successful)
}
const report = {
  offers: offers.map((row) => ({ ...row, interestBounds: bounds(row) })),
  scope:
    'Accounts, funding and keys are lifetime totals. Usage and feedback cover the 30-day trial window. Unverified excludes operators and reserved addresses, not all possible bots. Three TST feeds. No unique visitor or customer inference.',
  offer: publicOffer,
  cohorts,
  interestBounds: bounds(prospects),
  cash,
}
console.log(JSON.stringify(report, null, 2))
if (shouldStop(report)) process.exitCode = 1
