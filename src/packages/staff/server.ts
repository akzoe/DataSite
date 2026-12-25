import { mailbox } from '../identity/mailbox'
import { Hono } from 'hono'
import { z } from 'zod'
import { body, digest, fail, label, type Site, sql, token, type Ctx } from '../http/server'
import { audit } from '../audit/server'

export const staff = new Hono<Site>()
staff.get('/staff', async (c) => {
  const [members, requests] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT o.role,o.user_id,u.email FROM operators o JOIN user u ON u.id=o.user_id ORDER BY o.added_at`,
    ),
    c.env.DB
      .prepare(`SELECT r.user_id,u.email,r.requested_at,r.issued_at FROM email_requests r JOIN user u ON u.id=r.user_id
      WHERE u.email_verified=0 AND r.requested_at>unixepoch()-${mailbox.retentionSeconds} AND
      (r.issued_at IS NULL OR r.issued_at<=unixepoch()-${mailbox.validSeconds}) ORDER BY r.requested_at LIMIT 50`),
  ])
  return c.json({ members: members.results, requests: requests.results })
})
staff.post('/staff', assignRole)
staff.post('/staff/verification', prepareVerification)
staff.get('/metrics', readUsage)
export async function assignRole(c: Ctx) {
  const { id, email, role, reason } = await body(
    c,
    z.strictObject({
      id: label(128),
      email: z.email().max(200),
      role: z.enum(['finance', 'support', 'catalog', 'remove']),
      reason: label(160),
    }),
  )
  const uid = c.var.member.id,
    db = c.env.DB
  if (id === uid) fail(403, 'operator_required')
  const previous = await sql(db, 'SELECT role FROM operators WHERE user_id=?', id).first<string>('role')
  const change =
    role === 'remove'
      ? sql(
          db,
          `DELETE FROM operators WHERE user_id=? AND role<>'admin' AND role=?
       AND EXISTS(SELECT 1 FROM user WHERE id=? AND email=?) RETURNING user_id`,
          id,
          previous,
          id,
          email.toLowerCase(),
        )
      : sql(
          db,
          `INSERT INTO operators(user_id,role)
       SELECT id,? FROM user WHERE id=? AND email=? AND email_verified=1
       AND NOT EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=user.id)
       AND (SELECT role FROM operators WHERE user_id=user.id) IS ?
       ON CONFLICT(user_id) DO UPDATE SET role=excluded.role WHERE role<>'admin' AND role<>excluded.role
       RETURNING user_id`,
          role,
          id,
          email.toLowerCase(),
          previous,
        )
  const [saved] = await db.batch([
    change,
    audit(c, 'role_changed', id, {
      role,
      reason,
      from: previous ?? 'customer',
      to: role === 'remove' ? 'customer' : role,
    }),
  ])
  if (!saved.results.length) fail(409, 'staff_unchanged')
  return c.json({ ok: true })
}
// Only a full administrator may prepare replies to explicitly requested verification emails.
// The code cannot authenticate a session or reset a login key.
export async function prepareVerification(c: Ctx) {
  const { id } = await body(c, z.strictObject({ id: label(128) }))
  if (id === c.var.member.id) fail(403, 'self_review')
  const code = token('verify_'),
    db = c.env.DB
  const [request] = await db.batch([
    sql(
      db,
      `UPDATE email_requests SET issued_at=unixepoch(),digest=? WHERE user_id=?
      AND requested_at>unixepoch()-${mailbox.retentionSeconds} AND (issued_at IS NULL OR issued_at<=unixepoch()-${mailbox.validSeconds})
      RETURNING user_id`,
      digest(code),
      id,
    ),
    audit(c, 'email_prepared', id),
  ])
  if (!request.results.length) fail(409, 'configuration_changed')
  return c.json({ code })
}
export async function readUsage(c: Ctx) {
  // UTC days, limited to seven. No queries, credentials, contact details or payloads.
  // Hint a sparse week so SQLite can seek by date before ANALYZE and still use calls_product after it.
  const results = await c.env.DB.prepare(
    `WITH traffic AS (
    SELECT slug,count(*) AS accepted,sum(sponsored) AS attempts,count(sent_at) AS submitted,
      sum(state='reserved') AS pending,sum(state='succeeded') AS successes,
      sum(state='released') AS failed,sum(CASE WHEN state='released' THEN price ELSE 0 END) AS returned,
      sum(finished_at-c.created_at) AS duration,
      sum(failure='source_denied') AS denied,sum(failure IN ('expired_hold','upstream_timeout')) AS timed_out,
      sum(failure='no_results') AS empty,sum(failure='invalid_payload') AS invalid,
      sum(failure='source_rejected') AS refused,sum(failure='source_busy') AS busy,
      count(r.seq) AS known,sum(r.usd_micros) AS micros
    FROM calls c LEFT JOIN current_costs r ON r.call_id=c.id
    WHERE likelihood(c.created_at>=(unixepoch()/86400-6)*86400,0.005) GROUP BY slug
  ), activity AS (
    SELECT slug,sum(rejected) AS rejected FROM (
      SELECT slug,rejected FROM input_rejections WHERE day>=unixepoch()/86400-6
      UNION ALL SELECT slug,NULL FROM traffic
    ) GROUP BY slug
  )
  SELECT p.slug,p.site,p.currency,t.accepted,t.attempts,t.submitted,t.pending,t.successes,
    t.failed,t.returned,t.duration,t.denied,t.timed_out,t.empty,t.invalid,t.refused,t.busy,a.rejected,t.known,t.micros
    FROM activity a JOIN api_operations p ON p.slug=a.slug
    LEFT JOIN traffic t ON t.slug=a.slug
    ORDER BY t.failed DESC,t.accepted DESC,p.slug`,
  ).all()
  return c.json(results.results)
}
