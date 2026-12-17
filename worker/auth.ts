import { betterAuth } from 'better-auth/minimal'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { drizzle } from 'drizzle-orm/d1'
import { createHmac, timingSafeEqual } from 'node:crypto'
import { Buffer } from 'node:buffer'
import { createMiddleware } from 'hono/factory'
import { Hono } from 'hono'
import { z } from 'zod'
import { type Ctx, type Site, body, fail, label, sql, token } from './common'
import { permitted, type Role } from '../shared/roles'
import * as schema from './schema'

export function loginDigest(c: Ctx, key: string) {
  return createHmac('sha256', c.env.AUTH_SECRET)
    .update('access/v1:' + key)
    .digest()
}

function auth(c: Ctx) {
  const origin = new URL(c.req.url).origin
  const secret = c.env.AUTH_SECRET
  if (!secret || secret.length < 32) fail(503, 'auth_unavailable')
  const verifier = (key: string) => loginDigest(c, key)
  return betterAuth({
    appName: 'DataSite',
    baseURL: origin,
    secret,
    database: drizzleAdapter(drizzle(c.env.DB, { schema }), { provider: 'sqlite', schema }),
    logger: { disabled: true },
    session: { expiresIn: 86400, disableSessionRefresh: true },
    advanced: {
      useSecureCookies: origin.startsWith('https:'),
      cookiePrefix: 'datasite',
      defaultCookieAttributes: { sameSite: 'lax', httpOnly: true },
    },
    emailAndPassword: {
      enabled: true,
      password: {
        // Registration only accepts server-generated 256-bit login keys. Never expose the password endpoints.
        hash: async (key) => verifier(key).toString('hex'),
        verify: async ({ hash, password }) =>
          timingSafeEqual(Buffer.from(hash, 'hex'), verifier(password)),
      },
    },
  })
}

const email = z
  .email()
  .max(200)
  .transform((v) => v.toLowerCase())
const login = z.string().regex(/^ds_login_[\w-]{43}$/)

function cookies(c: Ctx, response: Response) {
  for (const cookie of response.headers.getSetCookie()) c.header('Set-Cookie', cookie, { append: true })
}
export const access = new Hono<Site>()
access.use('*', async (c, next) => {
  const ip = c.req.header('cf-connecting-ip') ?? 'local'
  if (!(await c.env.AUTH_LIMIT.limit({ key: 'auth:' + ip })).success) fail(429, 'rate_limited')
  return next()
})
access.post('/register', async (c) => {
  const {
    name,
    email: address,
    step,
  } = await body(
    c,
    z.strictObject({
      name: label(60),
      email,
      step: z
        .union([
          z.literal('prepare'),
          z.strictObject({ loginKey: login, proof: z.string().regex(/^[a-f0-9]{64}$/) }),
        ])
        .optional(),
    }),
  )
  const service = auth(c)
  // Bind a server-issued key to this registration before creating the account.
  const key = typeof step === 'object' ? step.loginKey : token('ds_login_')
  if (step) {
    const proof = createHmac('sha256', c.env.AUTH_SECRET)
      .update(JSON.stringify(['register/v1', address, name, key]))
      .digest()
    if (step === 'prepare') return c.json({ loginKey: key, proof: proof.toString('hex') })
    if (!timingSafeEqual(proof, Buffer.from(step.proof, 'hex'))) fail(400, 'invalid_input')
  }
  const response = await service.api.signUpEmail({
    body: { name, email: address, password: key },
    headers: c.req.raw.headers,
    asResponse: true,
  })
  if (!response.ok)
    fail(
      response.status >= 500 ? 503 : 409,
      response.status >= 500 ? 'auth_unavailable' : 'registration_failed',
    )
  cookies(c, response)
  return c.json(step ? { ok: true } : { loginKey: key }, 201)
})
access.post('/login', async (c) => {
  const input = await body(c, z.strictObject({ email, loginKey: login }))
  const response = await auth(c).api.signInEmail({
    body: { email: input.email, password: input.loginKey },
    headers: c.req.raw.headers,
    asResponse: true,
  })
  if (!response.ok)
    fail(
      response.status >= 500 ? 503 : 401,
      response.status >= 500 ? 'auth_unavailable' : 'invalid_login',
    )
  cookies(c, response)
  return c.json({ ok: true })
})
access.post('/logout', async (c) => {
  const response = await auth(c).api.signOut({ headers: c.req.raw.headers, asResponse: true })
  if (!response.ok) fail(503, 'logout_failed')
  cookies(c, response)
  return c.json({ ok: true })
})

export const signedIn = createMiddleware<Site>(async (c, next) => {
  const current = await auth(c).api.getSession({ headers: c.req.raw.headers })
  if (!current) fail(401, 'login_required')
  const { id, email, name } = current.user
  const role = await sql(c.env.DB, 'SELECT role FROM operators WHERE user_id=?', id).first<Role>('role')
  c.set('sessionId', current.session.id)
  c.set('member', { id, email, name, operator: !!role, role, emailVerified: current.user.emailVerified })
  return next()
})
export const operatorOnly = createMiddleware<Site>(async (c, next) => {
  const { role } = c.var.member
  if (!role) fail(403, 'operator_required')
  if (role !== 'admin') {
    const root = c.req.path.split('/')[3]
    const routes: Record<string, string> = {
      history: 'orders',
      orders: 'orders',
      reviews: '',
      payments: '',
      reconcile: 'reconcile',
      recover: 'reconcile',
      directory: 'products',
      sources: 'products',
      products: 'products',
      trials: 'products',
      metrics: 'metrics',
      inbox: 'inbox',
      customers: 'customers',
      costs: 'costs',
    }
    if (
      root &&
      (!Object.hasOwn(routes, root) || !permitted(role, routes[root] ? 'ops/' + routes[root] : 'ops'))
    )
      fail(403, 'operator_required')
  }
  return next()
})
