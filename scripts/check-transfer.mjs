import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { reviewTestCredit } from '../src/packages/verification/transfer.mjs'
import { identity, query } from './remote.mjs'
import { origin } from '../src/packages/verification/target.mjs'

const buyer = identity('validation')
const reviewer = identity('operator')
const [start] = query(
  `SELECT u.id,coalesce(w.available,0) AS available,coalesce(w.held,0) AS held,
  (SELECT count(*) FROM payments WHERE user_id=u.id AND currency='TST' AND state='pending') AS pending
  FROM user u LEFT JOIN wallets w ON w.user_id=u.id AND w.currency='TST'
  WHERE u.email=? AND NOT EXISTS (SELECT 1 FROM operators WHERE user_id=u.id)
  AND EXISTS (SELECT 1 FROM settings WHERE active=0)`,
  [buyer.email],
)
assert.ok(start && start.held === 0 && start.pending === 0)
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined })
try {
  const invoice = await reviewTestCredit(browser, origin, buyer, reviewer)
  const [end] = query(
    `SELECT w.available,w.held,p.currency,p.state,p.amount,
    (SELECT count(*) FROM ledger WHERE event_id=p.id AND kind='credit') credits
    FROM payments p JOIN wallets w USING(user_id,currency) JOIN operators o ON o.user_id=p.reviewer
    WHERE p.id=? AND p.user_id=?`,
    [invoice.id, start.id],
  )
  assert.deepEqual(end, {
    available: start.available + 3,
    held: 0,
    currency: 'TST',
    state: 'approved',
    amount: 3,
    credits: 1,
  })
  console.log(
    JSON.stringify(
      {
        origin,
        time: new Date().toISOString(),
        browser: browser.version(),
        sessions: 2,
        opening: start.available,
        invoice: invoice.id,
        ...end,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
