import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

export const origin = 'https://datasite.moneycome.workers.dev'
export const dbId = 'c79de75a-93fa-4190-8491-b2798d366f31'
export function query(sql, params = []) {
  const stdout = execFileSync('cf', ['d1', 'query', dbId, '--body', JSON.stringify({ sql, params })], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const response = JSON.parse(stdout)
  if (!response.every((r) => r.success)) throw Error('Remote D1 query failed')
  return response[0].results
}
export function client() {
  let cookie = ''
  async function send(path, method, data, headers = {}, status = 200) {
    const response = await fetch(origin + path, {
      method,
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        Origin: origin,
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(25000),
    })
    const cookies = response.headers.getSetCookie()
    if (cookies.length) {
      if (!cookies.some((c) => /httponly/i.test(c) && /secure/i.test(c)))
        throw Error('Session cookie is not protected')
      cookie = cookies.map((s) => s.split(';')[0]).join('; ')
    }
    const body = await response.json().catch(() => ({ error: 'non_json' }))
    if (status && status !== response.status)
      throw Error(
        path +
          ' returned ' +
          response.status +
          ' ' +
          String(body.error ?? 'unexpected') +
          ' ' +
          response.headers.get('cf-ray'),
      )
    return { body, status: response.status }
  }
  return {
    send,
    get: async (path, status) => (await send(path, 'GET', undefined, {}, status)).body,
    post: async (path, form, status) => (await send(path, 'POST', form, {}, status)).body,
    del: async (path) => (await send(path, 'DELETE')).body,
    call: (slug, key, id, data = {}) =>
      send('/v1/' + slug, 'POST', data, { Authorization: 'Bearer ' + key, 'Idempotency-Key': id }, null),
    logout: () => send('/api/auth/logout', 'POST', {}),
  }
}

export async function login(file, name, create = false) {
  const c = client()
  if (create && !existsSync(file)) {
    const email = name.toLowerCase() + '-' + randomUUID() + '@example.invalid'
    const { loginKey } = await c.post('/api/auth/register', { name, email }, 201)
    assert.ok(typeof loginKey === 'string' && loginKey.startsWith('ds_login_'))
    writeFileSync(file, JSON.stringify({ origin, email, loginKey }, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    })
  } else {
    if ((statSync(file).mode & 0o077) !== 0) throw Error('Check local access file permissions')
    const details = JSON.parse(readFileSync(file, 'utf8'))
    if (details.origin !== origin) throw Error('Unexpected operator origin')
    await c.post('/api/auth/login', { email: details.email, loginKey: details.loginKey })
  }
  const profile = await c.get('/api/me')
  if (profile.member.email !== JSON.parse(readFileSync(file, 'utf8')).email)
    throw Error('Account does not match')
  return Object.assign(c, { profile })
}
export const operator = () => login('.operator.local', 'Operator')
export async function bootstrap() {
  const c = await login('.operator.local', 'Operator', true)
  const { member } = c.profile
  if (!member.operator) {
    const results = query(
      `INSERT INTO operators(user_id)
      SELECT id FROM user WHERE id=? AND email=? AND NOT EXISTS(SELECT 1 FROM operators)
      RETURNING user_id`,
      [member.id, member.email],
    )
    if (results[0]?.user_id !== member.id)
      throw Error('Operator already initialized or account mismatch')
  }
  assert.ok((await c.get('/api/me')).member.operator)
  await c.get('/api/ops')
  await c.logout()
  console.log('Operator verified. Local access file .operator.local (0600).')
}
