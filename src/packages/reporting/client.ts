import { parseCost, amount } from '../money/index'
import { str } from '../presentation/index'
import { api } from '../http/client'
import { type Cursor, type Page } from '../orders/models'
import type { Entry } from '../ledger/models'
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
type Report = {
  balance: Record<keyof typeof fields, number> | null
  usage: Usage
} & (
  | ({ group: 'ledger' } & Page<Entry>)
  | ({ group: Exclude<keyof typeof groups, 'ledger'> } & Page<Usage & { id: string; label?: string }>)
)
export const fieldsList = Object.keys(fields) as (keyof typeof fields)[]

function statementDownload(month: string, currency: string, data?: Report) {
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

export const thisMonth = () => new Date().toISOString().slice(0, 7)
export function statementQuery(filter: { month: string; currency: string; group: keyof typeof groups }) {
  async function read(after?: Cursor) {
    const page = await api<Report>('/api/me/statement', { ...filter, after })
    if (page.group !== filter.group) throw Error('账单分组不匹配，请重新加载。')
    return { ...page, csv: statementDownload(filter.month, filter.currency, page) }
  }
  return {
    first: () => read(),
    async ledger(after: Cursor) {
      const page = await read(after)
      if (page.group !== 'ledger') throw Error('账单分组不匹配。')
      return page
    },
    async usage(after: Cursor) {
      const page = await read(after)
      if (page.group === 'ledger') throw Error('账单分组不匹配。')
      return page
    },
  }
}
export function submitCost(selected: { id: string; revision?: number | null }, f: FormData) {
  return api('/api/ops/costs/record', {
    id: selected.id,
    revision: selected.revision ?? 0,
    micros: parseCost(str(f, 'amount')),
    evidence: str(f, 'evidence'),
    reason: str(f, 'reason'),
  })
}
