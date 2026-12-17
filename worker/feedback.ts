import { z } from 'zod'
import { body, type Ctx, fail, sql } from './common'

const offer = z.literal('usd-cent-1000-v1')
const account = z.string().min(1).max(128)
const input = z.union([
  z.strictObject({ offer, account }),
  z.strictObject({
    offer,
    account,
    revision: z.int().nonnegative(),
    choice: z.enum(['accept', 'direct', 'price', 'fit']).nullable(),
  }),
])

export async function feedback(c: Ctx) {
  if (c.env.LIVE_CAPABLE !== 'no' || c.var.member.operator) fail(403, 'feedback_unavailable')
  const data = await body(c, input)
  const db = c.env.DB
  const id = c.var.member.id
  if (id !== data.account) fail(409, 'feedback_changed')
  const eligible =
    "SELECT user_id FROM trial_audience WHERE user_id=? AND cohort='unverified' AND tried=1"
  const write =
    'choice' in data
      ? sql(
          db,
          `UPDATE trial_feedback SET choice=?, answered_at=CASE WHEN ? IS NOT NULL THEN unixepoch() END,
        revision=revision+1 WHERE user_id IN (${eligible}) AND offer=? AND revision=? AND choice IS NOT ?`,
          data.choice,
          data.choice,
          id,
          data.offer,
          data.revision,
          data.choice,
        )
      : sql(
          db,
          `INSERT INTO trial_feedback(user_id,offer) SELECT user_id,? FROM (${eligible})
        WHERE 1 ON CONFLICT(user_id) DO NOTHING`,
          data.offer,
          id,
        )
  const [, saved] = await db.batch<{ choice: string | null; revision: number }>([
    write,
    sql(
      db,
      `SELECT choice,revision FROM trial_feedback WHERE user_id IN (${eligible}) AND offer=?`,
      id,
      data.offer,
    ),
  ])
  const row = saved.results[0]
  if (!row) fail(403, 'feedback_unavailable')
  if ('choice' in data && data.choice !== row.choice) fail(409, 'feedback_changed')
  return c.json(row)
}
