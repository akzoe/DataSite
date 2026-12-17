import { statement } from '../reporting/server'
import { history, historyPage, orders, orderDetail, savedResult, transactions } from '../orders/server'
import { Hono } from 'hono'
import { feedback } from '../demand/server'
import { type Site, sql } from '../http/server'
import { liveEnabled, prelaunch } from '../money/server'
import { recordInterest } from '../demand/server'
import { issueKey, revokeKey } from '../keys/server'
import { claimTrial, requestDeposit } from '../deposits/server'

export const customers = new Hono<Site>()

customers.get('/', async (c) => {
  const member = c.var.member
  const db = c.env.DB
  const mine = (query: string) => sql(db, query, member.id)
  const [wallets, keys, payments, calls, ledger, settings, trial] = await db.batch<
    Record<string, unknown>
  >([
    mine('SELECT currency,available,held FROM wallets WHERE user_id=?'),
    transactions(db, member.id, 'keys'),
    transactions(db, member.id, 'payments'),
    orders(db, member.id),
    transactions(db, member.id, 'ledger'),
    db.prepare('SELECT currency,instructions FROM settings WHERE active=1'),
    mine(`SELECT EXISTS(SELECT 1 FROM payments p WHERE p.user_id=?1 AND p.nonce='TRIAL') AS claimed,
      EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=?1) AS restricted,
      (SELECT count(*) FROM calls WHERE sponsored=1 AND user_id=?1) AS used,
      EXISTS(SELECT 1 FROM directory_eligible WHERE user_id=?1) AS directory_eligible,
      EXISTS(SELECT 1 FROM trial_audience a, directory_window w WHERE user_id=?1 AND cohort='unverified' AND unixepoch()>=w.starts AND unixepoch()<w.ends) AS observing,
      EXISTS(SELECT 1 FROM trial_eligible WHERE user_id=?1) AS eligible,
      EXISTS(SELECT 1 FROM operators WHERE role IN ('admin','finance') AND user_id<>?1) AS reviewer`),
  ])
  const collecting = prelaunch(c.env) && !settings.results.length
  const keysPage = historyPage(keys.results, 'keys'),
    callsPage = historyPage(calls.results, 'calls'),
    ledgerPage = historyPage(ledger.results, 'ledger'),
    paymentsPage = historyPage(payments.results, 'payments')
  return c.json({
    member,
    wallets: wallets.results,
    keys: keysPage.items,
    payments: paymentsPage.items,
    calls: callsPage.items,
    ledger: ledgerPage.items,
    next: {
      keys: keysPage.next,
      calls: callsPage.next,
      ledger: ledgerPage.next,
      payments: paymentsPage.next,
    },
    canRequestTransfer: trial.results[0]?.reviewer === 1,
    sponsoredUsed: trial.results[0]?.used,
    restricted: trial.results[0]?.restricted === 1,
    trialClaimed: trial.results[0]?.claimed === 1,
    trialFeedback: collecting && trial.results[0]?.eligible === 1,
    directoryFeedback: collecting && trial.results[0]?.directory_eligible === 1,
    observing: collecting && trial.results[0]?.observing === 1,
    settings: liveEnabled(c.env) ? (settings.results[0] ?? null) : null,
  })
})

customers.post('/statement', statement)
customers.post('/history', history(false))
customers.get('/orders/:id', orderDetail(false))
customers.get('/orders/:id/result', savedResult)
customers.post('/trial-feedback', feedback)

customers.post('/interest', recordInterest)
customers.post('/keys', issueKey)
customers.delete('/keys/:id', revokeKey)
customers.post('/trial', claimTrial)
customers.post('/payments', requestDeposit)
