import { z } from 'zod'
import { body, sql, type Ctx } from '../http/server'
export async function alertSettings(c: Ctx) {
  const { threshold } = await body(
    c,
    z.strictObject({ threshold: z.union([z.literal(0), z.literal(75), z.literal(90), z.literal(100)]) }),
  )
  await sql(
    c.env.DB,
    'INSERT INTO usage_alerts(user_id,threshold) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET threshold=excluded.threshold',
    c.var.member.id,
    threshold,
  ).run()
  return c.json({ threshold })
}
