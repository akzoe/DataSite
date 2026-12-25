import { z } from 'zod'
import { body, fail, label, sql, type Ctx } from '../http/server'
import { cursor, historyPage } from '../pagination/server'
import { audit } from '../audit/server'

const searchPage = z.strictObject({
  query: z.string().trim().max(200).default(''),
  after: cursor.optional(),
})
export async function listCustomers(c: Ctx) {
  const { query, after } = await body(c, searchPage)
  const rows = await sql(
    c.env.DB,
    `SELECT u.id,u.name,u.email,u.email_verified,u.created_at,
    r.created_at AS restricted,
    (SELECT count(*) FROM api_keys k WHERE k.user_id=u.id AND (revoked_at IS NULL)=1) AS keys,
    (SELECT count(*) FROM calls x WHERE x.user_id=u.id) AS requests,
    (SELECT max(x.created_at) FROM calls x WHERE x.user_id=u.id) AS latest,
    (SELECT count(*) FROM calls x WHERE x.user_id=u.id AND sponsored=1) AS attempts
    FROM user u LEFT JOIN call_restrictions r ON r.user_id=u.id
    WHERE NOT EXISTS(SELECT 1 FROM operators o WHERE o.user_id=u.id)
      ${query ? 'AND (u.id=? OR u.email=lower(?))' : ''}
      ${after ? 'AND (u.created_at,u.id)<(?,?)' : ''}
    ORDER BY u.created_at DESC,u.id DESC LIMIT 51`,
    ...(query ? [query, query] : []),
    ...(after ? [after.time, after.id] : []),
  ).all()
  return c.json(historyPage(rows.results, 'calls'))
}
export async function setRestriction(c: Ctx) {
  const { id, paused, reason } = await body(
    c,
    z.strictObject({ id: label(128), paused: z.boolean(), reason: label(160) }),
  )
  const db = c.env.DB,
    operator = c.var.member.id
  const change = paused
    ? sql(
        db,
        `INSERT INTO call_restrictions(user_id,operator_id,reason)
        SELECT id,?,? FROM user WHERE id=? AND NOT EXISTS(SELECT 1 FROM operators WHERE user_id=user.id)
        ON CONFLICT DO NOTHING RETURNING user_id`,
        operator,
        reason,
        id,
      )
    : sql(db, 'DELETE FROM call_restrictions WHERE user_id=? RETURNING user_id', id)
  const [saved] = await db.batch([
    change,
    audit(c, 'access_changed', id, { from: !paused, to: paused, reason }),
  ])
  if (!saved.results.length) fail(409, 'configuration_changed')
  return c.json({ ok: true })
}
