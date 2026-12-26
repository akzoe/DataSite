import { cursor, historyPage } from '../pagination/server'
import { z } from 'zod'
import { body, type Ctx, sql } from '../http/server'

function reconciliationRows(db: D1Database, kind: 'issues' | 'holds', after?: z.infer<typeof cursor>) {
  if (kind === 'holds')
    return sql(
      db,
      `SELECT id,slug,currency,price,created_at FROM calls WHERE state='reserved'
    AND created_at<=(SELECT max(created_at) FROM calls WHERE state='reserved')
    ${after ? 'AND (created_at,id)>(?,?)' : ''} ORDER BY created_at,id LIMIT 51`,
      ...(after ? [after.time, after.id] : []),
    )
  // Wallet differences have no event ID. The complete tuple identifies a discrepancy.
  return sql(
    db,
    `SELECT *,json_array(user_id,currency,reason,event_id) AS id FROM discrepancies
    ${after ? 'WHERE json_array(user_id,currency,reason,event_id)>?' : ''} ORDER BY id LIMIT 51`,
    ...(after ? [after.id] : []),
  )
}
export async function readDiscrepancies(c: Ctx) {
  const { kind, after } = await body(
    c,
    z.strictObject({
      kind: z.enum(['issues', 'holds']),
      after: cursor.extend({ id: z.string().max(512) }),
    }),
  )
  const rows = await reconciliationRows(c.env.DB, kind, after).all()
  return c.json(historyPage(rows.results, 'calls'))
}
export async function reconciliation(c: Ctx) {
  const db = c.env.DB
  const [summary, exceptions, holds] = await db.batch<Record<string, unknown>>([
    db.prepare('SELECT * FROM totals ORDER BY currency'),
    reconciliationRows(db, 'issues'),
    reconciliationRows(db, 'holds'),
  ])
  const ok =
    !exceptions.results.length &&
    summary.results.every((row) => row.difference === 0 && row.held === row.pending)
  return c.json({
    ok,
    totals: summary.results,
    issues: exceptions.results.slice(0, 50),
    next: historyPage(exceptions.results, 'calls').next,
    holds: historyPage(holds.results, 'calls'),
    more: exceptions.results.length > 50,
  })
}
