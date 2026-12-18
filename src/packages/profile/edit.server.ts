import { z } from 'zod'
import { body, type Ctx, fail, label, sql } from '../http/server'

const displayName = z.strictObject({ name: label(60) })

export async function editProfile(c: Ctx) {
  const { name } = await body(c, displayName)
  const result = await sql(
    c.env.DB,
    'UPDATE user SET name=?, updated_at=? WHERE id=?',
    name,
    Date.now(),
    c.var.member.id,
  ).run()
  if (!result.meta.changes) fail(401, 'login_required')
  return c.json({ name })
}
