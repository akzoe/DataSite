import { parameterIssue } from '../../inputs/index'
import { sponsorship } from '../../trials/index'
import { z } from 'zod'
import { body, type Ctx, digest, fail, nonce, slug, sql, uuid } from '../../http/server'
import { authenticateCall } from '../../keys/authenticate.server'
import { requireEnabled } from '../../money/server'
import { type Source, prepareDelivery } from '../../delivery/server'
import { retainedResult } from '../retention'
import type { Order } from './receipt.server'

const inputSchema = z.strictObject({
  value: z.string().trim().optional(),
})
function queryInput(c: Ctx) {
  const params = new URL(c.req.url).searchParams
  if (params.size > 1 || (params.size && !params.has('value'))) fail(400, 'invalid_parameter')
  return inputSchema.parse({ value: params.get('value') ?? undefined })
}

export async function reserveCall(c: Ctx) {
  // Hono also routes HEAD to GET. Only explicit calls may create an order.
  if (c.req.method !== 'GET' && c.req.method !== 'POST') fail(405, 'method_not_allowed')
  const db = c.env.DB
  const credential = await authenticateCall(c)
  const { user_id: uid, currency: unit, id: kid } = credential
  const product = slug.parse(c.req.param('slug'))
  const header = nonce.safeParse(c.req.header('idempotency-key'))
  if (!header.success) fail(400, 'invalid_input', { field: 'Idempotency-Key', reason: 'invalid_nonce' })
  const idempotency = header.data
  const input = c.req.method === 'GET' ? queryInput(c) : await body(c, inputSchema)
  const fingerprint = digest(JSON.stringify([kid, product, input.value ?? null]))
  const existing = () =>
    sql(
      db,
      `SELECT id,currency,price,state,fingerprint,failure,sponsored,points,
    CASE WHEN fingerprint=? THEN ${retainedResult} END AS result FROM calls
    WHERE user_id=? AND currency=? AND nonce=?`,
      fingerprint,
      uid,
      unit,
      idempotency,
    ).first<Order>()
  const replay = (record: Order) => {
    if (record.fingerprint !== fingerprint) fail(409, 'idempotency_conflict')
    return { kind: 'replay' as const, record }
  }
  const previous = await existing()
  if (previous) return replay(previous)
  if (credential.restricted) fail(403, 'account_paused')
  requireEnabled(c.env, 'call', unit)
  const source = await sql(
    db,
    `SELECT s.*,p.price FROM available_products p JOIN sources s ON s.id=p.source_id
    WHERE p.slug=? AND p.published=1 AND p.currency=? AND
    (p.currency='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))`,
    product,
    unit,
  ).first<Source & { price: number }>()
  if (!source) fail(404, 'product_unavailable')
  const sponsored = source.sponsored_id !== null
  const directoryId = source.sponsored_id ?? source.brightdata
  const issue = parameterIssue(directoryId, source.parameter, input.value)
  if (issue) {
    await sql(
      db,
      `INSERT INTO input_rejections(day,slug,rejected) VALUES(unixepoch()/86400,?,1)
      ON CONFLICT(day,slug) DO UPDATE SET rejected=rejected+1`,
      product,
    )
      .run()
      .catch(() => console.warn('input_counter_failed'))
    fail(400, 'invalid_parameter', issue)
  }
  if (source.brightdata && unit === 'TST') fail(403, 'test_source_public_only')

  if (sponsored && (unit !== 'TST' || source.price !== sponsorship.points || source.id !== product))
    fail(409, 'configuration_changed')
  const deliver = prepareDelivery(c.env, source, input.value)
  const id = uuid()
  const member = unit === 'TST' ? null : await sql(
    db,
    'SELECT points FROM memberships WHERE user_id=? AND expires_at>unixepoch() AND points>0',
    uid,
  ).first<number>('points')
  const points = member && member > 0 ? 1 : 0
  // The insert, balance guard and ledger trigger run inside one SQLite write transaction.
  // Membership points pay first; an exhausted or expired membership falls back to the wallet (overage).
  const reserved = await sql(
    db,
    points
      ? `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,sponsored,points)
    SELECT ?,k.user_id,k.id,p.currency,p.slug,p.price,?,?,0,1 FROM available_products p
      JOIN api_keys k ON k.id=? AND k.currency=p.currency
      JOIN memberships m ON m.user_id=k.user_id AND m.points>=1 AND m.expires_at>unixepoch()
    WHERE p.slug=? AND p.source_id=? AND p.price=? AND p.published=1 AND k.revoked_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=k.user_id)
      AND k.user_id=? AND (p.currency='TST' OR
        EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))
    ON CONFLICT(user_id,currency,nonce) DO NOTHING RETURNING id`
      : `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,sponsored,points)
    SELECT ?,k.user_id,k.id,p.currency,p.slug,p.price,?,?,?,0 FROM available_products p
      JOIN api_keys k ON k.id=? AND k.currency=p.currency
      JOIN wallets w ON w.currency=p.currency AND w.user_id=k.user_id
    WHERE p.slug=? AND p.source_id=? AND p.price=? AND p.published=1 AND k.revoked_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=k.user_id)
      AND w.available>=p.price AND k.user_id=? AND (p.currency='TST' OR
        EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))
      AND (?=0 OR (
        (SELECT count(*) FROM calls WHERE sponsored=1) < ? AND
        (SELECT count(*) FROM calls WHERE sponsored=1 AND user_id=k.user_id) < ?
      ))
    ON CONFLICT(user_id,currency,nonce) DO NOTHING RETURNING id`,
    id,
    idempotency,
    fingerprint,
    ...(points
      ? [kid, product, source.id, source.price, uid]
      : [Number(sponsored), kid, product, source.id, source.price, uid, Number(sponsored), sponsorship.total, sponsorship.perAccount]),
  ).first()
  if (!reserved) {
    const winner = await existing()
    if (winner) return replay(winner)
    if (await sql(db, 'SELECT 1 FROM call_restrictions WHERE user_id=?', uid).first())
      fail(403, 'account_paused')
    const funds = await sql(
      db,
      'SELECT available FROM wallets WHERE user_id=? AND currency=?',
      uid,
      unit,
    ).first<number>('available')
    if ((funds ?? 0) < source.price) fail(402, 'insufficient_funds')
    if (sponsored) {
      const quota = await sql(
        db,
        'SELECT count(*) AS used, count(*) FILTER (WHERE user_id=?) AS mine FROM calls WHERE sponsored=1',
        uid,
      ).first<{ used: number; mine: number }>()
      if (quota && quota.used >= sponsorship.total) fail(403, 'sponsorship_exhausted')
      if (quota && quota.mine >= sponsorship.perAccount) fail(403, 'trial_limit')
    }
    fail(409, 'configuration_changed')
  }

  return { kind: 'reserved' as const, id, product, unit, source, deliver, existing, points }
}
export type Reservation = Extract<Awaited<ReturnType<typeof reserveCall>>, { kind: 'reserved' }>
