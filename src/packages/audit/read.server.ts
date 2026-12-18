import { z } from 'zod'
import { body, sql, type Ctx } from '../http/server'
import { cursor, historyPage } from '../pagination/server'

const searchPage = z.strictObject({
  query: z.string().trim().max(200).default(''),
  after: cursor.optional(),
})
export async function readAudit(c: Ctx) {
  const { query, after } = await body(c, searchPage)
  const rows = await sql(
    c.env.DB,
    `SELECT a.seq,a.action,a.subject,a.created_at,u.email AS operator,
    CASE WHEN json_valid(a.details) THEN a.details END AS details
    FROM audit a JOIN user u ON u.id=a.user_id WHERE 1
    ${query ? `AND (a.subject=? OR a.action=? OR a.user_id=(SELECT id FROM user WHERE email=lower(?)))` : ''}
    ${after ? 'AND a.seq<?' : ''} ORDER BY a.seq DESC LIMIT 51`,
    ...(query ? [query, query, query] : []),
    ...(after ? [after.time] : []),
  ).all()
  return c.json(historyPage(rows.results, 'ledger'))
}
