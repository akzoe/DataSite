const lifetime = 90 * 86400
import { z } from 'zod'
import { topics } from './topics'
import { body, fail, sql, uuid, type Ctx } from '../http/server'
import { audit } from '../audit/server'
import { messages } from '../vault/server'

export async function contact(c: Ctx) {
  const ip = c.req.header('cf-connecting-ip') ?? 'local'
  if (!(await c.env.AUTH_LIMIT.limit({ key: 'contact:' + ip })).success) fail(429, 'rate_limited')
  const { orderId, ...data } = await body(
    c,
    z.strictObject({
      topic: z.enum(topics),
      email: z.email().max(200),
      message: z.string().trim().min(1).max(1500),
      orderId: z.uuid().optional(),
    }),
  )
  if (orderId && !c.var.member) fail(401, 'login_required')
  const id = uuid()
  const payload = await messages.save(c.env, id, JSON.stringify(data))
  const added = await sql(
    c.env.DB,
    `INSERT INTO contact_messages(id,payload,order_id)
    SELECT ?,?,? WHERE ? IS NULL OR EXISTS(SELECT 1 FROM calls WHERE id=? AND user_id=?) RETURNING id`,
    id,
    payload,
    orderId ?? null,
    orderId ?? null,
    orderId ?? null,
    c.var.member?.id ?? null,
  ).first()
  if (!added) fail(404, 'order_not_found')
  return c.json({ id }, 201)
}

const schema = z.strictObject({
  state: z.enum(['open', 'closed', 'any']).default('open'),
  query: z.string().trim().max(96).default(''),
  after: z.strictObject({ id: z.uuid(), time: z.int() }).optional(),
})
export async function inbox(c: Ctx) {
  const legacy = c.req.method === 'GET'
  const { after, query, state } = legacy ? schema.parse({}) : await body(c, schema)
  const cutoff = `unixepoch()-${lifetime}`
  const recent = `m.created_at>${cutoff}`
  // Timestamps are whole seconds. Seek past all expired ties without skipping IDs in the next second.
  const start = query ? '?' : `max(?,${cutoff}+0.5)`
  const cursor = after ? `AND (m.created_at,m.id)>(${start},?)` : ''
  // Lists seek from the cursor first. Exact searches need the ID indexes, not contact_queue.
  const queue = state === 'any' ? '1' : `(m.handled_at IS NULL)=${state === 'open' ? 1 : 0}`
  const condition =
    state === 'any' ? '1' : state === 'open' ? 'm.handled_at IS NULL' : 'm.handled_at IS NOT NULL'
  const where = query
    ? `${condition} AND ${recent} AND (m.id=? OR m.order_id=?) ${cursor}`
    : `${queue} ${cursor} AND ${recent}`
  const rows = await sql(
    c.env.DB,
    `SELECT m.id,m.order_id,m.revision,m.created_at,m.handled_at,m.payload,m.owner,u.name AS assigned
    FROM contact_messages m LEFT JOIN user u ON m.owner=u.id WHERE ${where}
    ORDER BY m.created_at,m.id LIMIT 31`,
    ...(query ? [query, query] : []),
    ...(after ? [after.time, after.id] : []),
  ).all<{ id: string; created_at: number; payload: string }>()
  const items = await Promise.all(
    rows.results.slice(0, 30).map(async ({ payload, ...rest }) => ({
      ...rest,
      ...JSON.parse(await messages.read(c.env, rest.id, payload)),
    })),
  )
  const last = rows.results[29]
  return c.json(
    legacy
      ? items
      : { items, next: rows.results.length > 30 ? { id: last.id, time: last.created_at } : null },
  )
}
export async function handleContact(c: Ctx) {
  const id = z.uuid().parse(c.req.param('id'))
  const { action, revision } = await body(
    c,
    z.strictObject({
      action: z.enum(['claim', 'close', 'reopen']).default('close'),
      revision: z.int().nonnegative().optional(),
    }),
  )
  if (action !== 'close' && revision === undefined) fail(400, 'invalid_input')
  const update =
    action === 'claim'
      ? 'owner=?'
      : action === 'close'
        ? 'handled_at=unixepoch(),owner=coalesce(owner,?)'
        : 'handled_at=NULL,owner=?'
  const [result] = await c.env.DB.batch([
    sql(
      c.env.DB,
      `UPDATE contact_messages SET ${update},revision=revision+1 WHERE id=?
      AND handled_at IS ${action === 'reopen' ? 'NOT ' : ''}NULL AND created_at>unixepoch()-${lifetime}
      AND (? IS NULL OR revision=?) RETURNING id`,
      c.var.member.id,
      id,
      revision ?? null,
      revision ?? null,
    ),
    audit(c, `contact_${action}` as const, id),
  ])
  if (!result.results.length) fail(409, 'configuration_changed')
  return c.json({ ok: true })
}

export function pruneTickets(db: D1Database) {
  return db
    .prepare(
      `DELETE FROM contact_messages WHERE id IN (SELECT id FROM contact_messages WHERE created_at<=unixepoch()-${lifetime} LIMIT 100)`,
    )
    .run()
}
