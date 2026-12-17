import { openFixture } from './lib/fixture.mjs'
import { createClient } from '../requests/client.mjs'
import assert from 'node:assert/strict'
export async function createTestMarket(t, options) {
  const env = await openFixture(t, options)
  const { url, exec } = env
  const client = () => createClient(url)
  async function register(name, admin = false) {
    const c = client()
    const email = name + '@example.org'
    const { loginKey } = await c.post('/api/auth/register', { name, email }, 201)
    assert.ok(loginKey?.startsWith('ds_login_'))
    const { member } = await c.get('/api/me')
    if (admin) await exec('INSERT INTO operators(user_id) VALUES(?)', member.id)
    return Object.assign(c, { id: member.id, loginKey, email })
  }
  return { ...env, client, register }
}
export async function product(
  admin,
  { currency = 'TST', slug = 'places', price = 3, parameter = 'q', auth, method } = {},
) {
  const { id } = await admin.post(
    '/api/ops/sources',
    {
      name: 'Public observatory',
      method,
      currency,
      url: 'https://api.example.org/feed',
      parameter,
      field: 'data',
      attribution: 'Example source',
      auth,
    },
    201,
  )
  await admin.post(
    '/api/ops/products',
    { slug, sourceId: id, title: 'Places', description: 'Fresh observations', price },
    201,
  )
  await admin.post('/api/ops/products/' + slug, { published: true, rightsConfirmed: true })
  return id
}
