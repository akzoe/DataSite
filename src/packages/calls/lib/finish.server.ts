import { scale } from '../../money/index'
import { Problem, type Ctx, type Dispatch, fail, sql } from '../../http/server'
import { receipts } from '../../vault/server'
import { reservationSeconds } from './window'
import type { Reservation } from './reserve.server'
import type { Order } from './receipt.server'
export async function finishCall(c: Ctx, reservation: Reservation) {
  const { id, product, unit, source, deliver, existing, points } = reservation
  const db = c.env.DB
  let sealed: string | null = null
  let failure: string | null = null
  const trace: Dispatch = { sentAt: null, status: null }
  let delivered = false
  try {
    const raw = await deliver(trace)
    delivered = true
    const receipt = {
      requestId: id,
      product,
      currency: unit,
      charged: points ? 0 : source.price,
      points,
      unitsPerCurrency: scale(unit),
      source: source.attribution,
    }
    const response = JSON.stringify(receipt).slice(0, -1) + ',"data":' + raw + '}'
    sealed = await receipts.save(c.env, id, response)
  } catch (e) {
    // Only stable categories reach the receipt. Do not store provider bodies, queries or exception messages.
    if (delivered) failure = 'storage_failed'
    else if (e instanceof Error && ['TimeoutError', 'AbortError'].includes(e.name))
      failure = 'upstream_timeout'
    else if (e instanceof Problem && e.code === 'too_large') failure = 'response_too_large'
    else if (
      e instanceof Error &&
      ['source_denied', 'source_busy', 'source_rejected', 'source_unavailable', 'no_results'].includes(
        e.message,
      )
    )
      failure = e.message
    else if (e instanceof TypeError) failure = 'source_unavailable'
    else failure = 'invalid_payload'
  }
  // A failed acknowledgement is ambiguous. Only the stored transition may decide the outcome.
  const state = sealed ? 'succeeded' : 'released'
  const updated = await sql(
    db,
    `UPDATE calls SET state=?,finished_at=unixepoch(),result=?,failure=?,sent_at=?,upstream_status=?
    WHERE id=? AND state='reserved' AND created_at>unixepoch()-${reservationSeconds}
    RETURNING id,currency,price,state,fingerprint,failure,sponsored,points`,
    state,
    sealed,
    failure,
    trace.sentAt,
    trace.status,
    id,
  ).first<Omit<Order, 'result'>>()
  if (updated?.id === id && updated.state === state) return { ...updated, result: sealed }
  // A sweeper may have won the race, or the hold may have just expired.
  const settled = await existing()
  if (!settled) fail(503, 'retry_same_key')
  return settled
}
