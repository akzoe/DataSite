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
type StatementPage =
  | ({ group: 'ledger' } & Page<Entry>)
  | ({ group: Exclude<keyof typeof groups, 'ledger'> } & Page<Usage & { id: string; label?: string }>)
type Report = StatementPage & {
  balance: Record<keyof typeof fields, number> | null
  usage: Usage
}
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
  const path = '/api/me/statement'
  function checked<T extends StatementPage>(page: T) {
    if (page.group !== filter.group)
      throw Error('The statement grouping changed. Refresh the statement.')
    return page
  }
  async function read(after: Cursor) {
    return checked(
      await api<StatementPage>(path, { ...filter, after }, 'POST', { Prefer: 'statement=items' }),
    )
  }
  return {
    async first() {
      const page = checked(await api<Report>(path, filter))
      return { ...page, csv: statementDownload(filter.month, filter.currency, page) }
    },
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
