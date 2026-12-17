import assert from 'node:assert/strict'
import { query } from './remote.mjs'
import { bounds, demandSql } from './demand-query.mjs'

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
const report = {
  scope:
    'Lifetime account counts. Unverified excludes operators and reserved addresses, not all possible bots. Three TST feeds. No unique visitor or customer inference.',
  offer: 'usd-cent-1000-v1',
  cohorts,
  interestBounds: bounds(prospects),
  cash,
}
console.log(JSON.stringify(report, null, 2))
if (cash.differences || cohorts.some((r) => r.excludedOpens)) process.exitCode = 1
