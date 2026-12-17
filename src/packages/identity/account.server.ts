import { Hono } from 'hono'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { z } from 'zod'
import { body, type Ctx, digest, fail, type Site, sql, token, uuid } from '../http/server'
import { loginDigest } from './server'
import { requireEnabled } from '../money/server'

const step = z.union([
  z.literal('prepare'),
  z.strictObject({
    key: z.string().regex(/^ds_(login|test|live)_[\w-]{43}$/),
    until: z.int(),
    proof: z.string().regex(/^[a-f0-9]{64}$/),
  }),
])
// Return the new secret before invalidating an old one. Confirmation is bound to this action.
function prepare(c: Ctx, action: string, prefix: string, state: z.infer<typeof step>) {
  const key = state === 'prepare' ? token(prefix) : state.key
  const until = state === 'prepare' ? Date.now() + 600000 : state.until
  const proof = createHmac('sha256', c.env.AUTH_SECRET)
    .update(JSON.stringify(['replace/v1', action, key, until]))
    .digest()
  if (
    state !== 'prepare' &&
    (!key.startsWith(prefix) ||
      Date.now() >= until ||
      !timingSafeEqual(proof, Buffer.from(state.proof, 'hex')))
  )
    fail(400, 'invalid_proof')
  return { key, until, proof: proof.toString('hex') }
}

export const account = new Hono<Site>()
account.get('/account', async (c) => {
  const me = c.var.member
  const [sessions, recovery, email] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env.DB,
      `SELECT id,created_at,expires_at,id=? AS current FROM session
      WHERE user_id=? AND expires_at>? ORDER BY current DESC,created_at DESC LIMIT 51`,
      c.var.sessionId,
      me.id,
      Date.now(),
    ),
    sql(c.env.DB, 'SELECT created_at FROM recovery_keys WHERE user_id=?', me.id),
    sql(
      c.env.DB,
      'SELECT requested_at,issued_at FROM email_requests WHERE user_id=? AND requested_at>unixepoch()-604800',
      me.id,
    ),
  ])
  return c.json({
    sessions: sessions.results.slice(0, 50),
    more: sessions.results.length > 50,
    recovery: recovery.results[0]?.created_at ?? null,
    email: email.results[0] ?? null,
  })
})
account.post('/sessions/end', async (c) => {
  const { id } = await body(c, z.strictObject({ id: z.string().min(1).max(128).optional() }))
  const deleted = await sql(
    c.env.DB,
    `DELETE FROM session WHERE user_id=? AND id<>? AND (? IS NULL OR id=?)`,
    c.var.member.id,
    c.var.sessionId,
    id ?? null,
    id ?? null,
  ).run()
  return c.json({ ended: deleted.meta.changes })
})
account.post('/recovery', async (c) => {
  const { loginKey } = await body(
    c,
    z.strictObject({ loginKey: z.string().regex(/^ds_login_[\w-]{43}$/) }),
  )
  const key = token('ds_backup_')
  const saved = await sql(
    c.env.DB,
    `INSERT INTO recovery_keys(user_id,digest) SELECT user_id,? FROM account
    WHERE user_id=? AND provider_id='credential' AND password=?
    ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,created_at=unixepoch() RETURNING user_id`,
    digest(key),
    c.var.member.id,
    loginDigest(c, loginKey).toString('hex'),
  ).first()
  if (!saved) fail(401, 'invalid_login')
  return c.json({ key }, 201)
})

export async function restore(c: Ctx) {
  const {
    email,
    recovery,
    step: state,
  } = await body(
    c,
    z.strictObject({
      email: z.email().max(200),
      recovery: z.string().regex(/^ds_backup_[\w-]{43}$/),
      step,
    }),
  )
  const db = c.env.DB
  const hash = digest(recovery)
  const match = `SELECT r.user_id FROM recovery_keys r JOIN user u ON u.id=r.user_id WHERE u.email=? AND r.digest=?`
  const args = [email.toLowerCase(), hash]
  const next = prepare(c, 'restore:' + args.join(':'), 'ds_login_', state)
  if (state === 'prepare') {
    if (!(await sql(db, match, ...args).first())) fail(400, 'recovery_invalid')
    return c.json(next)
  }
  const [updated] = await db.batch([
    sql(
      db,
      `UPDATE account SET password=?,updated_at=? WHERE provider_id='credential' AND user_id=(${match}) RETURNING id`,
      loginDigest(c, next.key).toString('hex'),
      Date.now(),
      ...args,
    ),
    sql(db, `DELETE FROM session WHERE user_id=(${match})`, ...args),
    sql(db, `DELETE FROM recovery_keys WHERE user_id=(${match})`, ...args),
  ])
  if (!updated.results.length) fail(400, 'recovery_invalid')
  return c.json({ ok: true })
}

account.post('/keys/:id/rotate', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const { step: state } = await body(c, z.strictObject({ step }))
  const user = c.var.member.id,
    db = c.env.DB
  const active = `FROM api_keys WHERE id=? AND user_id=? AND revoked_at IS NULL AND
    (currency='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=api_keys.currency AND active=1))`
  const currency = await sql(db, 'SELECT currency ' + active, id, user).first<string>('currency')
  if (!currency) fail(409, 'configuration_changed')
  requireEnabled(c.env, 'rotate', currency)
  const next = prepare(
    c,
    'rotate:' + user + ':' + id,
    currency === 'TST' ? 'ds_test_' : 'ds_live_',
    state,
  )
  if (state === 'prepare') return c.json(next)
  const replacement = uuid()
  const [saved] = await db.batch([
    sql(
      db,
      `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency)
      SELECT ?,user_id,label,?,?,currency ${active} RETURNING id`,
      replacement,
      next.key.slice(0, 14),
      digest(next.key),
      id,
      user,
    ),
    sql(
      db,
      'UPDATE api_keys SET revoked_at=unixepoch() WHERE id=? AND user_id=? AND changes()=1',
      id,
      user,
    ),
  ])
  if (!saved.results.length) fail(409, 'configuration_changed')
  return c.json({ id: replacement })
})

account.post('/email/request', requestMailbox)
account.post('/email/confirm', verifyMailbox)
export async function requestMailbox(c: Ctx) {
  const result = await sql(
    c.env.DB,
    `INSERT INTO email_requests(user_id)
    SELECT id FROM user WHERE id=? AND email_verified=0
    ON CONFLICT(user_id) DO UPDATE SET digest=NULL,requested_at=unixepoch(),issued_at=NULL
    WHERE requested_at<=unixepoch()-1800 RETURNING user_id`,
    c.var.member.id,
  ).first()
  if (!result) fail(409, 'verification_pending')
  return c.json({ ok: true })
}
export async function verifyMailbox(c: Ctx) {
  const { code } = await body(c, z.strictObject({ code: z.string().trim().min(1).max(100) }))
  const user = c.var.member.id
  const [updated] = await c.env.DB.batch([
    sql(
      c.env.DB,
      `UPDATE user SET email_verified=1,updated_at=? WHERE id=? AND email_verified=0
      AND EXISTS(SELECT 1 FROM email_requests WHERE user_id=? AND digest=? AND issued_at>unixepoch()-1800)
      RETURNING id`,
      Date.now(),
      user,
      user,
      digest(code),
    ),
    sql(c.env.DB, 'DELETE FROM email_requests WHERE user_id=? AND changes()=1', user),
  ])
  if (!updated.results.length) fail(400, 'verification_invalid')
  return c.json({ ok: true })
}
