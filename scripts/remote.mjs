import { origin, dbId } from '../src/packages/verification/target.mjs'
import { createClient } from '../src/packages/requests/client.mjs'
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'

export function query(sql, params = []) {
  const stdout = execFileSync('cf', ['d1', 'query', dbId, '--body', JSON.stringify({ sql, params })], {
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const response = JSON.parse(stdout)
  if (!response.every((r) => r.success)) throw Error('Remote D1 query failed')
  return response[0].results
}

export const client = () => createClient(origin)

export function localFile(path) {
  assert.equal(statSync(path).mode & 0o077, 0, 'Check local file permissions')
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function identity(role) {
  const user = localFile('.' + role + '.local')
  if (user.origin !== origin) throw Error('Unexpected service origin')
  if (role === 'validation') assert.ok(/^validation-[a-f0-9-]+@example\.invalid$/.test(user.email))
  return user
}

export async function login(role) {
  const { email, loginKey } = identity(role)
  const c = client()
  await c.post('/api/auth/login', { email, loginKey })
  try {
    const profile = await c.get('/api/me')
    if (profile.member.email !== email || profile.member.operator !== (role === 'operator'))
      throw Error('Unexpected account or role')
    return { ...c, profile }
  } catch (error) {
    await c.logout()
    throw error
  }
}

export async function withOperator(action, connect = login) {
  const operator = await connect('operator')
  try {
    return await action(operator)
  } finally {
    await operator.logout()
  }
}
