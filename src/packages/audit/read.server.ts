import { z } from 'zod'
import { body, sql, type Ctx } from '../http/server'
import { cursor, historyPage } from '../pagination/server'

const searchPage = z.strictObject({
  query: z.string().trim().max(200).default(''),
  after: cursor.optional(),
})

function auditSearch(query: string, before?: number) {
  const args = before === undefined ? [] : [before]
  if (!query) return { where: args.length ? 'WHERE a.seq<?' : '', args }

  const matches = ['subject=?', 'action=?', 'user_id=(SELECT id FROM user WHERE email=lower(?))'].map(
    (filter) =>
      `SELECT seq FROM (SELECT seq FROM audit WHERE ${filter} ${args.length ? 'AND seq<?' : ''} ORDER BY seq DESC LIMIT 51)`,
  )
  return {
    where: `WHERE a.seq IN (${matches.join(' UNION ALL ')})`,
    args: matches.flatMap(() => [query, ...args]),
  }
}

export async function readAudit(c: Ctx) {
  const { query, after } = await body(c, searchPage)
  const { where, args } = auditSearch(query, after?.time)
  const rows = await sql(
    c.env.DB,
    `SELECT a.seq,a.action,a.subject,a.created_at,u.email AS operator,
    CASE WHEN json_valid(a.details) THEN a.details END AS details
    FROM audit a JOIN user u ON u.id=a.user_id
    ${where} ORDER BY a.seq DESC LIMIT 51`,
    ...args,
  ).all()
  return c.json(historyPage(rows.results, 'ledger'))
}
