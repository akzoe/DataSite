import { statement } from './reports'
import { history, historyPage, orders, orderDetail, savedResult, transactions } from './history'
import { sponsorship } from '../shared/sponsorship'
import { directoryOffer } from '../shared/billing'
import { Hono } from 'hono'
import { z } from 'zod'
import { feedback } from './feedback'
import {
  body,
  requireEnabled,
  type Ctx,
  type Site,
  currency,
  digest,
  fail,
  label,
  money,
  nonce,
  sql,
  token,
  uuid,
} from './common'

export const customers = new Hono<Site>()

const snapshot = `SELECT (SELECT currency FROM settings WHERE active=1) AS currency,
  (SELECT count(*) FROM calls WHERE sponsored=1) AS used,
  (SELECT version FROM active_catalog) AS release,
  (SELECT coalesce(max(seq),0) FROM audit WHERE action IN ('published_rights_confirmed','unpublished',
    'funding_enabled','funding_disabled','trial_paused','trial_resumed','sponsorship_publish','sponsorship_pause')) AS revision`

function statusInfo(c: Ctx, row: Record<string, unknown>) {
  return {
    sponsorship: { ...sponsorship, used: row.used },
    currency: c.env.LIVE_CAPABLE === 'yes' ? row.currency : null,
    sessionPresent: !!c.req.header('cookie'),
    revision: row.revision,
  }
}

export async function status(c: Ctx) {
  return c.json(statusInfo(c, (await c.env.DB.prepare(snapshot).first())!))
}

export async function catalog(c: Ctx) {
  const compact = c.req.path === '/api/storefront'
  const db = c.env.DB
  const [items, settings, routes] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `SELECT p.slug,o.contract,p.title,p.description,p.price,p.currency,s.name AS source,s.attribution,s.parameter,s.field,
      coalesce(s.sponsored_id,s.brightdata) AS directoryId,(SELECT url FROM trial_products WHERE slug=p.slug) AS official
      FROM available_products p JOIN api_operations o ON o.slug=p.slug JOIN sources s ON s.id=p.source_id WHERE (?=0 OR p.trial_id IS NULL)
        AND (p.currency='TST' OR EXISTS (SELECT 1 FROM settings WHERE currency=p.currency AND active=1))
      ORDER BY p.currency,p.trial_id IS NOT NULL,p.created_at,p.placement`,
      Number(compact),
    ),
    db.prepare(snapshot),
    ...(compact
      ? [
          db.prepare(`SELECT p.slug,o.contract,p.trial_id AS directoryId,p.price,p.enabled FROM market_products p JOIN api_operations o ON o.slug=p.slug
      WHERE trial_id IS NOT NULL AND published=1 ORDER BY placement`),
        ]
      : []),
  ])
  return c.json({
    directoryOffer,
    release: settings.results[0].release,
    ...statusInfo(c, settings.results[0]),
    directoryUrl: '/directory.json',
    products: items.results.filter((p) => c.env.LIVE_CAPABLE === 'yes' || p.currency === 'TST'),
    trials: routes?.results,
  })
}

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
    trialFeedback:
      c.env.LIVE_CAPABLE === 'no' && !settings.results.length && trial.results[0]?.eligible === 1,
    directoryFeedback:
      c.env.LIVE_CAPABLE === 'no' &&
      !settings.results.length &&
      trial.results[0]?.directory_eligible === 1,
    observing:
      c.env.LIVE_CAPABLE === 'no' && !settings.results.length && trial.results[0]?.observing === 1,
    settings: c.env.LIVE_CAPABLE === 'yes' ? (settings.results[0] ?? null) : null,
  })
})

customers.post('/statement', statement)
customers.post('/history', history(false))
customers.get('/orders/:id', orderDetail(false))
customers.get('/orders/:id/result', savedResult)
customers.post('/trial-feedback', feedback)
customers.post('/interest', async (c) => {
  if (c.env.LIVE_CAPABLE !== 'no' || c.var.member.operator) fail(403, 'feedback_unavailable')
  const { event, account } = await body(
    c,
    z.strictObject({ event: z.enum(['search', 'view_public', 'view_directory']), account: label(128) }),
  )
  if (account !== c.var.member.id) fail(409, 'feedback_changed')
  await sql(
    c.env.DB,
    `INSERT INTO interest_events(user_id,event)
    SELECT user_id,?2 FROM trial_audience a,directory_window w
    WHERE a.user_id=?1 AND a.cohort='unverified' AND unixepoch()>=w.starts AND unixepoch()<w.ends
    AND (SELECT active FROM settings)=0
    AND (?2<>'view_public' OR unixepoch()<(SELECT ends FROM trial_window))
    ON CONFLICT(user_id,event) DO NOTHING`,
    account,
    event,
  ).run()
  return c.json({ ok: true })
})
customers.post('/keys', async (c) => {
  const form = await body(c, z.strictObject({ label: label(40), currency }))
  requireEnabled(c.env, form.currency)
  const key = token(form.currency === 'TST' ? 'ds_test_' : 'ds_live_')
  const id = uuid(),
    uid = c.var.member.id
  const saved = await sql(
    c.env.DB,
    `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency)
    SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM api_keys WHERE user_id=? AND revoked_at IS NULL)<12
    AND (?='TST' OR EXISTS (SELECT 1 FROM settings WHERE currency=? AND active=1)) RETURNING id`,
    id,
    uid,
    form.label,
    key.slice(0, 14),
    digest(key),
    form.currency,
    uid,
    form.currency,
    form.currency,
  ).first()
  if (!saved) fail(409, 'key_limit_or_inactive')
  return c.json({ id, key }, 201)
})
customers.delete('/keys/:id', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const revoked = await sql(
    c.env.DB,
    `UPDATE api_keys SET revoked_at=coalesce(revoked_at,unixepoch())
    WHERE id=? AND user_id=? RETURNING id`,
    id,
    c.var.member.id,
  ).first()
  if (!revoked) fail(404, 'key_not_found')
  return c.json({ ok: true })
})
customers.post('/trial', async (c) => {
  const id = uuid(),
    uid = c.var.member.id,
    db = c.env.DB
  const [, credited] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `INSERT INTO payments(id,user_id,currency,amount,nonce) VALUES(?,?,'TST',100,'TRIAL')
      ON CONFLICT(user_id,nonce) DO NOTHING`,
      id,
      uid,
    ),
    sql(
      db,
      `UPDATE payments SET state='approved',reviewer=?,reference='TRIAL-'||user_id,reviewed_at=unixepoch()
      WHERE id=? AND state='pending' RETURNING id`,
      uid,
      id,
    ),
  ])
  if (!credited.results.length) fail(409, 'trial_claimed')
  return c.json({ id, amount: 100, currency: 'TST' }, 201)
})
customers.post('/payments', async (c) => {
  const form = await body(
    c,
    z.strictObject({ currency, amount: money, nonce, instructions: z.string().max(800).optional() }),
  )
  if (form.currency === 'USD' && form.amount % 10 !== 0) fail(400, 'invalid_input')
  requireEnabled(c.env, form.currency)
  const { id: uid } = c.var.member,
    db = c.env.DB
  const id = uuid()
  const [, found] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `INSERT INTO payments(id,user_id,currency,amount,nonce) SELECT ?,?,?,?,?
      WHERE (?='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=? AND active=1
        AND instructions=coalesce(?,instructions))
        AND EXISTS(SELECT 1 FROM operators WHERE role IN ('admin','finance') AND user_id<>?))
      AND (SELECT count(*) FROM payments WHERE user_id=? AND currency=? AND state='pending')<5
      ON CONFLICT(user_id,nonce) DO NOTHING`,
      id,
      uid,
      form.currency,
      form.amount,
      form.nonce,
      form.currency,
      form.currency,
      form.instructions ?? null,
      uid,
      uid,
      form.currency,
    ),
    sql(
      db,
      'SELECT id,currency,amount,state FROM payments WHERE user_id=? AND nonce=?',
      uid,
      form.nonce,
    ),
  ])
  const payment = found.results[0]
  if (
    !payment &&
    form.instructions !== undefined &&
    (await sql(
      db,
      'SELECT 1 FROM settings WHERE currency=? AND instructions IS NOT ?',
      form.currency,
      form.instructions,
    ).first())
  )
    fail(409, 'instructions_changed')
  if (
    !payment &&
    form.currency !== 'TST' &&
    !(await sql(
      db,
      "SELECT 1 FROM operators WHERE role IN ('admin','finance') AND user_id<>? LIMIT 1",
      uid,
    ).first())
  )
    fail(409, 'reviewer_required')
  if (!payment) fail(409, 'payment_limit_or_inactive')
  if (payment.currency !== form.currency || payment.amount !== form.amount)
    fail(409, 'idempotency_conflict')
  return c.json(payment, payment.id === id ? 201 : 200)
})
