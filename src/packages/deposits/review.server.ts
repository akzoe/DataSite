import { isCardPending } from '../money/index'
import { z } from 'zod'
import { currency, fiat, money } from '../money/validation.server'
import { body, type Ctx, fail, label, sql } from '../http/server'
import { audit } from '../audit/server'
import { requireEnabled } from '../money/server'

const decision = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('approved'),
    amount: money,
    currency,
    reference: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9_-]{5,63}$/),
  }),
  z.strictObject({ state: z.literal('rejected'), note: label(160) }),
])
export async function reviewDeposit(c: Ctx) {
  const id = z.uuid().parse(c.req.param('id'))
  const form = await body(c, decision)
  const approve = form.state === 'approved'
  const db = c.env.DB
  const payment = await sql(
    db,
    'SELECT user_id,amount,currency,state,reference,note FROM payments WHERE id=?',
    id,
  ).first()
  if (!payment) fail(404, 'payment_missing')
  requireEnabled(
    c.env,
    approve ? 'approve' : 'reject',
    approve ? form.currency : String(payment.currency),
  )
  if (approve && (payment.amount !== form.amount || payment.currency !== form.currency))
    fail(409, 'payment_mismatch')
  if (payment.currency !== 'TST' && payment.user_id === c.var.member.id) fail(403, 'self_review')
  const reference = approve ? form.reference : null
  const note = approve ? null : form.note
  if (payment.state === form.state && payment.reference === reference && payment.note === note)
    return c.json({ ok: true, replayed: true })
  if (payment.state !== 'pending') fail(409, 'already_reviewed')
  const [changed, , current] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `UPDATE payments SET state=?,reviewer=?,reference=?,note=?,reviewed_at=unixepoch()
      WHERE id=? AND state='pending' AND NOT EXISTS(
        SELECT 1 FROM payments other WHERE other.currency=payments.currency AND other.reference=?)
      RETURNING id`,
      form.state,
      c.var.member.id,
      reference,
      note,
      id,
      reference,
    ),
    audit(c, `payment_${form.state}` as const, id, { from: 'pending', to: form.state, reason: note }),
    sql(db, 'SELECT state,reference,note FROM payments WHERE id=?', id),
  ])
  if (!changed.results.length) {
    const saved = current.results[0]
    if (saved.state === form.state && saved.reference === reference && saved.note === note)
      return c.json({ ok: true, replayed: true })
    fail(409, saved.state === 'pending' ? 'duplicate_receipt' : 'already_reviewed')
  }
  return c.json({ ok: true, replayed: false })
}
export async function configureFunding(c: Ctx) {
  const form = await body(
    c,
    z.strictObject({
      currency: fiat,
      instructions: z.string().trim().min(4).max(800),
      active: z.boolean(),
    }),
  )
  requireEnabled(c.env, form.active ? 'activate' : 'pause', form.currency)
  if (form.active && isCardPending(form.instructions)) fail(409, 'card_pending')
  const [saved] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env.DB,
      `UPDATE settings SET currency=?,instructions=?,active=? WHERE id=1 AND (currency IS NULL OR currency=?)
      AND (instructions IS ? OR NOT EXISTS (
        SELECT 1 FROM payments WHERE state='pending' AND currency=settings.currency
      )) RETURNING id`,
      form.currency,
      form.instructions,
      Number(form.active),
      form.currency,
      form.instructions,
    ),
    audit(c, form.active ? 'funding_enabled' : 'funding_disabled', form.currency),
  ])
  if (!saved.results.length) {
    const unit = await c.env.DB.prepare('SELECT currency FROM settings WHERE id=1').first<string>(
      'currency',
    )
    fail(409, unit === form.currency ? 'pending_transfers' : 'fixed_currency')
  }
  return c.json({ ok: true })
}
