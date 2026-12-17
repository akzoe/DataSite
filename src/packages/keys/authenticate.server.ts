import { sql, fail, digest, type Ctx } from '../http/server'
export async function authenticateCall(c: Ctx) {
  const key = c.req.header('authorization')?.match(/^Bearer (ds_(?:test|live)_[\w-]{43})$/)?.[1]
  if (!key) fail(401, 'invalid_api_key')
  const db = c.env.DB
  const credential = await sql(
    db,
    'SELECT id,user_id,currency,EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=k.user_id) AS restricted FROM api_keys k WHERE digest=? AND revoked_at IS NULL',
    digest(key),
  ).first<{ id: string; user_id: string; currency: string; restricted: number }>()
  if (!credential) fail(401, 'invalid_api_key')
  return credential
}
