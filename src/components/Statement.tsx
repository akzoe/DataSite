import { fields, fieldsList, groups, thisMonth, statementQuery } from '@/packages/reporting/client'
import { useMemo, useState } from 'react'
import { amount, currencyName } from '@/packages/money/index'
import { Ledger, Paged } from '@/pages/Orders'
import { Empty, Table, Field } from './shared'
import { useRecords } from './useRecords'

import { periodPattern } from '@/packages/reporting/period'
export function Month({
  value,
  change,
  title = '账期（UTC）',
}: {
  value: string
  change: (value: string) => void
  title?: string
}) {
  return (
    <Field
      title={title}
      type="month"
      value={value}
      min="2000-01"
      max={thisMonth()}
      onChange={(e) => {
        const v = e.currentTarget.value
        if (periodPattern.test(v)) change(v)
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
  const query = useMemo(() => statementQuery(filter), [filter])
  const { data, status, reload } = useRecords(query.first)
  const { currency, group, month } = filter
  const money = (n: number) => amount(n ?? 0, currency)
  const usage = data?.usage
  const csv = data?.csv
  return (
    <div className="space-y-4 border-t py-4 text-sm tabular-nums">
      <div className="flex flex-wrap items-end gap-3 px-5">
        <Month title="Billing month (UTC)" value={month} change={(month) => set({ ...filter, month })} />
        <Field title="Billing currency">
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
          Refresh statement
        </button>
        {csv && (
          <a className="btn btn-link" {...csv}>
            Download monthly summary (CSV)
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
              <p className="guide">No credits have been posted in this currency.</p>
            )}
            <h3 className="font-medium">
              Accepted {usage?.requests} · Successful {usage?.succeeded ?? 0} · Trial calls used{' '}
              {usage?.attempts ?? 0}
            </h3>
            <p className="guide">
              Usage counts on the date we accept a request. Charges and released funds appear on the date
              they post. Orders placed at the end of the month may settle next month.
            </p>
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
              <Paged first={data} load={query.ledger}>
                {(rows) => <Ledger entries={rows} utc />}
              </Paged>
            ) : (
              <Paged first={data} load={query.usage}>
                {(rows) => (
                  <Table
                    head={[
                      groups[data.group],
                      'Accepted',
                      'Successful',
                      'Failed',
                      'Pending',
                      'Trial calls used',
                      'Charged',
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
            <Empty>
              {group === 'ledger' ? 'No transactions this month' : 'No API calls this month'}
            </Empty>
          )}
        </>
      )}
    </div>
  )
}
