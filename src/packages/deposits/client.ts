import { str } from '../presentation/index'
import { api } from '../http/client'
import { minor } from '../money/index'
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
    if (result.state === 'approved') return '这笔申请已入账，请勿重复转账。'
    if (result.state === 'rejected') return '这笔申请已驳回，请勿转账。请在下方核对原因。'
    return settings
      ? '申请已提交。请核对当前转账说明和申请编号，已转账请勿重复操作。编号 ' + result.id
      : '测试点申请已提交，等待审核。'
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
