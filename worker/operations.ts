import { cursor, historyPage, history, orderDetail, reviews, reviewPage, reviewQueue } from './history'
import { directoryOffer, cardPending } from '../shared/billing'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  body,
  requireEnabled,
  type Ctx,
  type Site,
  currency,
  fail,
  fiat,
  label,
  money,
  seal,
  slug,
  sql,
  uuid,
} from './common'
import { brightCatalog } from './brightdata'
import { destination, recover } from './gateway'

export const ops = new Hono<Site>()
function audit(c: Ctx, action: string, id: string, details: string | null = null) {
  return sql(
    c.env.DB,
    `INSERT INTO audit(user_id,action,subject,details) SELECT ?,?,?,? WHERE changes()>0`,
    c.var.member.id,
    action,
    id,
    details,
  )
}

ops.post('/history', history(true))
ops.get('/orders/:id', orderDetail(true))
ops.post('/reviews', reviews)
ops.get('/', async (c) => {
  const db = c.env.DB
  const { role } = c.var.member
  const admin = role === 'admin',
    finance = admin || role === 'finance',
    catalog = admin || role === 'catalog'
  const none = db.prepare('SELECT 1 WHERE 0')
  const [settings, sources, products, pending, reviewed, queue, history, holds, sponsored] =
    await db.batch<Record<string, unknown>>([
      admin
        ? db.prepare('SELECT * FROM settings')
        : catalog
          ? db.prepare('SELECT currency FROM settings')
          : none,
      catalog
        ? db.prepare(`SELECT id,name,CASE WHEN brightdata IS NULL OR brightdata='web' THEN url ELSE '' END AS url,
      method,brightdata AS directoryId,parameter,field,header,attribution,currency,created_at
      FROM sources WHERE sponsored_id IS NULL ORDER BY created_at DESC,rowid DESC`)
        : none,
      catalog
        ? db.prepare(`SELECT p.*,s.name AS source,s.attribution,s.parameter,s.field FROM products p JOIN sources s ON s.id=p.source_id WHERE s.sponsored_id IS NULL
      ORDER BY p.created_at DESC,p.rowid DESC`)
        : none,
      finance ? reviewQueue(db, true) : none,
      finance ? reviewQueue(db, false) : none,
      finance
        ? db.prepare(
            `SELECT count(*) n,coalesce(sum(created_at<=unixepoch()-86400),0) overdue FROM payments WHERE state='pending' AND nonce<>'TRIAL'`,
          )
        : none,
      admin
        ? db.prepare(`SELECT a.seq,a.action,a.subject,a.created_at,u.email AS operator,
        CASE WHEN a.action IN ('trial_paused','trial_resumed','role_changed') THEN json_extract(a.details,'$.reason') END AS reason,
        CASE WHEN a.action IN ('trial_paused','trial_resumed','role_changed') THEN a.details END AS change
      FROM audit a JOIN user u ON a.user_id=u.id ORDER BY seq DESC LIMIT 50`)
        : none,
      finance
        ? db.prepare(
            `SELECT id,slug,currency,price,created_at,user_id FROM calls WHERE state='reserved' ORDER BY created_at LIMIT 50`,
          )
        : none,
      catalog
        ? db.prepare(`SELECT count(*) AS published,(SELECT count(*) FROM calls WHERE sponsored=1) AS used
      FROM available_products WHERE trial_id IS NOT NULL`)
        : none,
    ])
  return c.json({
    sponsored: sponsored.results[0] ?? { published: 0, used: 0 },
    settings: { currency: null, instructions: null, active: 0, ...settings.results[0] },
    canActivate: c.env.LIVE_CAPABLE === 'yes',
    hosts: catalog ? c.env.UPSTREAM_HOSTS.split(',') : [],
    sources: sources.results,
    products: products.results,
    payments: [...pending.results, ...reviewed.results].slice(0, 100),
    pending: queue.results[0]?.n ?? 0,
    overdue: queue.results[0]?.overdue ?? 0,
    reviews: {
      pending: reviewPage(pending.results, true),
      reviewed: reviewPage(reviewed.results, false),
    },
    audit: history.results,
    holds: holds.results,
  })
})
ops.post('/settings', async (c) => {
  const form = await body(
    c,
    z.strictObject({
      currency: fiat,
      instructions: z.string().trim().min(4).max(800),
      active: z.boolean(),
    }),
  )
  if (form.active && c.env.LIVE_CAPABLE !== 'yes') fail(409, 'live_locked')
  if (form.active && form.instructions === cardPending) fail(409, 'card_pending')
  const [saved] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env.DB,
      `UPDATE settings SET currency=?,instructions=?,active=? WHERE id=1 AND (currency IS NULL OR currency=?)
      AND (instructions IS ? OR NOT EXISTS (
        SELECT 1 FROM payments WHERE state='pending' AND currency=settings.currency
      )) RETURNING id`,
      form.currency,
      form.instructions,
      Number(form.active),
      form.currency,
      form.instructions,
    ),
    audit(c, form.active ? 'funding_enabled' : 'funding_disabled', form.currency),
  ])
  if (!saved.results.length) {
    const unit = await c.env.DB.prepare('SELECT currency FROM settings WHERE id=1').first<string>(
      'currency',
    )
    fail(409, unit === form.currency ? 'pending_transfers' : 'fixed_currency')
  }
  return c.json({ ok: true })
})

ops.get('/directory/:group', async (c) => {
  const group = z.enum(['tools', 'scrapers']).parse(c.req.param('group'))
  const items = await brightCatalog(group)
  return c.json(items.map(({ id, name, parameter }) => ({ id, name, parameter })))
})

const sourceSchema = z.strictObject({
  method: z.enum(['GET', 'POST']).default('GET'),
  name: label(70),
  url: z.url().max(700),
  parameter: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/)
    .optional(),
  field: z.string().regex(/^[\w-]{1,50}$/),
  currency,
  attribution: label(160),
  auth: z
    .strictObject({ header: z.enum(['Bearer', 'X-API-Key']), key: z.string().regex(/^[!-~]{8,512}$/) })
    .optional(),
})
const brightSchema = z.strictObject({
  group: z.enum(['tools', 'scrapers']),
  directoryId: z.string().min(1).max(400),
  currency: fiat,
  target: z.url().max(700).optional(),
})

async function sourceForm(c: Ctx) {
  const form = await body(c, z.union([sourceSchema, brightSchema]))
  if ('directoryId' in form) {
    const item = (await brightCatalog(form.group)).find((i) => i.id === form.directoryId)
    if (!item || (item.id === 'web') !== !!form.target) fail(400, 'invalid_parameter')
    const url = form.target ? destination(c.env, form.target) : new URL(item.url)
    return {
      name: item.name,
      method: 'POST',
      url,
      parameter: item.parameter,
      field: 'result',
      auth: undefined,
      attribution: 'DataSite · ' + item.name,
      currency: form.currency,
      brightdata: item.id,
    }
  }
  const url = destination(c.env, form.url)
  if (
    form.parameter &&
    (url.searchParams.has(form.parameter) ||
      /token|secret|key|auth|password|signature/i.test(form.parameter))
  )
    fail(400, 'invalid_parameter')
  if (form.currency === 'TST' && form.auth) fail(400, 'test_source_public_only')
  return { ...form, url, brightdata: null }
}

ops.post('/sources', async (c) => {
  const form = await sourceForm(c)
  const { url } = form
  const id = uuid()
  const encrypted = form.auth ? await seal(c.env, 'source:' + id, form.auth.key) : null
  const [saved] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env.DB,
      `INSERT INTO sources(id,name,url,hostname,parameter,field,credential,header,attribution,currency,method,brightdata)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ?='TST' OR EXISTS(SELECT 1 FROM settings WHERE currency=?) RETURNING id`,
      id,
      form.name,
      url.href,
      url.hostname,
      form.parameter ?? null,
      form.field,
      encrypted,
      form.auth?.header ?? null,
      form.attribution,
      form.currency,
      form.method,
      form.brightdata,
      form.currency,
      form.currency,
    ),
    audit(c, 'source_created', id, url.hostname),
  ])
  if (!saved.results.length) fail(409, 'currency_not_configured')
  return c.json({ id }, 201)
})
ops.post('/products', async (c) => {
  const form = await body(
    c,
    z.strictObject({
      slug,
      sourceId: z.uuid(),
      title: label(70),
      description: label(260),
      price: money,
    }),
  )
  const [saved] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env.DB,
      `INSERT INTO products(slug,source_id,title,description,price,currency)
      SELECT ?,s.id,?,?,?,s.currency FROM sources s LEFT JOIN trial_feeds f ON f.slug=?
      WHERE s.id=? AND s.sponsored_id IS NULL AND (s.brightdata IS NULL OR s.currency<>? OR ?=?) AND (f.slug IS NULL OR (s.currency='TST' AND s.method='GET' AND s.url=f.url AND s.field=f.field AND s.parameter IS NULL))
      ON CONFLICT(slug) DO NOTHING RETURNING slug`,
      form.slug,
      form.title,
      form.description,
      form.price,
      form.slug,
      form.sourceId,
      directoryOffer.currency,
      form.price,
      directoryOffer.price,
    ),
    audit(c, 'product_created', form.slug, String(form.price)),
  ])
  if (!saved.results.length) fail(409, 'slug_taken_or_source_unknown')
  return c.json({ slug: form.slug }, 201)
})
ops.get('/trials', async (c) => {
  const [items, pauses, release] = await c.env.DB.batch([
    c.env.DB
      .prepare(`SELECT p.slug,trial_id AS directoryId,p.title,target,p.published,enabled,item_paused,site_paused,all_paused,
      o.contract, EXISTS(SELECT 1 FROM calls c JOIN order_versions v ON v.call_id=c.id
      WHERE c.slug=p.slug AND c.state='succeeded' AND v.contract=o.contract) AS delivered
      FROM market_products p JOIN api_operations o ON o.slug=p.slug WHERE trial_id IS NOT NULL ORDER BY placement`),
    c.env.DB.prepare(`SELECT scope,target,reason,created_at FROM trial_pauses ORDER BY created_at DESC`),
    c.env.DB.prepare('SELECT seq,version,created_at,expected FROM active_catalog'),
  ])
  return c.json({ items: items.results, pauses: pauses.results, release: release.results[0] ?? null })
})

async function availability(
  c: Ctx,
  scope: 'product' | 'site' | 'all',
  target: string,
  paused: boolean,
  reason: string,
) {
  const db = c.env.DB
  const change = paused
    ? sql(
        db,
        `INSERT INTO trial_pauses(scope,target,user_id,reason)
      SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM product_targets
        WHERE trial_id IS NOT NULL AND (CASE ? WHEN 'product' THEN slug WHEN 'site' THEN target ELSE '*' END)=?)
      ON CONFLICT DO NOTHING RETURNING target`,
        scope,
        target,
        c.var.member.id,
        reason,
        scope,
        target,
      )
    : sql(db, 'DELETE FROM trial_pauses WHERE scope=? AND target=? RETURNING target', scope, target)
  const [changed] = await db.batch([
    change,
    audit(
      c,
      paused ? 'trial_paused' : 'trial_resumed',
      target,
      JSON.stringify({ scope, reason, from: !paused, to: paused }),
    ),
  ])
  if (!changed.results.length) fail(409, 'configuration_changed')
  return c.json({ ok: true })
}

ops.post('/trials', async (c) => {
  const form = await body(
    c,
    z.strictObject({
      scope: z.enum(['site', 'all']),
      target: label(255),
      paused: z.boolean(),
      reason: label(160),
      rightsConfirmed: z.boolean().optional(),
    }),
  )
  if ((form.scope === 'all') !== (form.target === '*')) fail(400, 'invalid_parameter')
  if (!form.paused && !form.rightsConfirmed) fail(400, 'rights_required')
  return availability(c, form.scope, form.target, form.paused, form.reason)
})

ops.post('/products/:slug', async (c) => {
  const name = slug.parse(c.req.param('slug'))
  const form = await body(
    c,
    z.strictObject({
      published: z.boolean(),
      rightsConfirmed: z.boolean().optional(),
      reason: label(160).optional(),
    }),
  )
  if (form.published && !form.rightsConfirmed) fail(400, 'rights_required')
  if (
    await sql(
      c.env.DB,
      'SELECT 1 FROM product_targets WHERE slug=? AND trial_id IS NOT NULL',
      name,
    ).first()
  ) {
    if (form.published && !form.reason) fail(400, 'invalid_input')
    return availability(c, 'product', name, !form.published, form.reason ?? '运营下架')
  }
  const [changed] = await c.env.DB.batch<Record<string, unknown>>([
    sql(
      c.env.DB,
      `UPDATE products SET published=? WHERE slug=? AND published<>? AND source_id IN (SELECT id FROM sources WHERE sponsored_id IS NULL) RETURNING slug`,
      Number(form.published),
      name,
      Number(form.published),
    ),
    audit(
      c,
      form.published ? 'published_rights_confirmed' : 'unpublished',
      name,
      JSON.stringify({
        from: form.published ? '下架' : '上架',
        to: form.published ? '上架' : '下架',
        reason: form.reason,
      }),
    ),
  ])
  if (!changed.results.length) {
    const product = await sql(c.env.DB, 'SELECT published FROM products WHERE slug=?', name).first<{
      published: number
    }>()
    if (!product) fail(404, 'unknown_product')
    if (product.published !== Number(form.published)) fail(409, 'configuration_changed')
  }
  return c.json({ ok: true })
})

const decision = z.discriminatedUnion('state', [
  z.strictObject({
    state: z.literal('approved'),
    amount: money,
    currency,
    reference: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9][A-Z0-9_-]{5,63}$/),
  }),
  z.strictObject({ state: z.literal('rejected'), note: label(160) }),
])
ops.post('/payments/:id', async (c) => {
  const id = z.uuid().parse(c.req.param('id'))
  const form = await body(c, decision)
  const approve = form.state === 'approved'
  const db = c.env.DB
  const payment = await sql(
    db,
    'SELECT user_id,amount,currency,state,reference,note FROM payments WHERE id=?',
    id,
  ).first()
  if (!payment) fail(404, 'payment_missing')
  if (approve) requireEnabled(c.env, form.currency)
  if (approve && (payment.amount !== form.amount || payment.currency !== form.currency))
    fail(409, 'payment_mismatch')
  if (payment.currency !== 'TST' && payment.user_id === c.var.member.id) fail(403, 'self_review')
  const reference = approve ? form.reference : null
  const note = approve ? null : form.note
  if (payment.state === form.state && payment.reference === reference && payment.note === note)
    return c.json({ ok: true, replayed: true })
  if (payment.state !== 'pending') fail(409, 'already_reviewed')
  const [changed, , current] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `UPDATE payments SET state=?,reviewer=?,reference=?,note=?,reviewed_at=unixepoch()
      WHERE id=? AND state='pending' AND NOT EXISTS(
        SELECT 1 FROM payments other WHERE other.currency=payments.currency AND other.reference=?)
      RETURNING id`,
      form.state,
      c.var.member.id,
      reference,
      note,
      id,
      reference,
    ),
    audit(
      c,
      'payment_' + form.state,
      id,
      JSON.stringify({ from: 'pending', to: form.state, reason: note }),
    ),
    sql(db, 'SELECT state,reference,note FROM payments WHERE id=?', id),
  ])
  if (!changed.results.length) {
    const saved = current.results[0]
    if (saved.state === form.state && saved.reference === reference && saved.note === note)
      return c.json({ ok: true, replayed: true })
    fail(409, saved.state === 'pending' ? 'duplicate_receipt' : 'already_reviewed')
  }
  return c.json({ ok: true, replayed: false })
})

function reconciliationRows(db: D1Database, kind: 'issues' | 'holds', after?: z.infer<typeof cursor>) {
  if (kind === 'holds')
    return sql(
      db,
      `SELECT id,slug,currency,price,created_at FROM calls WHERE state='reserved'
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
ops.post('/reconcile', async (c) => {
  const { kind, after } = await body(
    c,
    z.strictObject({
      kind: z.enum(['issues', 'holds']),
      after: cursor.extend({ id: z.string().max(512) }),
    }),
  )
  const rows = await reconciliationRows(c.env.DB, kind, after).all()
  return c.json(historyPage(rows.results, 'calls'))
})
ops.get('/reconcile', async (c) => {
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
})
ops.post('/recover', async (c) => c.json(await recover(c.env.DB, c.var.member.id)))
