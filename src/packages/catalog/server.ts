import { directoryOffer } from '../money/index'
import { z } from 'zod'
import { currency, fiat, money } from '../money/validation.server'
import { body, type Ctx, fail, label, slug, sql, uuid } from '../http/server'
import { brightCatalog, destination } from '../delivery/server'
import { audit } from '../audit/server'
import { credentials } from '../vault/server'
import { availability } from '../trials/server'

export async function listDirectory(c: Ctx) {
  const group = z.enum(['tools', 'scrapers']).parse(c.req.param('group'))
  const items = await brightCatalog(group)
  return c.json(items.map(({ id, name, parameter }) => ({ id, name, parameter })))
}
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

export async function createSource(c: Ctx) {
  const form = await sourceForm(c)
  const { url } = form
  const id = uuid()
  const encrypted = form.auth ? await credentials.save(c.env, id, form.auth.key) : null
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
}
export async function createOffer(c: Ctx) {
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
}
export async function publishOffer(c: Ctx) {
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
    audit(c, form.published ? 'published_rights_confirmed' : 'unpublished', name, {
      from: form.published ? '下架' : '上架',
      to: form.published ? '上架' : '下架',
      reason: form.reason,
    }),
  ])
  if (!changed.results.length) {
    const product = await sql(c.env.DB, 'SELECT published FROM products WHERE slug=?', name).first<{
      published: number
    }>()
    if (!product) fail(404, 'unknown_product')
    if (product.published !== Number(form.published)) fail(409, 'configuration_changed')
  }
  return c.json({ ok: true })
}
