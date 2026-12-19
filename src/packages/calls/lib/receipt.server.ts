import { scale } from '../../money/index'
import { type Ctx } from '../../http/server'
import { receipts } from '../../vault/server'
export type Order = {
  id: string
  price: number
  currency: string
  fingerprint: string
  state: 'reserved' | 'succeeded' | 'released'
  result: string | null
  failure: string | null
  sponsored: number
  points: number
}
export async function reply(c: Ctx, order: Order, replay: boolean) {
  c.header('X-Request-ID', order.id)
  c.header('Idempotency-Replayed', replay ? 'true' : 'false')
  if (order.state === 'reserved') {
    c.header('Retry-After', '2')
    return c.json({ error: 'in_progress', requestId: order.id }, 409)
  }
  if (order.state === 'released')
    return c.json(
      {
        error:
          order.failure === 'expired_hold' || order.failure === 'upstream_timeout'
            ? order.failure
            : 'upstream_failed',
        reason: order.failure,
        requestId: order.id,
        charged: 0,
        released: order.points ? 0 : order.price,
        points: order.points,
        currency: order.currency,
        unitsPerCurrency: scale(order.currency),
        attempts: order.sponsored,
      },
      502,
    )
  if (!order.result)
    return c.json(
      {
        error: 'result_expired',
        requestId: order.id,
        charged: order.points ? 0 : order.price,
        points: order.points,
        currency: order.currency,
        unitsPerCurrency: scale(order.currency),
      },
      410,
    )
  const saved = await receipts.read(c.env, order.id, order.result)
  return c.body(saved, 200, { 'Content-Type': 'application/json; charset=utf-8' })
}
