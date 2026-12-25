import { periodPattern } from './period'
import { maxMicros } from '../money/index'
import { Hono } from 'hono'
import { z } from 'zod'
import { currency } from '../money/validation.server'
import { body, fail, label, sql, type Ctx, type Site } from '../http/server'
import { cursor, historyPage } from '../pagination/server'
import { listCustomers, setRestriction } from '../access/server'
import { readAudit } from '../audit/read.server'
import { readDemand } from '../demand/server'

const searchPage = z.strictObject({
  query: z.string().trim().max(200).default(''),
  after: cursor.optional(),
})
const month = z.string().regex(periodPattern)
function range(value: string) {
  const date = new Date(value + '-01T00:00:00Z')
  const start = date.getTime() / 1000
  const end = date.setUTCMonth(date.getUTCMonth() + 1) / 1000
  return [start, end] as const
}

export async function statement(c: Ctx) {
  const {
    month: period,
    currency: unit,
    group,
    after,
  } = await body(
    c,
    z.strictObject({
      month,
      currency,
      group: z.enum(['day', 'product', 'key', 'ledger']).default('day'),
      after: cursor.optional(),
    }),
  )
  const db = c.env.DB,
    owner = c.var.member.id
  const [start, end] = range(period)
  const args = [owner, unit, start, end]
  const field = { day: "date(created_at,'unixepoch')", product: 'slug', key: 'key_id', ledger: '' }[
    group
  ]
  const counts = `count(*) AS requests,count(*) FILTER(WHERE state='succeeded') AS succeeded,count(*) FILTER(WHERE state='released') AS failed,
    count(*) FILTER(WHERE state='reserved') AS pending,count(*) FILTER(WHERE sponsored=1) AS attempts,
    count(*) FILTER(WHERE points=1 AND state='succeeded') AS pointsUsed,
    coalesce(sum(price) FILTER(WHERE state='succeeded' AND points=0),0) AS charged`
  const details =
    group === 'ledger'
      ? sql(
          db,
          `SELECT seq,kind,event_id,currency,created_at,available_delta,held_delta FROM ledger
      WHERE user_id=? AND currency=? AND created_at>=? AND created_at<? ${after ? 'AND seq<?' : ''}
      ORDER BY seq DESC LIMIT 51`,
          ...args,
          ...(after ? [after.time] : []),
        )
      : sql(
          db,
          `SELECT ${field} AS id, ${counts} ${group === 'key' ? ",(SELECT label || ' · ' || prefix FROM api_keys WHERE id=calls.key_id) AS label" : ''}
      FROM calls WHERE user_id=? AND currency=? AND created_at>=? AND created_at<? ${after ? 'AND ' + field + '<?' : ''}
      GROUP BY ${field} ORDER BY id DESC LIMIT 51`,
          ...args,
          ...(after ? [after.id] : []),
        )
  const [rows, balance, totals] = await db.batch<Record<string, unknown>>([
    details,
    // Run backwards from the wallet. Later postings cancel out, including holds released next month.
    sql(
      db,
      `SELECT
      w.available-coalesce(sum(l.available_delta),0) AS opening,
      w.held-coalesce(sum(l.held_delta),0) AS openingHeld,
      w.available-coalesce(sum(l.available_delta) FILTER(WHERE l.created_at>=?4),0) AS closing,
      w.held-coalesce(sum(l.held_delta) FILTER(WHERE l.created_at>=?4),0) AS closingHeld,
      coalesce(sum(l.available_delta) FILTER(WHERE kind='credit' AND l.created_at<?4),0) AS credited,
      coalesce(sum(l.held_delta) FILTER(WHERE kind='hold' AND l.created_at<?4),0) AS held,
      coalesce(sum(-l.held_delta) FILTER(WHERE kind='capture' AND l.created_at<?4),0) AS charged,
      coalesce(sum(l.available_delta) FILTER(WHERE kind='release' AND l.created_at<?4),0) AS released
      FROM wallets w LEFT JOIN ledger l ON l.user_id=w.user_id AND l.currency=w.currency AND l.created_at>=?3
      WHERE w.user_id=?1 AND w.currency=?2 GROUP BY w.user_id,w.currency`,
      ...args,
    ),
    sql(
      db,
      `SELECT ${counts} FROM calls WHERE user_id=? AND currency=? AND created_at>=? AND created_at<?`,
      ...args,
    ),
  ])
  const page = historyPage(rows.results, group === 'ledger' ? 'ledger' : 'groups')
  return c.json({ group, ...page, balance: balance.results[0] ?? null, usage: totals.results[0] })
}

export const reports = new Hono<Site>()

reports.get('/demand', readDemand)
reports.post('/customers', listCustomers)
reports.post('/restrictions', setRestriction)
reports.post('/audit', readAudit)
reports.post('/costs', readCosts)
reports.post('/costs/record', recordCost)
export async function readCosts(c: Ctx) {
  const {
    month: period,
    query,
    after,
    missing,
  } = await body(c, searchPage.extend({ month, missing: z.boolean().default(false) }))
  const db = c.env.DB
  const from = `calls c LEFT JOIN current_costs r ON r.call_id=c.id
    WHERE c.state<>'reserved' AND c.created_at>=?1 AND c.created_at<?2
    ${missing ? 'AND r.seq IS NULL' : ''}`
  const args = [...range(period), ...(query ? [query] : [])]
  const fields = 'c.id,c.created_at,c.slug,c.state,r.revision,r.usd_micros,r.evidence,r.reason'
  // Stream product matches in index order. CROSS JOIN keeps the other branch driven by distinct IDs.
  const matches = (columns: string) => `(
    SELECT ${columns} FROM ${from} AND c.slug=?3
    UNION ALL
    SELECT ${columns} FROM (SELECT ?3 AS id UNION SELECT call_id FROM current_costs WHERE evidence=?3) hit
    CROSS JOIN ${from} AND c.id=hit.id AND c.slug<>?3)`
  const before = '(c.created_at,c.id)<(?,?)'
  const page = query
    ? `SELECT * FROM ${matches(fields)} c ${after ? 'WHERE ' + before : ''}`
    : `SELECT ${fields} FROM ${from} ${after ? 'AND ' + before : ''}`
  const [rows, summary] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `${page} ORDER BY c.created_at DESC,c.id DESC LIMIT 51`,
      ...args,
      ...(after ? [after.time, after.id] : []),
    ),
    sql(
      db,
      `SELECT count(*) AS total,count(r.seq) AS known,sum(r.usd_micros) AS micros
      FROM ${query ? matches('r.seq,r.usd_micros') + ' r' : from}`,
      ...args,
    ),
  ])
  return c.json({ ...historyPage(rows.results, 'calls'), ...summary.results[0] })
}
export async function recordCost(c: Ctx) {
  const { id, revision, micros, evidence, reason } = await body(
    c,
    z.strictObject({
      id: label(96),
      revision: z.int().nonnegative(),
      micros: z.int().min(0).max(maxMicros),
      evidence: label(96).regex(/^[a-zA-Z0-9._:/-]{3,96}$/),
      reason: label(160),
    }),
  )
  const db = c.env.DB
  const [saved, current] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `INSERT INTO cost_records(call_id,revision,usd_micros,evidence,reason,operator_id)
      SELECT c.id,?2+1,?3,?4,?5,?6 FROM calls c WHERE c.id=?1 AND c.state<>'reserved'
        AND coalesce((SELECT max(revision) FROM cost_records WHERE call_id=c.id),0)=?2
        AND NOT EXISTS(SELECT 1 FROM current_costs WHERE call_id<>?1 AND evidence=?4)
        AND NOT EXISTS(SELECT 1 FROM current_costs WHERE call_id=?1 AND usd_micros=?3 AND evidence=?4)
      RETURNING revision`,
      id,
      revision,
      micros,
      evidence,
      reason,
      c.var.member.id,
    ),
    sql(
      db,
      'SELECT revision,usd_micros,evidence,reason,operator_id FROM current_costs WHERE call_id=?',
      id,
    ),
  ])
  const r = current.results[0]
  if (
    !saved.results.length &&
    !(
      r?.revision === revision + 1 &&
      r.usd_micros === micros &&
      r.evidence === evidence &&
      r.reason === reason &&
      r.operator_id === c.var.member.id
    )
  )
    fail(409, 'cost_conflict')
  return c.json({ revision: r.revision })
}
