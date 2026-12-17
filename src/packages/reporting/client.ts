import { api } from '../http/client'
import type { Cursor } from '../orders/models'
import { amount } from '../money/index'
import type { Entry } from '../ledger/models'
import type { Page } from '../orders/models'
export const groups = { day: '按日期', product: '按接口', key: '按密钥', ledger: '账单流水' }
export const fields = {
  opening: '期初可用',
  openingHeld: '期初冻结',
  credited: '入账',
  held: '新增冻结',
  charged: '实际扣款',
  released: '退回',
  closing: '期末可用',
  closingHeld: '期末冻结',
}
export type Usage = {
  requests: number
  succeeded: number
  pending: number
  failed: number
  attempts: number
  charged: number
}
export type Report = {
  balance: Record<keyof typeof fields, number> | null
  usage: Usage
} & (
  | ({ group: 'ledger' } & Page<Entry>)
  | ({ group: Exclude<keyof typeof groups, 'ledger'> } & Page<Usage & { id: string; label?: string }>)
)
export const fieldsList = Object.keys(fields) as (keyof typeof fields)[]

export function statementDownload(month: string, currency: string, data?: Report) {
  const money = (n: number) => amount(n ?? 0, currency)
  const csv = data?.balance
    ? [
        ['UTC 账期', '币种', ...Object.values(fields)],
        [month, currency, ...fieldsList.map((k) => money(data.balance![k]).split(' ')[0])],
      ]
        .map((row) => row.join(','))
        .join('\r\n')
    : ''

  return csv
    ? {
        href: 'data:text/csv;charset=utf-8,' + encodeURIComponent('\ufeff' + csv),
        download: 'DataSite-' + month + '-' + currency + '.csv',
      }
    : null
}

export function statementQuery(filter: { month: string; currency: string; group: keyof typeof groups }) {
  const path = '/api/me/statement'
  return {
    path,
    filter,
    next<T>(after: Cursor) {
      return api<Page<T>>(path, { ...filter, after })
    },
  }
}
