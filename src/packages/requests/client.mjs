import { callHeaders } from './wire.ts'
import assert from 'node:assert/strict'

export function createClient(url) {
  let cookie = ''
  async function request(path, method, data, expected, headers = {}) {
    const response = await fetch(url + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(25000),
      headers: {
        origin: url,
        'content-type': 'application/json',
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    })
    const items = response.headers.getSetCookie()
    if (items.length) {
      if (url.startsWith('https:'))
        assert.ok(
          items.some((c) => /httponly/i.test(c) && /secure/i.test(c)),
          'Session cookie is not protected',
        )
      cookie = items.map((s) => s.split(';')[0]).join('; ')
    }
    const context =
      `${method} ${path} returned ${response.status} ${response.headers.get('cf-ray') ?? ''}`.trim()
    const body = await response.json().catch(() => {
      throw Error(context + ' non_json')
    })
    if (expected) assert.equal(response.status, expected, context + ' ' + (body.error ?? ''))
    return { body, status: response.status, headers: response.headers }
  }
  return {
    request,
    logout: () => request('/api/auth/logout', 'POST', {}, 200),
    get: async (path, status = 200) => (await request(path, 'GET', undefined, status)).body,
    post: async (path, data, status = 200) => (await request(path, 'POST', data, status)).body,
    del: async (path, status = 200) => (await request(path, 'DELETE', undefined, status)).body,
    call: (slug, key, nonce, input = {}, status) =>
      request('/v1/' + slug, 'POST', input, status, {
        ...callHeaders(key, nonce),
      }),
  }
}
