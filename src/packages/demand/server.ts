import { survey } from './lib/offers.ts'
import { prelaunch } from '../money/server'
import { z } from 'zod'
import { body, type Ctx, fail, label, sql } from '../http/server'

const offer = z.enum([survey.trial, survey.directory])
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
  if (!prelaunch(c.env) || c.var.member.operator) fail(403, 'feedback_unavailable')
  const data = await body(c, input)
  const db = c.env.DB
  const id = c.var.member.id
  if (id !== data.account) fail(409, 'feedback_changed')
  const kind = data.offer === survey.directory ? 'directory' : 'trial'
  const eligible = `SELECT user_id FROM ${kind}_eligible WHERE user_id=? AND (SELECT active FROM settings)=0`
  const write =
    'choice' in data
      ? sql(
          db,
          `UPDATE ${kind}_feedback SET choice=?, answered_at=CASE WHEN ? IS NOT NULL THEN unixepoch() END,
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
          `INSERT INTO ${kind}_feedback(user_id,offer) SELECT user_id,? FROM (${eligible})
        WHERE 1 ON CONFLICT(user_id) DO NOTHING`,
          data.offer,
          id,
        )
  const [, saved] = await db.batch<{ choice: string | null; revision: number }>([
    write,
    sql(
      db,
      `SELECT choice,revision FROM ${kind}_feedback WHERE user_id IN (${eligible}) AND offer=?`,
      id,
      data.offer,
    ),
  ])
  const row = saved.results[0]
  if (!row) fail(403, 'feedback_unavailable')
  if ('choice' in data && data.choice !== row.choice) fail(409, 'feedback_changed')
  return c.json(row)
}
export async function recordInterest(c: Ctx) {
  if (!prelaunch(c.env) || c.var.member.operator) fail(403, 'feedback_unavailable')
  const { event, account } = await body(
    c,
    z.strictObject({ event: z.enum(['search', 'view_public', 'view_directory']), account: label(128) }),
  )
  if (account !== c.var.member.id) fail(409, 'feedback_changed')
  await sql(
    c.env.DB,
    `INSERT INTO interest_events(user_id,event)
    SELECT user_id,?2 FROM trial_audience a,directory_window w
    WHERE a.user_id=?1 AND a.cohort='unverified' AND unixepoch()>=w.starts AND unixepoch()<w.ends
    AND (SELECT active FROM settings)=0
    AND (?2<>'view_public' OR unixepoch()<(SELECT ends FROM trial_window))
    ON CONFLICT(user_id,event) DO NOTHING`,
    account,
    event,
  ).run()
  return c.json({ ok: true })
}

export async function readDemand(c: Ctx) {
  return c.json((await c.env.DB.prepare('SELECT * FROM offer_demand ORDER BY price').all()).results)
}

export const surveyEligibility = `CASE
        WHEN EXISTS(SELECT 1 FROM calls INDEXED BY sponsored_attempts WHERE user_id=?1 AND sponsored=1)
        THEN EXISTS(SELECT 1 FROM directory_eligible WHERE user_id=?1)
        ELSE 0 END AS directory_eligible,
      EXISTS(SELECT 1 FROM trial_audience a, directory_window w WHERE user_id=?1 AND cohort='unverified' AND unixepoch()>=w.starts AND unixepoch()<w.ends) AS observing,
      EXISTS(SELECT 1 FROM trial_eligible WHERE user_id=?1) AS eligible`
export function surveyFlags(row: Record<string, unknown> | undefined, collecting: boolean) {
  return {
    trialFeedback: collecting && row?.eligible === 1,
    directoryFeedback: collecting && row?.directory_eligible === 1,
    observing: collecting && row?.observing === 1,
  }
}
