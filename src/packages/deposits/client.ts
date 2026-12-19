import { str } from '../presentation/index'
import { api } from '../http/client'
import { minor, type MembershipPlan } from '../money/index'
import type { Deposit } from './model'
export function beginDeposit(settings: { currency: string; instructions: string } | null) {
  const nonce = crypto.randomUUID()
  return async (value: string) => {
    const result = await api<Pick<Deposit, 'id' | 'state'>>('/api/me/payments', {
      currency: settings?.currency ?? 'TST',
      amount: minor(value, settings?.currency ?? 'TST', 'payment'),
      nonce,
      instructions: settings?.instructions,
    })
    if (result.state === 'approved')
      return 'This request was already credited. Do not send another transfer.'
    if (result.state === 'rejected')
      return 'Your request was rejected. Do not send a transfer. See the reason below.'
    return settings
      ? 'Request submitted. Check the transfer instructions and request ID. If you already sent the payment, do not send it again. Request ID: ' +
          result.id
      : 'Your request for test credits is pending review.'
  }
}
export function beginMembership(
  settings: { currency: string; instructions: string },
  plan: MembershipPlan,
) {
  const nonce = crypto.randomUUID()
  return async () => {
    const result = await api<Pick<Deposit, 'id' | 'state'>>('/api/me/payments', {
      currency: 'USD',
      amount: plan.price,
      nonce,
      instructions: settings.instructions,
      plan: plan.id,
    })
    if (result.state === 'approved')
      return 'This membership was already activated. Do not send another transfer.'
    if (result.state === 'rejected')
      return 'Your membership request was rejected. Do not send a transfer. See the reason below.'
    return (
      'Membership request submitted for ' +
      plan.name +
      '. Send the transfer using the instructions below and include the request ID. Your points activate after review. Request ID: ' +
      result.id
    )
  }
}
export async function reviewDeposit(d: Deposit, approve: boolean, f: FormData) {
  await api(
    '/api/ops/payments/' + d.id,
    approve
      ? {
          state: 'approved',
          amount: minor(str(f, 'amount'), d.currency, 'payment'),
          currency: d.currency,
          reference: str(f, 'reference'),
        }
      : { state: 'rejected', note: str(f, 'note') },
  )
}
