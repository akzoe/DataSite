import { parameterIssue } from '../shared/parameters'
import { sponsorship } from '../shared/sponsorship'
import { scale } from '../shared/billing'
import { z } from 'zod'
import { prepareBright } from './brightdata'
import { validateDelivery } from './delivery'
import {
  body,
  Problem,
  requireEnabled,
  type Ctx,
  type Dispatch,
  digest,
  fail,
  nonce,
  open,
  readBounded,
  seal,
  slug,
  sql,
  uuid,
} from './common'

type Source = {
  id: string
  method: 'GET' | 'POST'
  brightdata: string | null
  sponsored_id: string | null
  url: string
  parameter: string | null
  field: string
  credential: string | null
  header: string | null
  attribution: string
}
type Order = {
  id: string
  price: number
  currency: string
  fingerprint: string
  state: 'reserved' | 'succeeded' | 'released'
  result: string | null
  failure: string | null
  sponsored: number
}
const inputSchema = z.strictObject({
  value: z.string().trim().optional(),
})
export function destination(env: Env, raw: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    fail(400, 'invalid_upstream')
  }
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !env.UPSTREAM_HOSTS.split(',').includes(url.hostname) ||
    [...url.searchParams.keys()].some((k) => /token|secret|key|auth|password|signatur/i.test(k))
  )
    fail(400, 'invalid_upstream')
  return url
}

async function upstream(env: Env, source: Source, value: string | undefined, trace: Dispatch) {
  const url = destination(env, source.url)
  if (source.method === 'GET' && source.parameter && value) url.searchParams.set(source.parameter, value)
  const headers = new Headers({ Accept: 'application/json', 'User-Agent': 'DataSite/1' })
  const key = source.credential ? await open(env, 'source:' + source.id, source.credential) : null
  if (key) {
    if (source.header === 'Bearer') headers.set('Authorization', 'Bearer ' + key)
    else headers.set('X-API-Key', key)
  }
  const post = source.method === 'POST'
  if (post) headers.set('Content-Type', 'application/json')
  trace.sentAt = Math.floor(Date.now() / 1000)
  const response = await fetch(url, {
    method: source.method,
    body: post ? JSON.stringify(source.parameter ? { [source.parameter]: value } : {}) : undefined,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  })
  trace.status = response.status
  if (
    response.status !== 200 ||
    !/^(application\/(?:[\w.-]+\+)?json)(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  ) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) throw Error('source_denied')
    if (response.status === 429) throw Error('source_busy')
    throw Error(response.status === 200 ? 'invalid_payload' : 'source_unavailable')
  }
  const text = await readBounded(response.body, 65536)
  const json = JSON.parse(text)
  if (
    json === null ||
    typeof json !== 'object' ||
    !Object.hasOwn(json, source.field) ||
    json[source.field] === null ||
    json.error ||
    json.errors ||
    json.success === false ||
    (key && (text.includes(key) || JSON.stringify(json).includes(key)))
  )
    throw Error('invalid_payload')
  validateDelivery(url.href, json)
  return text
}

async function reply(c: Ctx, order: Order, replay: boolean) {
  c.header('X-Request-ID', order.id)
  c.header('Idempotency-Replayed', replay ? 'true' : 'false')
  if (order.state === 'reserved') {
    c.header('Retry-After', '2')
    return c.json({ error: 'in_progress', requestId: order.id }, 409)
  }
  if (order.state === 'released')
    return c.json(
      {
        error:
          order.failure === 'expired_hold' || order.failure === 'upstream_timeout'
            ? order.failure
            : 'upstream_failed',
        reason: order.failure,
        requestId: order.id,
        charged: 0,
        released: order.price,
        currency: order.currency,
        unitsPerCurrency: scale(order.currency),
        attempts: order.sponsored,
      },
      502,
    )
  if (!order.result)
    return c.json(
      {
        error: 'result_expired',
        requestId: order.id,
        charged: order.price,
        currency: order.currency,
        unitsPerCurrency: scale(order.currency),
      },
      410,
    )
  const saved = await open(c.env, 'call:' + order.id, order.result)
  return c.body(saved, 200, { 'Content-Type': 'application/json; charset=utf-8' })
}

function queryInput(c: Ctx) {
  const params = new URL(c.req.url).searchParams
  if (params.size > 1 || (params.size && !params.has('value'))) fail(400, 'invalid_parameter')
  return inputSchema.parse({ value: params.get('value') ?? undefined })
}

export async function consume(c: Ctx) {
  // Hono also routes HEAD to GET. Only explicit calls may create an order.
  if (c.req.method !== 'GET' && c.req.method !== 'POST') fail(405, 'method_not_allowed')
  const key = c.req.header('authorization')?.match(/^Bearer (ds_(?:test|live)_[\w-]{43})$/)?.[1]
  if (!key) fail(401, 'invalid_api_key')
  const db = c.env.DB
  const credential = await sql(
    db,
    'SELECT id,user_id,currency,EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=k.user_id) AS restricted FROM api_keys k WHERE digest=? AND revoked_at IS NULL',
    digest(key),
  ).first<{ id: string; user_id: string; currency: string; restricted: number }>()
  if (!credential) fail(401, 'invalid_api_key')
  const { user_id: uid, currency: unit, id: kid } = credential
  const product = slug.parse(c.req.param('slug'))
  const header = nonce.safeParse(c.req.header('idempotency-key'))
  if (!header.success) fail(400, 'invalid_input', { field: 'Idempotency-Key', reason: 'invalid_nonce' })
  const idempotency = header.data
  const input = c.req.method === 'GET' ? queryInput(c) : await body(c, inputSchema)
  const fingerprint = digest(JSON.stringify([kid, product, input.value ?? null]))
  const existing = async () =>
    sql(
      db,
      `SELECT id,currency,price,state,fingerprint,failure,sponsored,
    CASE WHEN finished_at>unixepoch()-86400 THEN result END AS result FROM calls
    WHERE user_id=? AND currency=? AND nonce=?`,
      uid,
      unit,
      idempotency,
    ).first<Order>()
  const replay = (record: Order) => {
    if (record.fingerprint !== fingerprint) fail(409, 'idempotency_conflict')
    return reply(c, record, true)
  }
  const previous = await existing()
  if (previous) return replay(previous)
  if (credential.restricted) fail(403, 'account_paused')
  requireEnabled(c.env, unit)
  const source = await sql(
    db,
    `SELECT s.*,p.price FROM available_products p JOIN sources s ON s.id=p.source_id
    WHERE p.slug=? AND p.published=1 AND p.currency=? AND
    (p.currency='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))`,
    product,
    unit,
  ).first<Source & { price: number }>()
  if (!source) fail(404, 'product_unavailable')
  const sponsored = source.sponsored_id !== null
  const directoryId = source.sponsored_id ?? source.brightdata
  const issue = parameterIssue(directoryId, source.parameter, input.value)
  if (issue) {
    await sql(
      db,
      `INSERT INTO input_rejections(day,slug,rejected) VALUES(unixepoch()/86400,?,1)
      ON CONFLICT(day,slug) DO UPDATE SET rejected=rejected+1`,
      product,
    )
      .run()
      .catch(() => console.warn('input_counter_failed'))
    fail(400, 'invalid_parameter', issue)
  }
  if (source.brightdata && unit === 'TST') fail(403, 'test_source_public_only')
  if (source.brightdata === 'web') destination(c.env, source.url)
  if (sponsored && (unit !== 'TST' || source.price !== sponsorship.points || source.id !== product))
    fail(409, 'configuration_changed')
  const deliver = directoryId
    ? prepareBright(c.env, directoryId, input.value, source.url)
    : (trace: Dispatch) => upstream(c.env, source, input.value, trace)
  const id = uuid()
  // The insert, balance guard and ledger trigger run inside one SQLite write transaction.
  const reserved = await sql(
    db,
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint,sponsored)
    SELECT ?,k.user_id,k.id,p.currency,p.slug,p.price,?,?,? FROM available_products p
      JOIN api_keys k ON k.id=? AND k.currency=p.currency
      JOIN wallets w ON w.currency=p.currency AND w.user_id=k.user_id
    WHERE p.slug=? AND p.source_id=? AND p.price=? AND p.published=1 AND k.revoked_at IS NULL
      AND NOT EXISTS(SELECT 1 FROM call_restrictions WHERE user_id=k.user_id)
      AND w.available>=p.price AND k.user_id=? AND (p.currency='TST' OR
        EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))
      AND (?=0 OR (
        (SELECT count(*) FROM calls WHERE sponsored=1) < ? AND
        (SELECT count(*) FROM calls WHERE sponsored=1 AND user_id=k.user_id) < ?
      ))
    ON CONFLICT(user_id,currency,nonce) DO NOTHING RETURNING id`,
    id,
    idempotency,
    fingerprint,
    Number(sponsored),
    kid,
    product,
    source.id,
    source.price,
    uid,
    Number(sponsored),
    sponsorship.total,
    sponsorship.perAccount,
  ).first()
  if (!reserved) {
    const winner = await existing()
    if (winner) return replay(winner)
    if (await sql(db, 'SELECT 1 FROM call_restrictions WHERE user_id=?', uid).first())
      fail(403, 'account_paused')
    const funds = await sql(
      db,
      'SELECT available FROM wallets WHERE user_id=? AND currency=?',
      uid,
      unit,
    ).first<number>('available')
    if ((funds ?? 0) < source.price) fail(402, 'insufficient_funds')
    if (sponsored) {
      const quota = await sql(
        db,
        'SELECT count(*) AS used, count(*) FILTER (WHERE user_id=?) AS mine FROM calls WHERE sponsored=1',
        uid,
      ).first<{ used: number; mine: number }>()
      if (quota && quota.used >= sponsorship.total) fail(403, 'sponsorship_exhausted')
      if (quota && quota.mine >= sponsorship.perAccount) fail(403, 'trial_limit')
    }
    fail(409, 'configuration_changed')
  }
  let sealed: string | null = null
  let failure: string | null = null
  const trace: Dispatch = { sentAt: null, status: null }
  let delivered = false
  try {
    const raw = await deliver(trace)
    delivered = true
    const receipt = {
      requestId: id,
      product,
      currency: unit,
      charged: source.price,
      unitsPerCurrency: scale(unit),
      source: source.attribution,
    }
    const response = JSON.stringify(receipt).slice(0, -1) + ',"data":' + raw + '}'
    sealed = await seal(c.env, 'call:' + id, response)
  } catch (e) {
    // Only stable categories reach the receipt. Do not store provider bodies, queries or exception messages.
    if (delivered) failure = 'storage_failed'
    else if (e instanceof Error && ['TimeoutError', 'AbortError'].includes(e.name))
      failure = 'upstream_timeout'
    else if (e instanceof Problem && e.code === 'too_large') failure = 'response_too_large'
    else if (
      e instanceof Error &&
      ['source_denied', 'source_busy', 'source_rejected', 'source_unavailable', 'no_results'].includes(
        e.message,
      )
    )
      failure = e.message
    else if (e instanceof TypeError) failure = 'source_unavailable'
    else failure = 'invalid_payload'
  }
  // A failed acknowledgement is ambiguous. Only the stored transition may decide the outcome.
  const updated = await sql(
    db,
    `UPDATE calls SET state=?,finished_at=unixepoch(),result=?,failure=?,sent_at=?,upstream_status=?
    WHERE id=? AND state='reserved' AND created_at>unixepoch()-120
    RETURNING id,currency,price,state,fingerprint,failure,sponsored,result`,
    sealed ? 'succeeded' : 'released',
    sealed,
    failure,
    trace.sentAt,
    trace.status,
    id,
  ).first<Order>()
  // A sweeper may have won the race, or the hold may have just expired.
  const settled = updated ?? (await existing())
  if (!settled) fail(503, 'retry_same_key')
  return reply(c, settled, false)
}

export async function recover(db: D1Database, operatorId?: string) {
  // Manual recovery logs the exact bounded batch before applying it. Use a single
  // database timestamp so crossing a second cannot change eligibility mid-batch.
  const now = operatorId ? await db.prepare('SELECT unixepoch() AS t').first<number>('t') : null
  const cutoff = 'coalesce(?1,unixepoch())'
  const holds = `SELECT id FROM calls WHERE state='reserved' AND created_at<=${cutoff}-120
    ORDER BY created_at LIMIT 100`
  const results = `SELECT id FROM calls WHERE result IS NOT NULL AND finished_at<=${cutoff}-86400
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
