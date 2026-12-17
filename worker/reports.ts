import { Hono } from 'hono'
import { z } from 'zod'
import { body, currency, fail, label, sql, type Ctx, type Site } from './common'
import { cursor, historyPage } from './history'

const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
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
    coalesce(sum(price) FILTER(WHERE state='succeeded'),0) AS charged`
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
reports.get('/demand', async (c) =>
  c.json((await c.env.DB.prepare('SELECT * FROM offer_demand ORDER BY price').all()).results),
)
const searchPage = z.strictObject({
  query: z.string().trim().max(200).default(''),
  after: cursor.optional(),
})
reports.post('/customers', async (c) => {
  const { query, after } = await body(c, searchPage)
  const rows = await sql(
    c.env.DB,
    `SELECT u.id,u.name,u.email,u.email_verified,u.created_at,
    r.created_at AS restricted,
    (SELECT count(*) FROM api_keys k WHERE k.user_id=u.id AND revoked_at IS NULL) AS keys,
    (SELECT count(*) FROM calls x WHERE x.user_id=u.id) AS requests,
    (SELECT max(x.created_at) FROM calls x WHERE x.user_id=u.id) AS latest,
    (SELECT count(*) FROM calls x WHERE x.user_id=u.id AND sponsored=1) AS attempts
    FROM user u LEFT JOIN call_restrictions r ON r.user_id=u.id
    WHERE NOT EXISTS(SELECT 1 FROM operators o WHERE o.user_id=u.id)
      ${query ? 'AND (u.id=? OR u.email=lower(?))' : ''}
      ${after ? 'AND (u.created_at,u.id)<(?,?)' : ''}
    ORDER BY u.created_at DESC,u.id DESC LIMIT 51`,
    ...(query ? [query, query] : []),
    ...(after ? [after.time, after.id] : []),
  ).all()
  return c.json(historyPage(rows.results, 'calls'))
})
reports.post('/restrictions', async (c) => {
  const { id, paused, reason } = await body(
    c,
    z.strictObject({ id: label(128), paused: z.boolean(), reason: label(160) }),
  )
  const db = c.env.DB,
    operator = c.var.member.id
  const change = paused
    ? sql(
        db,
        `INSERT INTO call_restrictions(user_id,operator_id,reason)
        SELECT id,?,? FROM user WHERE id=? AND NOT EXISTS(SELECT 1 FROM operators WHERE user_id=user.id)
        ON CONFLICT DO NOTHING RETURNING user_id`,
        operator,
        reason,
        id,
      )
    : sql(db, 'DELETE FROM call_restrictions WHERE user_id=? RETURNING user_id', id)
  const [saved] = await db.batch([
    change,
    sql(
      db,
      `INSERT INTO audit(user_id,action,subject,details) SELECT ?,'access_changed',?,? WHERE changes()=1`,
      operator,
      id,
      JSON.stringify({ from: !paused, to: paused, reason }),
    ),
  ])
  if (!saved.results.length) fail(409, 'configuration_changed')
  return c.json({ ok: true })
})

reports.post('/audit', async (c) => {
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
})

reports.post('/costs', async (c) => {
  const {
    month: period,
    query,
    after,
    missing,
  } = await body(c, searchPage.extend({ month, missing: z.boolean().default(false) }))
  const db = c.env.DB
  const from = `FROM calls c LEFT JOIN current_costs r ON r.call_id=c.id
    WHERE c.state<>'reserved' AND c.created_at>=? AND c.created_at<? ${query ? 'AND (c.id=? OR c.slug=? OR r.evidence=?)' : ''}
    ${missing ? 'AND r.seq IS NULL' : ''}`
  const args = [...range(period), ...(query ? [query, query, query] : [])]
  const [rows, summary] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `SELECT c.id,c.created_at,c.slug,c.state,r.revision,r.usd_micros,r.evidence,r.reason
      ${from} ${after ? 'AND (c.created_at,c.id)<(?,?)' : ''} ORDER BY c.created_at DESC,c.id DESC LIMIT 51`,
      ...args,
      ...(after ? [after.time, after.id] : []),
    ),
    sql(
      db,
      `SELECT count(*) AS total,count(r.seq) AS known,sum(r.usd_micros) AS micros ${from}`,
      ...args,
    ),
  ])
  return c.json({ ...historyPage(rows.results, 'calls'), ...summary.results[0] })
})

reports.post('/costs/record', async (c) => {
  const { id, revision, micros, evidence, reason } = await body(
    c,
    z.strictObject({
      id: label(96),
      revision: z.int().nonnegative(),
      micros: z.int().min(0).max(10000000000),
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
})
