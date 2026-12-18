import { currencies, scale, amount } from '../money/index'
import type { Failure } from '../http/client'
export type ResponseInfo = {
  nonce: string
  replayed: boolean
  result?: { requestId: string; product: string; charged: number; currency: string; data: unknown }
  failure?: Failure
  message?: string
  code?: string
  status?: number
}

export function interpretReceipt(info: ResponseInfo, isSponsored: boolean) {
  const { result, failure, replayed, code } = info
  const cost = result ? amount(result.charged, result.currency) : null
  const released = failure?.released
  const attempts = failure?.attempts ?? (isSponsored ? 1 : 0)
  let billing = '尚未确认扣费状态。请先按请求编号查单，重试时沿用原编号。'
  if (result)
    billing = replayed
      ? '原订单已扣 ' + cost + '，本次未重复扣费。'
      : '已扣 ' + cost + (attempts ? ' · 占用 1 次试用' : '')
  else if (released !== undefined && failure?.currency)
    billing =
      '已退回 ' +
      amount(released, failure.currency) +
      (replayed ? '，本次重取未另占次数。' : attempts ? '，本次占用 1 次试用。' : '。')
  else if (code === 'result_expired' && failure?.charged !== undefined && failure.currency)
    billing = '原订单已扣 ' + amount(failure.charged, failure.currency) + '，本次未重复扣费。'
  else if (code === 'in_progress') billing = '订单处理中，费用尚未结算。请用原编号查询。'
  else if (failure?.attempts === 0) billing = '本次请求未受理，未扣费，未占用次数。'
  else if (code === 'idempotency_conflict')
    billing = '本次未创建新订单，请核对原编号对应的接口、密钥与参数。'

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
    v.charged > 0 &&
    (v.unitsPerCurrency === undefined || v.unitsPerCurrency === scale(v.currency)) &&
    v.data !== undefined
  )
}
