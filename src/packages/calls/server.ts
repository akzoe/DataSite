import { type Ctx, sql } from '../http/server'
import { reserveCall } from './lib/reserve.server'
import { finishCall } from './lib/finish.server'
import { reply } from './lib/receipt.server'
import { reservationSeconds, retentionSeconds } from './retention'
export async function consume(c: Ctx) {
  const outcome = await reserveCall(c)
  if (outcome.kind === 'replay') return reply(c, outcome.record, true)
  return reply(c, await finishCall(c, outcome), false)
}
export async function recover(db: D1Database, operatorId?: string) {
  // Manual recovery logs the exact bounded batch before applying it. Use a single
  // database timestamp so crossing a second cannot change eligibility mid-batch.
  const now = operatorId ? await db.prepare('SELECT unixepoch() AS t').first<number>('t') : null
  const cutoff = 'coalesce(?1,unixepoch())'
  const holds = `SELECT id FROM calls WHERE state='reserved' AND created_at<=${cutoff}-${reservationSeconds}
    ORDER BY created_at LIMIT 100`
  const results = `SELECT id FROM calls WHERE result IS NOT NULL AND finished_at<=${cutoff}-${retentionSeconds}
    ORDER BY finished_at LIMIT 100`
  const expiredSessions = `SELECT id FROM session WHERE expires_at<${cutoff}*1000 LIMIT 200`
  const statements = [
    sql(
      db,
      `UPDATE calls SET state='released',finished_at=unixepoch(),failure='expired_hold'
      WHERE state='reserved' AND id IN (${holds}) RETURNING id`,
      now,
    ),
    sql(db, `UPDATE calls SET result=NULL WHERE id IN (${results}) RETURNING id`, now),
    sql(db, `DELETE FROM session WHERE id IN (${expiredSessions}) RETURNING id`, now),
  ]
  if (operatorId) {
    statements.unshift(
      sql(
        db,
        `INSERT INTO audit(user_id,action,subject,details)
      VALUES(?2,'recovery','calls',json_object(
        'released',(SELECT count(*) FROM (${holds})),
        'pruned',(SELECT count(*) FROM (${results})),
        'sessions',(SELECT count(*) FROM (${expiredSessions}))))`,
        now,
        operatorId,
      ),
    )
  }
  const [expired, pruned, sessions] = (await db.batch(statements)).slice(-3)
  return {
    released: expired.results.length,
    pruned: pruned.results.length,
    sessions: sessions.results.length,
  }
}
