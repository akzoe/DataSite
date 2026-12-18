import { publicLegal } from '../src/packages/operations/legal.server'
import { pruneTickets } from '../src/packages/support/server'
import { mailbox } from '../src/packages/identity/mailbox'
import { reports } from '../src/packages/reporting/server'
import { staff } from '../src/packages/staff/server'
import { account, restore } from '../src/packages/identity/account.server'
import { Hono } from 'hono'
import { ZodError } from 'zod'
import { type Site, Problem, fail } from '../src/packages/http/server'
import { access, operatorOnly, signedIn } from '../src/packages/identity/server'
import { customers } from '../src/packages/profile/server'
import { catalog, status } from '../src/packages/store/server'
import { ops } from '../src/packages/operations/server'
import { contact, inbox, handleContact } from '../src/packages/support/server'
import { consume, recover } from '../src/packages/calls/server'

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
      `SELECT id FROM settings WHERE id=1 AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='site_legal') AND
        EXISTS(SELECT 1 FROM trial_window WHERE id=1) AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='view' AND name='available_products')
        AND EXISTS(SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name='trial_get_only')
        AND (SELECT count(*) FROM sqlite_schema WHERE name IN
          ('billing_profiles','team_members','team_invitations','usage_alerts','email_requests','input_rejections','recovery_keys','trial_pauses','contact_messages','trial_feedback','trial_audience','trial_feeds','trial_products','trial_calls','trial_eligible',
           'cost_records','current_costs','call_restrictions','api_operations','order_versions','order_snapshot','catalog_switches',
           'switch_catalog','directory_eligible','interest_events','offer_demand','directory_feedback'))=27`,
    ).first())
  )
  return c.json({ ready }, ready ? 200 : 503)
})
app.get('/api/catalog', catalog)
app.get('/api/storefront', catalog)
app.get('/api/status', status)
app.get('/api/legal', publicLegal)
app.post('/api/contact', contact)
access.post('/restore', restore)
app.route('/api/auth', access)
app.use('/api/me/*', signedIn)
app.post('/api/me/contact', contact)
app.route('/api/me', customers)
app.route('/api/me', account)
app.use('/api/ops/*', signedIn, operatorOnly)
app.get('/api/ops/inbox', inbox)
app.post('/api/ops/inbox', inbox)
app.post('/api/ops/inbox/:id', handleContact)
app.route('/api/ops', ops)
app.route('/api/ops', staff)
app.route('/api/ops', reports)
app.on(['GET', 'POST'], '/v1/:slug', consume)
app.notFound((c) => c.json({ error: 'not_found' }, 404))
app.onError((e, c) => {
  const unaccepted = c.req.path.startsWith('/v1/') ? { charged: 0, attempts: 0 } : {}
  if (e instanceof Problem) {
    const rejected = e.status < 500 && e.status !== 429 && e.code !== 'idempotency_conflict'
    return c.json({ error: e.code, ...e.issue, ...(rejected ? unaccepted : {}) }, e.status)
  }
  if (e instanceof ZodError)
    return c.json({ error: 'invalid_input', field: e.issues[0]?.path.join('.'), ...unaccepted }, 400)
  console.error(JSON.stringify({ event: 'request_error', type: e.name, ray: c.req.header('cf-ray') }))
  return c.json({ error: c.req.path.startsWith('/v1/') ? 'retry_same_key' : 'service_unavailable' }, 503)
})

export default {
  fetch: app.fetch,
  async scheduled(_event, env) {
    const result = await recover(env.DB)
    await pruneTickets(env.DB)
    await env.DB.batch([
      env.DB.prepare(
        `DELETE FROM email_requests WHERE requested_at<=unixepoch()-${mailbox.retentionSeconds}`,
      ),
      env.DB.prepare('DELETE FROM team_invitations WHERE expires_at<=unixepoch()'),
      env.DB.prepare('DELETE FROM input_rejections WHERE day<unixepoch()/86400-29'),
    ])
    if (result.released) console.warn(JSON.stringify({ event: 'expired_holds', ...result }))
  },
} satisfies ExportedHandler<Env>
