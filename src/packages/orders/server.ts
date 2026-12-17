import { receipts } from '../vault/server'
import { retentionSeconds, retainedResult } from '../calls/retention'
import { orderQuery } from './query'
import { z } from 'zod'
import { currency, body, type Ctx, fail, label, sql } from '../http/server'

export const cursor = z.strictObject({ time: z.int(), id: z.string().max(96), rank: z.int().optional() })
type Cursor = z.infer<typeof cursor>
type Row = Record<string, unknown>
const columns = `c.id,c.slug,c.key_id,c.nonce,c.currency,c.price,c.state,c.failure,c.created_at,c.finished_at,c.sponsored,
  CASE WHEN c.state='succeeded' THEN c.price ELSE 0 END AS charged,v.title,v.contract,
  k.label AS key_label,k.prefix AS key_prefix`
const tables = `FROM calls c JOIN order_versions v ON v.call_id=c.id JOIN api_keys k ON k.id=c.key_id`

export function orders(
  db: D1Database,
  owner: string | null,
  query = '',
  after?: Cursor,
  unit?: string,
  customer?: string,
) {
  const { where, args } = orderQuery(owner, query, after, unit, customer)
  return sql(
    db,
    `SELECT ${columns} ${owner === null ? ',u.email,c.user_id' : ''} ${tables}
    ${owner === null ? 'JOIN user u ON u.id=c.user_id' : ''}
    ${where}
    ORDER BY c.created_at DESC,c.id DESC LIMIT 51`,
    ...args,
  )
}

export function transactions(
  db: D1Database,
  owner: string,
  kind: 'payments' | 'ledger' | 'keys',
  after?: Cursor,
) {
  if (kind === 'keys')
    return sql(
      db,
      `SELECT k.id,k.label,k.prefix,k.currency,k.created_at,k.revoked_at,
      (SELECT max(c.created_at) FROM calls c WHERE c.key_id=k.id) last_used,
      (SELECT count(*) FROM calls c WHERE c.key_id=k.id) calls
      FROM api_keys k WHERE k.user_id=? ${after ? 'AND ((k.revoked_at IS NULL),k.created_at,k.id)<(?,?,?)' : ''}
      ORDER BY (k.revoked_at IS NULL) DESC,k.created_at DESC,k.id DESC LIMIT 51`,
      owner,
      ...(after ? [after.rank ?? 0, after.time, after.id] : []),
    )
  if (kind === 'ledger')
    return sql(
      db,
      `SELECT * FROM ledger WHERE user_id=? ${after ? 'AND seq<?' : ''}
    ORDER BY seq DESC LIMIT 51`,
      owner,
      ...(after ? [after.time] : []),
    )
  return sql(
    db,
    `SELECT id,currency,amount,state,created_at,reviewed_at,note,nonce='TRIAL' AS trial
    FROM payments WHERE user_id=? ${after ? "AND ((state='pending'),created_at,id)<(?,?,?)" : ''}
    ORDER BY (state='pending') DESC,created_at DESC,id DESC LIMIT 51`,
    owner,
    ...(after ? [after.rank ?? 0, after.time, after.id] : []),
  )
}

export function historyPage(rows: Row[], kind: 'ledger' | 'payments' | 'calls' | 'groups' | 'keys') {
  const result = rows.slice(0, 50)
  const last = result.at(-1)
  const next =
    rows.length > 50 && last
      ? {
          time: last.seq ?? last.created_at ?? 0,
          id: last.id ?? '',
          ...(kind === 'keys' ? { rank: Number(last.revoked_at === null) } : {}),
          ...(kind === 'payments' ? { rank: Number(last.state === 'pending') } : {}),
        }
      : null
  return { items: result, next }
}

export function history(operator: boolean) {
  return async (c: Ctx) => {
    const { kind, query, after, unit, customer } = await body(
      c,
      z.strictObject({
        kind: z.enum(['calls', 'payments', 'ledger', 'keys']).default('calls'),
        query: z.string().trim().max(200).default(''),
        after: cursor.optional(),
        unit: currency.optional(),
        customer: label(128).optional(),
      }),
    )
    if (operator && kind !== 'calls') fail(400, 'invalid_input')
    if ((!operator && customer) || (kind !== 'calls' && unit)) fail(400, 'invalid_input')
    const owner = c.var.member.id
    const statement =
      kind === 'calls'
        ? orders(c.env.DB, operator ? null : owner, query, after, unit, customer)
        : transactions(c.env.DB, owner, kind, after)
    return c.json(historyPage((await statement.all()).results, kind))
  }
}

export function orderDetail(operator: boolean) {
  return async (c: Ctx) => {
    const id = label(96).parse(c.req.param('id'))
    const args = operator ? [id] : [id, c.var.member.id]
    const db = c.env.DB
    const [orders, entries] = await db.batch<Row>([
      sql(
        db,
        `SELECT ${columns},c.finished_at+${retentionSeconds} AS expires_at,
          c.result IS NOT NULL AND c.finished_at>unixepoch()-${retentionSeconds} AS retrievable
          ${operator ? ',u.email,c.user_id,c.sent_at,c.upstream_status,v.release' : ''} ${tables}
          ${operator ? 'JOIN user u ON u.id=c.user_id' : ''}
          WHERE c.id=? ${operator ? '' : 'AND c.user_id=?'}`,
        ...args,
      ),
      sql(
        db,
        `SELECT seq,event_id,kind,currency,available_delta,held_delta,created_at FROM ledger
        WHERE event_id=? AND kind IN ('hold','capture','release') ${operator ? '' : 'AND user_id=?'} ORDER BY seq`,
        ...args,
      ),
    ])
    if (!orders.results.length) fail(404, 'order_not_found')
    return c.json({ order: orders.results[0], ledger: entries.results })
  }
}

export async function savedResult(c: Ctx) {
  const id = label(96).parse(c.req.param('id'))
  const order = await sql(
    c.env.DB,
    `SELECT state,${retainedResult} AS result
    FROM calls WHERE id=? AND user_id=?`,
    id,
    c.var.member.id,
  ).first<{ result: string | null; state: string }>()
  if (!order) fail(404, 'order_not_found')
  if (order.state !== 'succeeded') fail(409, 'no_saved_result')
  if (!order.result) fail(410, 'result_expired')
  return c.body(await receipts.read(c.env, id, order.result), 200, {
    'Content-Type': 'application/json; charset=utf-8',
  })
}

export function reviewQueue(db: D1Database, pending: boolean, after?: Cursor) {
  const condition = pending ? "p.state='pending'" : "p.state<>'pending'"
  const sort = pending ? "(p.currency='TST'),p.created_at,p.id" : 'p.reviewed_at DESC,p.id DESC'
  const page = pending
    ? "AND ((p.currency='TST'),p.created_at,p.id)>(?,?,?)"
    : 'AND (p.reviewed_at,p.id)<(?,?)'
  const args = after ? [...(pending ? [after.rank ?? 0] : []), after.time, after.id] : []
  return sql(
    db,
    `SELECT p.*,u.email,r.email AS reviewer_email FROM payments p JOIN user u ON p.user_id=u.id LEFT JOIN user r ON r.id=p.reviewer
    WHERE ${condition} AND p.nonce<>'TRIAL' ${after ? page : ''} ORDER BY ${sort} LIMIT 101`,
    ...args,
  )
}
export function reviewPage(rows: Row[], pending: boolean) {
  const last = rows[99]
  return {
    items: rows.slice(0, 100),
    next:
      rows.length > 100
        ? {
            id: last.id,
            time: pending ? last.created_at : last.reviewed_at,
            rank: Number(last.currency === 'TST'),
          }
        : null,
  }
}

export async function reviews(c: Ctx) {
  const { pending, after } = await body(
    c,
    z.strictObject({ pending: z.boolean(), after: cursor.optional() }),
  )
  const rows = await reviewQueue(c.env.DB, pending, after).all()
  return c.json(reviewPage(rows.results, pending))
}
