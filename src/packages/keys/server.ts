import { z } from 'zod'
import { body, type Ctx, currency, digest, fail, label, sql, token, uuid } from '../http/server'
import { requireEnabled } from '../money/server'

export async function issueKey(c: Ctx) {
  const form = await body(c, z.strictObject({ label: label(40), currency }))
  requireEnabled(c.env, 'issue', form.currency)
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
