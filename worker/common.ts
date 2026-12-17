import { Buffer } from 'node:buffer'
import { createHash, randomBytes } from 'node:crypto'
import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import { z } from 'zod'

import type { Role } from '../shared/roles'
export type Dispatch = { sentAt: number | null; status: number | null }
export type Member = {
  role: Role | null
  emailVerified: boolean
  id: string
  name: string
  email: string
  operator: boolean
}
export type Site = { Bindings: Env; Variables: { member: Member; sessionId: string } }
export type Ctx = Context<Site>
export const uuid = () => crypto.randomUUID()
export const token = (prefix: string) => prefix + randomBytes(32).toString('base64url')
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
export const money = z.number().int().min(1).max(10000000)
export const fiat = z.enum(['HKD', 'USD', 'CNY', 'EUR', 'GBP', 'SGD'])
export const currency = z.union([z.literal('TST'), fiat])
export const slug = z.string().regex(/^[a-z][a-z0-9-]{1,47}$/)
export const nonce = z.string().regex(/^[a-zA-Z0-9._:-]{8,96}$/)
export const label = (n: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .regex(/^[^\u0000-\u001f\u007f]+$/)
export const sql = (db: D1Database, query: string, ...values: (string | number | null)[]) =>
  db.prepare(query).bind(...values)
export class Problem extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    public issue?: { field: string; reason: string },
  ) {
    super(code)
  }
}
export function fail(
  status: ContentfulStatusCode,
  code: string,
  issue?: { field: string; reason: string },
): never {
  throw new Problem(status, code, issue)
}

export function requireEnabled(env: Env, unit: string) {
  if (unit !== 'TST' && env.LIVE_CAPABLE !== 'yes') fail(409, 'live_locked')
}

export async function readBounded(stream: ReadableStream<Uint8Array> | null, limit: number) {
  if (!stream) return ''
  const reader = stream.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false })
  let length = 0,
    text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > limit) {
        await reader.cancel()
        fail(413, 'too_large')
      }
      text += decoder.decode(value, { stream: true })
    }
    return text + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

export async function body<T extends z.ZodType>(c: Ctx, schema: T): Promise<z.output<T>> {
  if (c.req.header('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    fail(415, 'json_required')
  let input: unknown
  try {
    input = JSON.parse(await readBounded(c.req.raw.body, 8192))
  } catch (e) {
    if (e instanceof Problem) throw e
    fail(400, 'invalid_json')
  }
  return schema.parse(input)
}

async function aesKey(env: Env) {
  return crypto.subtle.importKey('raw', Buffer.from(env.DATA_KEY, 'base64url'), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ])
}
export async function seal(env: Env, context: string, value: string) {
  const iv = randomBytes(12)
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: Buffer.from(context) },
    await aesKey(env),
    Buffer.from(value),
  )
  return iv.toString('base64url') + '.' + Buffer.from(encrypted).toString('base64url')
}
export async function open(env: Env, context: string, sealed: string) {
  const [nonce, ciphertext] = sealed.split('.')
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: Buffer.from(nonce, 'base64url'), additionalData: Buffer.from(context) },
    await aesKey(env),
    Buffer.from(ciphertext, 'base64url'),
  )
  return Buffer.from(raw).toString()
}
