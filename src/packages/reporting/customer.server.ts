import { z } from 'zod'
import { body, type Ctx, fail, sql, slug } from '../http/server'
import { dateLabel, day, pageSize, type Counts, type Metric } from './customer'

const date = z
  .string()
  .regex(/^20\d\d-\d\d-\d\d$/)
  .refine((value) => {
    const time = Date.parse(value)
    return Number.isFinite(time) && dateLabel(time / 1000) === value
  })
const query = z.strictObject({
  from: date,
  to: date,
  slug: slug.optional(),
  group: z.enum(['day', 'api', 'key']),
  page: z.number().int().min(1).max(100000).default(1),
})
const counts = `count(*) AS accepted,
 count(*) FILTER (WHERE state='succeeded') AS succeeded,
 count(*) FILTER (WHERE state='released') AS failed,
 count(*) FILTER (WHERE state='reserved') AS pending,
 coalesce(sum(finished_at-created_at),0) AS seconds`

export async function customerMetrics(c: Ctx) {
  const { from, to, group, page, slug: api } = await body(c, query)
  const start = Date.parse(from) / 1000
  const end = Date.parse(to) / 1000 + day
  if (end <= start || end - start > 90 * day || (group === 'day' && page !== 1))
    fail(400, 'invalid_input')
  const args = [c.var.member.id, start, end, ...(api ? [api] : [])] as const
  const source =
    'FROM calls WHERE user_id=? AND created_at>=? AND created_at<?' + (api ? ' AND slug=?' : '')
  const field = { day: "date(created_at,'unixepoch')", api: 'slug', key: 'key_id' }[group]
  const label =
    group === 'key'
      ? ", (SELECT label || ' · ' || prefix FROM api_keys WHERE id=calls.key_id AND user_id=calls.user_id) AS label"
      : ''
  const db = c.env.DB
  const [summary, grouped] = await db.batch<Metric>([
    sql(db, `SELECT ${counts} ${source}`, ...args),
    sql(
      db,
      `SELECT ${field} AS id, ${counts}${label} ${source}
    GROUP BY ${field} ORDER BY accepted DESC, id LIMIT ? OFFSET ?`,
      ...args,
      group === 'day' ? 90 : pageSize + 1,
      (page - 1) * pageSize,
    ),
  ])
  const totals: Counts = summary.results[0]
  if (group !== 'day')
    return c.json({
      totals,
      items: grouped.results.slice(0, pageSize),
      more: grouped.results.length > pageSize,
    })
  const byDate = new Map(grouped.results.map((row) => [row.id, row]))
  const items: Metric[] = []
  for (let t = start; t < end; t += day) {
    const id = dateLabel(t)
    items.push(byDate.get(id) ?? { id, accepted: 0, succeeded: 0, failed: 0, pending: 0, seconds: 0 })
  }
  return c.json({ totals, items, more: false })
}
