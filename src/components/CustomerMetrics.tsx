import { useMemo, useState } from 'react'
import { Field, Table, Empty } from './shared'
import { useRecords } from './useRecords'
import {
  day,
  pageSize,
  meanTime,
  recentDays,
  successRate,
  type Metric,
  type Metrics,
} from '@/packages/reporting/customer'

const number = new Intl.NumberFormat('en-US')
const rate = (n: number | null) => (n === null ? '—' : n.toFixed(1) + '%')
const elapsed = (n: number | null) => (n === null ? '—' : n.toFixed(2) + ' s')
const views = {
  'dashboard/metrics': {
    label: 'Accepted calls',
    read: (row: Metric) => row.accepted,
    format: (n: number | null) => number.format(n ?? 0),
  },
  'dashboard/success': { label: 'Success rate', read: successRate, format: rate },
  'dashboard/timing': { label: 'Mean completion time', read: meanTime, format: elapsed },
}

function DailyChart({ items, path }: { items: Metric[]; path: keyof typeof views }) {
  const { label, read, format } = views[path]
  const values = items.map(read)
  const max = path === 'dashboard/success' ? 100 : Math.max(...values.map((v) => v ?? 0))
  const [active, select] = useState<number>()
  const index = active ?? items.length - 1
  if (values.every((v) => v === null)) return <Empty>No settled calls in this period.</Empty>
  return (
    <figure className="space-y-3 rounded-lg border p-4 text-sm">
      <figcaption className="flex flex-wrap justify-between gap-2 font-medium">
        {label}
        <span className="tabular-nums">
          {items[index].id} · {format(values[index])}
        </span>
      </figcaption>
      <div className="text-xs text-muted">{format(max)}</div>
      <div
        className="flex h-36 items-end gap-px border-y bg-subtle"
        aria-hidden="true"
        onPointerLeave={() => select(undefined)}
      >
        {items.map((r, i) => {
          const value = values[i]
          return (
            <div
              key={r.id}
              onPointerEnter={() => select(i)}
              onPointerDown={() => select(i)}
              className="flex h-full min-w-0 flex-1 items-end justify-center hover:bg-canvas"
            >
              {value !== null && (
                <div
                  className="w-full max-w-12 rounded-t-sm bg-current"
                  style={{
                    height: max ? (value * 100) / max + '%' : 0,
                    minHeight: value > 0 ? 2 : 1,
                    opacity: i === index ? 1 : 0.62,
                  }}
                />
              )}
            </div>
          )
        })}
      </div>
      <div className="flex justify-between text-xs text-muted">
        <span>{items[0].id}</span>
        {items.length > 1 && <span>{items.at(-1)?.id}</span>}
      </div>
    </figure>
  )
}

export function CustomerActivity() {
  const args = useMemo(() => ({ ...recentDays(7), group: 'day' }), [])
  const { data, status, reload } = useRecords<Metrics>('/api/me/metrics', args)
  return (
    <section className="min-w-0 space-y-3">
      <div className="flex flex-wrap justify-between gap-2">
        <h2 className="font-medium">Last 7 days · UTC</h2>
        <a className="text-sm underline" href="/#dashboard/metrics">
          Explore metrics
        </a>
      </div>
      {status}
      {data ? (
        <DailyChart path="dashboard/metrics" items={data.items} />
      ) : (
        <button type="button" className="btn btn-link" onClick={reload}>
          Refresh metrics
        </button>
      )}
    </section>
  )
}

export default function CustomerMetrics({ path }: { path: string }) {
  const group = path === 'dashboard/engines' ? 'api' : path === 'dashboard/users' ? 'key' : 'day'
  const [range, change] = useState(() => recentDays(30))
  const [slug, filter] = useState('')
  const [page, move] = useState(1)
  const [error, warn] = useState('')
  const args = useMemo(
    () => ({ ...range, group, page, slug: slug || undefined }),
    [range, group, page, slug],
  )
  const { data, status, reload } = useRecords<Metrics>('/api/me/metrics', args)
  const totals = data?.totals
  function apply(next: typeof range, api: string) {
    const span = (Date.parse(next.to) - Date.parse(next.from)) / 1000
    if (!Number.isFinite(span) || span < 0 || span >= 90 * day)
      return warn('Choose 1 to 90 days, starting with the earlier date.')
    filter(api)
    warn('')
    move(1)
    change(next)
  }
  const firstColumn = group === 'api' ? 'API' : group === 'key' ? 'API key' : 'Date (UTC)'
  return (
    <div className="min-w-0 space-y-5">
      <form
        key={range.from + range.to}
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          const days = Number((e.nativeEvent as SubmitEvent).submitter?.getAttribute('value'))
          apply(
            days ? recentDays(days) : { from: String(f.get('from')), to: String(f.get('to')) },
            String(f.get('api')).trim(),
          )
        }}
      >
        <Field
          title="From (UTC)"
          name="from"
          type="date"
          defaultValue={range.from}
          min="2000-01-01"
          max="2099-12-31"
        />
        <Field
          title="Through (UTC)"
          name="to"
          type="date"
          defaultValue={range.to}
          min="2000-01-01"
          max="2099-12-31"
        />
        <Field
          title="API slug"
          name="api"
          defaultValue={slug}
          required={false}
          maxLength={48}
          placeholder="All APIs"
        />
        <button className="btn btn-primary">Apply filters</button>
        {[7, 30, 90].map((n) => (
          <button className="btn btn-ghost btn-sm" value={n} key={n}>
            {n} days
          </button>
        ))}
      </form>
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm wrap-anywhere">
        <span>
          {range.from} – {range.to} · UTC{slug && ' · ' + slug}
        </span>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            move(1)
            reload()
          }}
        >
          Refresh metrics
        </button>
      </div>
      {status}
      {data &&
        totals &&
        (totals.accepted === 0 ? (
          <Empty>
            No calls were accepted in this period.
            <a href="/#catalog" className="underline">
              Browse APIs
            </a>
          </Empty>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-4 rounded-lg border p-4 tabular-nums lg:grid-cols-4">
              {[
                ['Accepted calls', number.format(totals.accepted)],
                ['Successful', number.format(totals.succeeded)],
                ['Success rate', rate(successRate(totals))],
                ['Mean time', elapsed(meanTime(totals))],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-1 text-xl font-medium wrap-anywhere">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="guide">
              Each accepted order counts once, including trials. Retries of the same order do not add
              calls. Success rate and mean time exclude pending orders. Time runs from acceptance to
              settlement, using timestamps with one-second precision.
            </p>
            {group === 'day' && (
              <DailyChart
                key={range.from + range.to + path}
                items={data.items}
                path={path as keyof typeof views}
              />
            )}
            {group === 'key' && (
              <p className="guide">
                Usage is attributed to the API key that made the call. A shared key cannot identify
                individual users.
              </p>
            )}
            <div className="overflow-hidden rounded-lg border">
              <Table
                head={[
                  firstColumn,
                  'Accepted',
                  'Successful',
                  'Failed',
                  'Pending',
                  'Success rate',
                  'Mean time',
                ]}
              >
                {data.items.map((row) => (
                  <tr key={row.id}>
                    <td>
                      {group === 'api' ? (
                        <a
                          className="underline"
                          href={'/#dashboard/calls?slug=' + encodeURIComponent(row.id)}
                        >
                          {row.id}
                        </a>
                      ) : (
                        (row.label ?? row.id)
                      )}
                      {group !== 'day' && (
                        <div aria-hidden="true" className="mt-2 h-1 w-full rounded bg-subtle">
                          <div
                            className="h-full rounded bg-current"
                            style={{ width: (row.accepted / totals.accepted) * 100 + '%' }}
                          />
                        </div>
                      )}
                    </td>
                    <td>{number.format(row.accepted)}</td>
                    <td>{number.format(row.succeeded)}</td>
                    <td>{number.format(row.failed)}</td>
                    <td>{number.format(row.pending)}</td>
                    <td>{rate(successRate(row))}</td>
                    <td>{elapsed(meanTime(row))}</td>
                  </tr>
                ))}
              </Table>
            </div>
            {(page > 1 || data.more) && (
              <div className="flex flex-wrap items-center gap-3 text-sm">
                <button
                  className="btn btn-outline btn-sm"
                  disabled={page === 1}
                  onClick={() => move(page - 1)}
                >
                  Previous
                </button>
                <span>
                  {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + data.items.length}
                </span>
                <button
                  className="btn btn-outline btn-sm"
                  disabled={!data.more}
                  onClick={() => move(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
            <a
              className="btn btn-link px-0"
              href={'/#dashboard/calls' + (slug ? '?slug=' + encodeURIComponent(slug) : '')}
            >
              View API calls
            </a>
          </>
        ))}
    </div>
  )
}
