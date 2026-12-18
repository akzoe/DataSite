import { parseCost, amount } from '../money/index'
import { str } from '../presentation/index'
import { api } from '../http/client'
import { type Cursor, type Page } from '../orders/models'
import type { Entry } from '../ledger/models'
export const groups = { day: 'Date', product: 'API', key: 'API key', ledger: 'Statement transactions' }
export const fields = {
  opening: 'Opening available balance',
  openingHeld: 'Opening amount on hold',
  credited: 'Credits',
  held: 'New holds',
  charged: 'Charges',
  released: 'Funds released',
  closing: 'Closing available balance',
  closingHeld: 'Closing amount on hold',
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
        ['Billing month (UTC)', 'Currency', ...fieldsList.map((k) => fields[k])],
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
    if (page.group !== filter.group)
      throw Error('The statement grouping changed. Refresh the statement.')
    return { ...page, csv: statementDownload(filter.month, filter.currency, page) }
  }
  return {
    first: () => read(),
    async ledger(after: Cursor) {
      const page = await read(after)
      if (page.group !== 'ledger') throw Error('Expected statement transactions.')
      return page
    },
    async usage(after: Cursor) {
      const page = await read(after)
      if (page.group === 'ledger') throw Error('Expected a usage summary.')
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
