import { useState } from 'react'
import { api, amount, currencyName, type Entry, type Page } from '@/lib/api'
import { Ledger, Paged } from '@/pages/Orders'
import { Empty, Table, Field } from './shared'
import { useRecords } from './useRecords'

export const thisMonth = () => new Date().toISOString().slice(0, 7)
export function Month({ value, change }: { value: string; change: (value: string) => void }) {
  return (
    <Field
      title="账期（UTC）"
      type="month"
      value={value}
      min="2000-01"
      max={thisMonth()}
      onChange={(e) => {
        const v = e.currentTarget.value
        if (/^20\d\d-(0[1-9]|1[012])$/.test(v)) change(v)
      }}
    />
  )
}
const groups = { day: '按日期', product: '按接口', key: '按密钥', ledger: '账单流水' }
const fields = {
  opening: '期初可用',
  openingHeld: '期初冻结',
  credited: '入账',
  held: '新增冻结',
  charged: '实际扣款',
  released: '退回',
  closing: '期末可用',
  closingHeld: '期末冻结',
}
type Usage = {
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
const fieldsList = Object.keys(fields) as (keyof typeof fields)[]
export function Statement({ units }: { units: string[] }) {
  const [filter, set] = useState({
    month: thisMonth(),
    currency: units[0],
    group: 'day' as keyof typeof groups,
  })
  const endpoint = '/api/me/statement'
  const { data, status, reload } = useRecords<Report>(endpoint, filter)
  const { currency, group, month } = filter
  const money = (n: number) => amount(n ?? 0, currency)
  const usage = data?.usage
  const csv = data?.balance
    ? [
        ['UTC 账期', '币种', ...Object.values(fields)],
        [month, currency, ...fieldsList.map((k) => money(data.balance![k]).split(' ')[0])],
      ]
        .map((row) => row.join(','))
        .join('\r\n')
    : ''
  return (
    <div className="space-y-4 border-t py-4 text-sm tabular-nums">
      <div className="flex flex-wrap items-end gap-3 px-5">
        <Month value={month} change={(month) => set({ ...filter, month })} />
        <Field title="账单币种">
          <select
            className="input"
            value={currency}
            onChange={(e) => set({ ...filter, currency: e.target.value })}
          >
            {units.map((u) => (
              <option value={u} key={u}>
                {currencyName(u)}
              </option>
            ))}
          </select>
        </Field>
        <button className="btn btn-outline" onClick={reload}>
          更新账单
        </button>
        {csv && (
          <a
            className="btn btn-link"
            href={'data:text/csv;charset=utf-8,' + encodeURIComponent('\ufeff' + csv)}
            download={'DataSite-' + month + '-' + currency + '.csv'}
          >
            下载月结汇总 CSV
          </a>
        )}
      </div>
      {status}
      {data && (
        <>
          <div className="space-y-4 px-5">
            {data.balance ? (
              <dl className="grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 md:grid-cols-4">
                {fieldsList.map((k) => (
                  <div key={k}>
                    <dt className="text-xs text-slate-600">{fields[k]}</dt>
                    <dd className="mt-1 font-medium wrap-anywhere">{money(data.balance![k])}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="guide">该币种尚未入账。</p>
            )}
            <h3 className="font-medium">
              受理 {usage?.requests} 次 · 成功 {usage?.succeeded ?? 0} 次 · 占用试用{' '}
              {usage?.attempts ?? 0} 次
            </h3>
            <p className="guide">用量按受理日归属，扣款与退回按入账日归属。跨月订单可能在下期结算。</p>
            <div className="flex flex-wrap gap-1">
              {Object.entries(groups).map(([k, label]) => (
                <button
                  key={k}
                  aria-pressed={group === k}
                  className={group === k ? 'btn btn-sm btn-secondary' : 'btn btn-sm btn-ghost'}
                  onClick={() => set({ ...filter, group: k as keyof typeof groups })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {data.items.length ? (
            data.group === 'ledger' ? (
              <Paged first={data} load={(after) => api(endpoint, { ...filter, after })}>
                {(rows) => <Ledger entries={rows} utc />}
              </Paged>
            ) : (
              <Paged first={data} load={(after) => api(endpoint, { ...filter, after })}>
                {(rows) => (
                  <Table
                    head={[
                      groups[group].slice(1),
                      '受理',
                      '成功',
                      '失败',
                      '处理中',
                      '占用试用',
                      '已扣金额',
                    ]}
                  >
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.label ?? r.id}</td>
                        <td>{r.requests}</td>
                        <td>{r.succeeded}</td>
                        <td>{r.failed}</td>
                        <td>{r.pending}</td>
                        <td>{r.attempts}</td>
                        <td>{money(r.charged)}</td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Paged>
            )
          ) : (
            <Empty>{group === 'ledger' ? '本月没有流水' : '本月没有调用'}</Empty>
          )}
        </>
      )}
    </div>
  )
}
