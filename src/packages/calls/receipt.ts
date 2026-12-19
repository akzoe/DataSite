import { currencies, scale, amount } from '../money/index'
import type { Failure } from '../http/client'
export type ResponseInfo = {
  nonce: string
  replayed: boolean
  retrying?: boolean
  result?: {
    requestId: string
    product: string
    charged: number
    points?: number
    currency: string
    data: unknown
  }
  failure?: Failure
  message?: string
  code?: string
  status?: number
}

export function interpretReceipt(info: ResponseInfo, isSponsored: boolean) {
  const { result, failure, replayed, retrying, code } = info
  const cost = result ? amount(result.charged, result.currency) : null
  const released = failure?.released
  const attempts = failure?.attempts ?? (isSponsored ? 1 : 0)
  let billing =
    'Charge status unknown. Look up the order by request ID before you retry. Use the same ID.'
  if (result && result.points)
    billing = replayed
      ? 'Original charge of 1 membership point. No additional charge.'
      : 'Used 1 membership point.'
  else if (result)
    billing = replayed
      ? 'Original charge of ' + cost + '. No additional charge.'
      : 'Charged ' + cost + (attempts ? ' · 1 trial call used' : '')
  else if (failure?.points)
    billing = replayed
      ? 'Membership point returned. This replay used no additional points.'
      : 'Membership point returned. No charge.'
  else if (released !== undefined && failure?.currency)
    billing =
      'Released ' +
      amount(released, failure.currency) +
      (replayed
        ? '. This replay used no additional trial calls.'
        : attempts
          ? '. This used 1 trial call.'
          : '.')
  else if (code === 'result_expired' && failure?.charged !== undefined && failure.currency)
    billing =
      'Original charge of ' + amount(failure.charged, failure.currency) + '. No additional charge.'
  else if (code === 'in_progress')
    billing =
      'The order is still processing. The charge is pending. Check the order with the original ID.'
  else if (failure?.attempts === 0)
    billing = retrying
      ? 'This attempt was rejected. No charge for this attempt. Check the original order before creating another request ID.'
      : 'Request rejected. No charge. No trial calls used.'
  else if (code === 'idempotency_conflict')
    billing =
      'No new order was created. Check the endpoint, API key, and parameters for the original request ID.'

  return billing
}

export function confirmedReceipt(
  value: unknown,
  slug: string,
): value is NonNullable<ResponseInfo['result']> {
  if (!value || typeof value !== 'object') return false
  const v = value as Record<string, unknown>
  return (
    v.product === slug &&
    typeof v.requestId === 'string' &&
    !!v.requestId.trim() &&
    typeof v.currency === 'string' &&
    (v.currency === 'TST' || currencies.some((c) => c === v.currency)) &&
    typeof v.charged === 'number' &&
    Number.isSafeInteger(v.charged) &&
    (v.charged > 0 || v.points === 1) &&
    (v.unitsPerCurrency === undefined || v.unitsPerCurrency === scale(v.currency)) &&
    v.data !== undefined
  )
}
