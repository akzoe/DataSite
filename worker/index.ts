import { Hono } from 'hono'
import { ZodError } from 'zod'
import { type Site, Problem, fail } from './common'
import { access, operatorOnly, signedIn } from './auth'
import { catalog, customers } from './customer'
import { ops } from './operations'
import { contact, inbox, handleContact } from './contact'
import { consume, recover } from './gateway'

const app = new Hono<Site>()
app.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store')
  c.header('X-Content-Type-Options', 'nosniff')
  c.header('Referrer-Policy', 'no-referrer')
  c.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
  const { origin, search } = new URL(c.req.url)
  if (search && !(c.req.method === 'GET' && c.req.path.startsWith('/v1/')))
    fail(400, 'query_not_supported')
  if (c.req.method !== 'GET' && c.req.path.startsWith('/api/') && c.req.header('origin') !== origin)
    fail(403, 'origin_required')
  if (c.req.path.startsWith('/v1/') || c.req.path.startsWith('/api/')) {
    const ip = c.req.header('cf-connecting-ip') ?? 'local'
    if (!(await c.env.API_LIMIT.limit({ key: 'traffic:' + ip })).success) fail(429, 'rate_limited')
  }
  return next()
})
app.get('/api/health', async (c) => {
  const ready = !!(
    c.env.AUTH_SECRET &&
    c.env.DATA_KEY &&
    (await c.env.DB.prepare(
      `SELECT id FROM settings WHERE id=1 AND
        EXISTS(SELECT 1 FROM trial_window WHERE id=1)
        AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='trial_get_only')
        AND (SELECT count(*) FROM sqlite_schema WHERE name IN
          ('contact_messages','trial_feedback','trial_audience','trial_feeds','trial_products','trial_calls','trial_eligible'))=7`,
    ).first())
  )
  return c.json({ ready }, ready ? 200 : 503)
})
app.get('/api/catalog', catalog)
app.post('/api/contact', contact)
app.route('/api/auth', access)
app.use('/api/me/*', signedIn)
app.route('/api/me', customers)
app.use('/api/ops/*', signedIn, operatorOnly)
app.get('/api/ops/inbox', inbox)
app.post('/api/ops/inbox/:id', handleContact)
app.route('/api/ops', ops)
app.on(['GET', 'POST'], '/v1/:slug', consume)
app.notFound((c) => c.json({ error: 'not_found' }, 404))
app.onError((e, c) => {
  if (e instanceof Problem) return c.json({ error: e.code }, e.status)
  if (e instanceof ZodError)
    return c.json({ error: 'invalid_input', field: e.issues[0]?.path.join('.') }, 400)
  console.error(JSON.stringify({ event: 'request_error', type: e.name, ray: c.req.header('cf-ray') }))
  return c.json({ error: c.req.path.startsWith('/v1/') ? 'retry_same_key' : 'service_unavailable' }, 503)
})

export default {
  fetch: app.fetch,
  async scheduled(_event, env) {
    const result = await recover(env.DB)
    await env.DB.prepare(
      'DELETE FROM contact_messages WHERE id IN (SELECT id FROM contact_messages WHERE created_at<=unixepoch()-90*86400 LIMIT 100)',
    ).run()
    if (result.released) console.warn(JSON.stringify({ event: 'expired_holds', ...result }))
  },
} satisfies ExportedHandler<Env>
