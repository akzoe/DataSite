import { z } from 'zod'
import { currency } from '../money/validation.server'
import { body, type Ctx, digest, fail, label, sql, token, uuid } from '../http/server'
import { requireEnabled } from '../money/server'

export async function issueKey(c: Ctx) {
  const form = await body(c, z.strictObject({ label: label(40), currency }))
  requireEnabled(c.env, 'issue', form.currency)
  const key = token(prefix(form.currency))
  const id = uuid(),
    uid = c.var.member.id
  const saved = await sql(
    c.env.DB,
    `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency)
    SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM api_keys WHERE user_id=? AND (revoked_at IS NULL)=1)<12
    AND (?='TST' OR EXISTS (SELECT 1 FROM settings WHERE currency=? AND active=1)) RETURNING id`,
    id,
    uid,
    form.label,
    ...storedKey(key),
    form.currency,
    uid,
    form.currency,
    form.currency,
  ).first()
  if (!saved) fail(409, 'key_limit_or_inactive')
  return c.json({ id, key }, 201)
}
export async function revokeKey(c: Ctx) {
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
}

const prefix = (unit: string) => (unit === 'TST' ? 'ds_test_' : 'ds_live_')
const storedKey = (key: string) => [key.slice(0, 14), digest(key)] as const
export async function rotateKey(
  c: Ctx,
  change: (
    action: string,
    prefix: string,
  ) => { next: { key: string; proof: string; until: number }; confirmed: boolean },
) {
  const id = z.uuid().parse(c.req.param('id'))

  const user = c.var.member.id,
    db = c.env.DB
  const active = `FROM api_keys WHERE id=? AND user_id=? AND revoked_at IS NULL AND
    (currency='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=api_keys.currency AND active=1))`
  const currency = await sql(db, 'SELECT currency ' + active, id, user).first<string>('currency')
  if (!currency) fail(409, 'configuration_changed')
  requireEnabled(c.env, 'rotate', currency)
  const { next, confirmed } = change('rotate:' + user + ':' + id, prefix(currency))
  if (!confirmed) return c.json(next)
  const replacement = uuid()
  const [saved] = await db.batch([
    sql(
      db,
      `INSERT INTO api_keys(id,user_id,label,prefix,digest,currency)
      SELECT ?,user_id,label,?,?,currency ${active} RETURNING id`,
      replacement,
      ...storedKey(next.key),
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
}
