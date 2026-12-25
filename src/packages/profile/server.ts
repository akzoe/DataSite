import { billingInfo } from './billing.server'
import { customerTeam } from './team.server'
import { editProfile } from './edit.server'
import { alertSettings } from './alerts.server'
import { customerMetrics } from '../reporting/customer.server'
import { surveyEligibility, surveyFlags, feedback, recordInterest } from '../demand/server'
import { statement } from '../reporting/server'
import { historyPage } from '../pagination/server'
import { history, orders, orderDetail, savedResult, transactions } from '../orders/server'
import { Hono } from 'hono'
import { type Site, sql } from '../http/server'
import { liveEnabled, prelaunch } from '../money/server'
import { issueKey, revokeKey } from '../keys/server'
import { claimTrial, requestDeposit } from '../deposits/server'

export const customers = new Hono<Site>()

customers.get('/', async (c) => {
  const summary = c.req.header('Prefer') === 'profile=storefront'
  const member = c.var.member
  const db = c.env.DB
  const mine = (query: string) => sql(db, query, member.id)
  const [wallets, settings, trial, membership, keys, payments, calls, ledger] = await db.batch<
    Record<string, unknown>
  >([
    mine('SELECT currency,available,held FROM wallets WHERE user_id=?'),
    db.prepare('SELECT currency,instructions FROM settings WHERE active=1'),
    mine(`SELECT EXISTS(SELECT 1 FROM payments p WHERE p.user_id=?1 AND p.nonce='TRIAL') AS claimed,
      EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=?1) AS restricted,
      (SELECT count(*) FROM calls WHERE sponsored=1 AND user_id=?1) AS used,
      coalesce((SELECT threshold FROM usage_alerts WHERE user_id=?1),90) AS alertThreshold,
      ${surveyEligibility},
      EXISTS(SELECT 1 FROM operators WHERE role IN ('admin','finance') AND user_id<>?1) AS reviewer`),
    mine(
      'SELECT plan,points,expires_at AS expiresAt FROM memberships WHERE user_id=? AND expires_at>unixepoch()',
    ),
    ...(summary
      ? [
          mine(
            'SELECT DISTINCT currency,revoked_at FROM api_keys WHERE user_id=? AND (revoked_at IS NULL)=1',
          ),
        ]
      : [
          transactions(db, member.id, 'keys'),
          transactions(db, member.id, 'payments'),
          orders(db, member.id),
          transactions(db, member.id, 'ledger'),
        ]),
  ])
  const collecting = prelaunch(c.env) && !settings.results.length
  const keysPage = historyPage(keys.results, 'keys'),
    callsPage = calls && historyPage(calls.results, 'calls'),
    ledgerPage = ledger && historyPage(ledger.results, 'ledger'),
    paymentsPage = payments && historyPage(payments.results, 'payments')
  return c.json({
    member,
    wallets: wallets.results,
    membership: membership.results[0] ?? null,
    keys: keysPage.items,
    ...(summary
      ? {}
      : {
          payments: paymentsPage.items,
          calls: callsPage.items,
          ledger: ledgerPage.items,
          next: {
            keys: keysPage.next,
            calls: callsPage.next,
            ledger: ledgerPage.next,
            payments: paymentsPage.next,
          },
        }),
    canRequestTransfer: trial.results[0]?.reviewer === 1,
    alertThreshold: trial.results[0].alertThreshold,
    sponsoredUsed: trial.results[0]?.used,
    restricted: trial.results[0]?.restricted === 1,
    trialClaimed: trial.results[0]?.claimed === 1,
    ...surveyFlags(trial.results[0], collecting),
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

customers.post('/metrics', customerMetrics)
customers.post('/profile', editProfile)
customers.post('/alerts', alertSettings)
customers.on(['GET', 'POST'], '/billing', billingInfo)
customers.on(['GET', 'POST'], '/team', customerTeam)
