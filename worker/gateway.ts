import { z } from 'zod'
import { validateDelivery } from './delivery'
import {
  body,
  requireEnabled,
  type Ctx,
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
  url: string
  parameter: string | null
  field: string
  credential: string | null
  header: string | null
  attribution: string
}
type Order = {
  id: string
  user_id: string
  key_id: string
  slug: string
  price: number
  currency: string
  fingerprint: string
  state: 'reserved' | 'succeeded' | 'released'
  result: string | null
  failure: string | null
}
const inputSchema = z.strictObject({
  value: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9._, -]{1,80}$/)
    .optional(),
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

async function upstream(env: Env, source: Source, value: string | undefined) {
  const url = destination(env, source.url)
  if (source.parameter && value) url.searchParams.set(source.parameter, value)
  const headers = new Headers({ Accept: 'application/json', 'User-Agent': 'DataSite/1' })
  const key = source.credential ? await open(env, 'source:' + source.id, source.credential) : null
  if (key) {
    if (source.header === 'Bearer') headers.set('Authorization', 'Bearer ' + key)
    else headers.set('X-API-Key', key)
  }
  const response = await fetch(url, {
    method: 'GET',
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  })
  if (
    response.status !== 200 ||
    !/^(application\/(?:[\w.-]+\+)?json)(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  ) {
    await response.body?.cancel()
    throw Error('status')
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
    (key && text.includes(key))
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
    return c.json({ error: order.failure, requestId: order.id, charged: 0 }, 502)
  if (!order.result)
    return c.json(
      { error: 'result_expired', requestId: order.id, charged: order.price, currency: order.currency },
      410,
    )
  const saved = await open(c.env, 'call:' + order.id, order.result)
  return c.body(saved, 200, { 'Content-Type': 'application/json; charset=utf-8' })
}

export async function consume(c: Ctx) {
  const key = c.req.header('authorization')?.match(/^Bearer (ds_(?:test|live)_[\w-]{43})$/)?.[1]
  if (!key) fail(401, 'invalid_api_key')
  const db = c.env.DB
  const credential = await sql(
    db,
    'SELECT id,user_id,currency FROM api_keys WHERE digest=? AND revoked_at IS NULL',
    digest(key),
  ).first<{ id: string; user_id: string; currency: string }>()
  if (!credential) fail(401, 'invalid_api_key')
  const { user_id: uid, currency: unit, id: kid } = credential
  const product = slug.parse(c.req.param('slug'))
  const idempotency = nonce.parse(c.req.header('idempotency-key'))
  const input = await body(c, inputSchema)
  const fingerprint = digest(JSON.stringify([kid, product, input.value ?? null]))
  const existing = async () =>
    sql(
      db,
      `SELECT id,user_id,key_id,currency,slug,price,state,fingerprint,failure,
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
  requireEnabled(c.env, unit)
  const source = await sql(
    db,
    `SELECT s.*,p.price FROM products p JOIN sources s ON s.id=p.source_id
    WHERE p.slug=? AND p.published=1 AND p.currency=? AND
    (p.currency='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))`,
    product,
    unit,
  ).first<Source & { price: number }>()
  if (!source) fail(404, 'product_unavailable')
  if (!!source.parameter !== !!input.value) fail(400, 'invalid_parameter')
  const id = uuid()
  // The insert, balance guard and ledger trigger run inside one SQLite write transaction.
  const reserved = await sql(
    db,
    `INSERT INTO calls(id,user_id,key_id,currency,slug,price,nonce,fingerprint)
    SELECT ?,k.user_id,k.id,p.currency,p.slug,p.price,?,? FROM products p
      JOIN api_keys k ON k.id=? AND k.currency=p.currency
      JOIN wallets w ON w.currency=p.currency AND w.user_id=k.user_id
    WHERE p.slug=? AND p.source_id=? AND p.price=? AND p.published=1 AND k.revoked_at IS NULL
      AND w.available>=p.price AND k.user_id=? AND (p.currency='TST' OR
        EXISTS(SELECT 1 FROM settings WHERE currency=p.currency AND active=1))
    ON CONFLICT(user_id,currency,nonce) DO NOTHING RETURNING id`,
    id,
    idempotency,
    fingerprint,
    kid,
    product,
    source.id,
    source.price,
    uid,
  ).first()
  if (!reserved) {
    const winner = await existing()
    if (winner) return replay(winner)
    const funds = await sql(
      db,
      'SELECT available FROM wallets WHERE user_id=? AND currency=?',
      uid,
      unit,
    ).first<number>('available')
    if ((funds ?? 0) < source.price) fail(402, 'insufficient_funds')
    fail(409, 'configuration_changed')
  }
  let sealed: string | null = null
  let failure: string | null = null
  try {
    const raw = await upstream(c.env, source, input.value)
    const receipt = {
      requestId: id,
      product,
      currency: unit,
      charged: source.price,
      source: source.attribution,
    }
    const response = JSON.stringify(receipt).slice(0, -1) + ',"data":' + raw + '}'
    sealed = await seal(c.env, 'call:' + id, response)
  } catch (e) {
    failure =
      e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')
        ? 'upstream_timeout'
        : 'upstream_failed'
  }
  // A failed acknowledgement is ambiguous. Only the stored transition may decide the outcome.
  await sql(
    db,
    `UPDATE calls SET state=?,finished_at=unixepoch(),result=?,failure=?
    WHERE id=? AND state='reserved' AND created_at>unixepoch()-120`,
    sealed ? 'succeeded' : 'released',
    sealed,
    failure,
    id,
  ).run()
  const settled = await existing()
  if (!settled) fail(503, 'retry_same_key')
  return reply(c, settled, false)
}

export async function recover(db: D1Database) {
  const [expired, pruned, sessions] = await db.batch([
    db.prepare(`UPDATE calls SET state='released',finished_at=unixepoch(),failure='expired_hold'
      WHERE state='reserved' AND id IN (SELECT id FROM calls WHERE state='reserved'
      AND created_at<=unixepoch()-120 ORDER BY created_at LIMIT 100) RETURNING id`),
    db.prepare(`UPDATE calls SET result=NULL WHERE id IN (SELECT id FROM calls WHERE result IS NOT NULL
      AND finished_at<=unixepoch()-86400 ORDER BY finished_at LIMIT 100) RETURNING id`),
    db.prepare(
      `DELETE FROM session WHERE id IN (SELECT id FROM session WHERE expires_at<unixepoch()*1000 LIMIT 200) RETURNING id`,
    ),
  ])
  return {
    released: expired.results.length,
    pruned: pruned.results.length,
    sessions: sessions.results.length,
  }
}
