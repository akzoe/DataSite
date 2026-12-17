import {
  fields,
  fieldsList,
  groups,
  type Report,
  statementQuery,
  statementDownload,
} from '@/packages/reporting/client'
import { useState } from 'react'
import { amount, currencyName } from '@/packages/money/index'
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
export function Statement({ units }: { units: string[] }) {
  const [filter, set] = useState({
    month: thisMonth(),
    currency: units[0],
    group: 'day' as keyof typeof groups,
  })
  const query = statementQuery(filter)
  const { data, status, reload } = useRecords<Report>(query.path, query.filter)
  const { currency, group, month } = filter
  const money = (n: number) => amount(n ?? 0, currency)
  const usage = data?.usage
  const csv = statementDownload(month, currency, data)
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
          <a className="btn btn-link" {...csv}>
            下载月结汇总 CSV
          </a>
        )}
      </div>
      {status}
      {data && (
        <>
          <div className="space-y-4 px-5">
            {data.balance ? (
              <dl className="grid grid-cols-2 gap-4 rounded-lg bg-subtle p-4 md:grid-cols-4">
                {fieldsList.map((k) => (
                  <div key={k}>
                    <dt className="text-xs text-muted">{fields[k]}</dt>
                    <dd className="mt-1 font-medium wrap-anywhere">{money(data.balance![k])}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="guide">该币种尚未入账。</p>
            )}
            <h3 className="font-medium">
              受理 {usage?.requests} 次 · 成功 {usage?.succeeded ?? 0} 次 · 试用次数{' '}
              {usage?.attempts ?? 0}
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
              <Paged first={data} load={(after) => query.next(after)}>
                {(rows) => <Ledger entries={rows} utc />}
              </Paged>
            ) : (
              <Paged first={data} load={(after) => query.next(after)}>
                {(rows) => (
                  <Table
                    head={[
                      groups[group].slice(1),
                      '受理',
                      '成功',
                      '失败',
                      '处理中',
                      '试用次数',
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
