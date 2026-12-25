import { membershipPlan, validPayment } from '../money/index'
import { z } from 'zod'
import { currency, money } from '../money/validation.server'
import { body, type Ctx, fail, nonce, sql, uuid } from '../http/server'
import { requireEnabled } from '../money/server'

export async function claimTrial(c: Ctx) {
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
}
export async function requestDeposit(c: Ctx) {
  const form = await body(
    c,
    z.strictObject({
      currency,
      amount: money,
      nonce,
      instructions: z.string().max(800).optional(),
      plan: z.enum(['member_5000', 'member_25000', 'member_50000']).optional(),
    }),
  )
  if (!validPayment(form.amount, form.currency)) fail(400, 'invalid_input')
  if (form.plan && (form.currency !== 'USD' || form.amount !== membershipPlan(form.plan)?.price))
    fail(400, 'invalid_input')
  requireEnabled(c.env, 'deposit', form.currency)
  const { id: uid } = c.var.member,
    db = c.env.DB
  const id = uuid()
  const [, found] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `INSERT INTO payments(id,user_id,currency,amount,nonce,plan) SELECT ?,?,?,?, ?,?
      WHERE (?='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=? AND active=1
        AND instructions=coalesce(?,instructions))
        AND EXISTS(SELECT 1 FROM operators WHERE role IN ('admin','finance') AND user_id<>?))
      AND (SELECT count(*) FROM payments INDEXED BY payments_account_page
        WHERE user_id=? AND currency=? AND (state='pending')=1)<5
      ON CONFLICT(user_id,nonce) DO NOTHING`,
      id,
      uid,
      form.currency,
      form.amount,
      form.nonce,
      form.plan ?? null,
      form.currency,
      form.currency,
      form.instructions ?? null,
      uid,
      uid,
      form.currency,
    ),
    sql(
      db,
      'SELECT id,currency,amount,state,plan FROM payments WHERE user_id=? AND nonce=?',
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
  if (
    payment.currency !== form.currency ||
    payment.amount !== form.amount ||
    (payment.plan ?? null) !== (form.plan ?? null)
  )
    fail(409, 'idempotency_conflict')
  return c.json(payment, payment.id === id ? 201 : 200)
}
