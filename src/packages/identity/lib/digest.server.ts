import { createHmac } from 'node:crypto'
import type { Ctx } from '../../http/server'
export function loginDigest(c: Ctx, key: string) {
  return createHmac('sha256', c.env.AUTH_SECRET)
    .update('access/v1:' + key)
    .digest()
}
