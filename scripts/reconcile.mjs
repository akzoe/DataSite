import { scale } from '../src/packages/money/index.ts'
import { query } from './remote.mjs'

const rows = query(`WITH entries(user_id,currency,funded,spent,reserved,net,held) AS (
  SELECT user_id,currency,amount,0,0,0,0 FROM payments WHERE state='approved' AND plan IS NULL
  UNION ALL SELECT user_id,currency,0,price,0,0,0 FROM calls WHERE state='succeeded' AND points=0
  UNION ALL SELECT user_id,currency,0,0,price,0,0 FROM calls WHERE state='reserved' AND points=0
  UNION ALL SELECT user_id,currency,0,0,0,available_delta,held_delta FROM ledger
), account_totals AS (
  SELECT user_id,currency,sum(funded) paid,sum(spent) spent,sum(reserved) reserved,sum(net) net,sum(held) held
  FROM entries GROUP BY currency,user_id
), checked AS (
  SELECT currency,a.paid,a.spent,a.reserved,a.net,a.held,w.available AS actual,w.held AS frozen,
    (a.paid-a.spent-a.reserved IS NOT w.available OR a.reserved IS NOT w.held
     OR a.net IS NOT w.available OR a.held IS NOT w.held OR w.available<0 OR w.held<0) AS mismatch
  FROM account_totals a FULL OUTER JOIN wallets w USING(user_id,currency)
)
SELECT currency, count(*) AS wallets, sum(paid) AS credited, sum(spent) AS billed,
  sum(actual) AS available, sum(frozen) AS frozen, sum(mismatch) AS mismatches,
  sum(paid-spent-actual-frozen) AS difference FROM checked GROUP BY currency ORDER BY currency`)
const [audit] = query(`SELECT (SELECT count(*) FROM discrepancies) AS differences,
  (SELECT count(*) FROM calls WHERE state='reserved' AND created_at<=unixepoch()-120) AS overdue,
  (SELECT count(*) FROM (SELECT 1 FROM payments WHERE state='approved' GROUP BY currency,reference HAVING count(*)>1)) AS duplicates,
  (SELECT count(*) FROM payments WHERE state='pending') AS pendingPayments,
  (SELECT count(*) FROM pragma_foreign_key_check) AS foreignKeyErrors`)
const ok =
  rows.every((v) => v.mismatches === 0 && v.difference === 0) &&
  audit.differences === 0 &&
  audit.overdue === 0 &&
  audit.duplicates === 0 &&
  audit.foreignKeyErrors === 0
console.log(
  JSON.stringify(
    {
      checkedAt: new Date().toISOString(),
      ok,
      rows: rows.map((r) => ({ ...r, unitsPerCurrency: scale(r.currency) })),
      audit,
    },
    null,
    2,
  ),
)
if (!ok) process.exitCode = 1
