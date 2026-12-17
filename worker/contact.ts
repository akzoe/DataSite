import { z } from 'zod'
import { topics } from '../shared/contact'
import { body, fail, open, seal, sql, uuid, type Ctx } from './common'

export async function contact(c: Ctx) {
  const ip = c.req.header('cf-connecting-ip') ?? 'local'
  if (!(await c.env.AUTH_LIMIT.limit({ key: 'contact:' + ip })).success) fail(429, 'rate_limited')
  const data = await body(
    c,
    z.strictObject({
      topic: z.enum(topics),
      email: z.email().max(200),
      message: z.string().trim().min(1).max(1500),
    }),
  )
  const id = uuid()
  const payload = await seal(c.env, 'contact:' + id, JSON.stringify(data))
  await sql(c.env.DB, 'INSERT INTO contact_messages(id,payload) VALUES(?,?)', id, payload).run()
  return c.json({ id }, 201)
}

export async function inbox(c: Ctx) {
  const rows = await c.env.DB.prepare(
    'SELECT id,created_at,payload FROM contact_messages WHERE handled_at IS NULL ORDER BY created_at,rowid LIMIT 30',
  ).all<{ id: string; created_at: number; payload: string }>()
  return c.json(
    await Promise.all(
      rows.results.map(async ({ id, created_at, payload }) => ({
        id,
        created_at,
        ...JSON.parse(await open(c.env, 'contact:' + id, payload)),
      })),
    ),
  )
}

export async function handleContact(c: Ctx) {
  const id = z.uuid().parse(c.req.param('id'))
  await sql(
    c.env.DB,
    'UPDATE contact_messages SET handled_at=unixepoch() WHERE id=? AND handled_at IS NULL',
    id,
  ).run()
  return c.json({ ok: true })
}
