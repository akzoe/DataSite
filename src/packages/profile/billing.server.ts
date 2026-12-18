import { z } from 'zod'
import { body, type Ctx, fail, label, sql } from '../http/server'
import { cursor } from '../pagination/server'
import { billingProfiles } from '../vault/server'

const details = z.strictObject({
  name: label(160),
  email: z.email().max(200),
  address: label(300),
  city: label(100),
  region: label(100).optional(),
  postalCode: label(32).optional(),
  country: label(100),
  taxId: label(64).optional(),
})
const command = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('save'),
    revision: z.int().nonnegative(),
    details: details.nullable(),
  }),
  z.strictObject({ action: z.literal('receipts'), after: cursor.optional() }),
])

export async function billingInfo(c: Ctx) {
  const db = c.env.DB
  const owner = c.var.member.id
  if (c.req.method === 'GET') {
    const row = await sql(
      db,
      'SELECT payload,revision FROM billing_profiles WHERE user_id=?',
      owner,
    ).first<{ payload: string | null; revision: number }>()
    return c.json({
      revision: row?.revision ?? 0,
      details: row?.payload
        ? details.parse(JSON.parse(await billingProfiles.read(c.env, owner, row.payload)))
        : null,
    })
  }
  const input = await body(c, command)
  if (input.action === 'receipts') {
    const { after } = input
    const { results } = await sql(
      db,
      `SELECT id,reviewed_at,currency,amount FROM payments
      WHERE user_id=? AND state='approved' AND currency<>'TST'
      ${after ? 'AND (reviewed_at,id)<(?,?)' : ''}
      ORDER BY reviewed_at DESC,id DESC LIMIT 51`,
      owner,
      ...(after ? [after.time, after.id] : []),
    ).all()
    const last = results[49]
    return c.json({
      items: results.slice(0, 50),
      next: results.length > 50 ? { time: last.reviewed_at, id: last.id } : null,
    })
  }
  const sealed = input.details
    ? await billingProfiles.save(c.env, owner, JSON.stringify(input.details))
    : null
  // Clearing removes the ciphertext but preserves the revision to reject stale saves.
  const saved = await (
    input.revision === 0
      ? sql(
          db,
          'INSERT INTO billing_profiles(user_id,payload,revision) VALUES(?,?,1) ON CONFLICT(user_id) DO NOTHING',
          owner,
          sealed,
        )
      : sql(
          db,
          'UPDATE billing_profiles SET payload=?,revision=revision+1 WHERE user_id=? AND revision=?',
          sealed,
          owner,
          input.revision,
        )
  ).run()
  if (!saved.meta.changes) fail(409, 'billing_changed')
  return c.json({ revision: input.revision + 1, details: input.details })
}
