import { customerTitle } from '@/packages/store/client'
import { listOrders, readOrder, downloadResult } from '@/packages/orders/client'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, RefreshCw, Search } from 'lucide-react'
import { CopyValue, Empty, Feedback, Form, Panel, State, Table, Title } from '@/components/shared'
import { amount } from '@/packages/money/index'
import { messages } from '@/packages/presentation/messages'
import { isAdminPage, when } from '@/packages/presentation/index'
import { describe } from '@/packages/http/client'
import { type Call, type Cursor, type Order, type Page } from '@/packages/orders/models'
import { type Entry } from '@/packages/ledger/models'
import { orderUrl } from '@/packages/navigation/index'

export function Paged<T>({
  first,
  load,
  children,
}: {
  first: Page<T>
  load: (after: Cursor) => Promise<Page<T>>
  children: (rows: T[]) => ReactNode
}) {
  const [pages, set] = useState<Page<T>[]>([])
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const page = pages.at(-1) ?? first
  const operator = isAdminPage()
  async function next() {
    if (!page.next || busy) return
    wait(true)
    warn('')
    try {
      set([...pages, await load(page.next)])
    } catch (e) {
      warn(describe(e))
    } finally {
      wait(false)
    }
  }
  return (
    <>
      {children(page.items)}
      <Feedback error={error} />
      {(page.next || pages.length > 0) && (
        <nav
          aria-label={operator ? '记录分页' : 'Record pagination'}
          className="flex flex-wrap items-center justify-center gap-2 border-t p-3 text-sm"
        >
          <button
            className="btn btn-outline btn-sm"
            disabled={busy || pages.length === 0}
            onClick={() => {
              warn('')
              set(pages.slice(0, -1))
            }}
          >
            {operator ? '上一页' : 'Previous'}
          </button>
          <span>{operator ? `第 ${pages.length + 1} 页` : `Page ${pages.length + 1}`}</span>
          <button
            className="btn btn-outline btn-sm"
            disabled={busy || !page.next}
            onClick={() => void next()}
          >
            {operator ? (busy ? '加载中' : '下一页') : busy ? 'Loading…' : 'Next'}
          </button>
        </nav>
      )}
    </>
  )
}

export function OrderRows({ rows, operator }: { rows: Call[]; operator: boolean }) {
  return (
    <ul className="divide-y">
      {rows.map((row) => (
        <li
          key={row.id}
          className="relative flex flex-wrap justify-between gap-3 px-5 py-4 text-sm hover:bg-subtle"
        >
          <div className="min-w-0 space-y-2 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-2">
              <a
                className="font-medium text-ink after:absolute after:inset-0 hover:underline"
                href={orderUrl(row.id, operator)}
              >
                {operator ? row.title : customerTitle(row)}
              </a>
              <State state={row.state} />
              <span className="text-xs text-muted">{when(row.created_at)}</span>
            </div>
            {operator && (
              <p>
                {row.email} · {row.key_prefix}
              </p>
            )}
            <p className="text-xs leading-5 text-muted">
              {operator ? '订单' : 'Order'} <code>{row.id}</code>
            </p>
            <p className="text-xs leading-5 text-muted">
              {operator ? '请求' : 'Request'} <code>{row.nonce}</code>
            </p>
            {row.failure && (
              <p className="text-xs text-warning">{messages[row.failure] ?? messages.upstream_failed}</p>
            )}
          </div>
          <div className="space-y-2 sm:text-right">
            <p>
              {row.state === 'reserved'
                ? (operator ? '冻结 ' : 'On hold ') + amount(row.price, row.currency)
                : (operator ? '实扣 ' : 'Charged ') + amount(row.charged, row.currency)}
            </p>
            <p className="text-xs text-ink">{operator ? '订单详情' : 'Order details'} →</p>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function OrderSearch({
  first,
  operator = false,
  initial = '',
  initialQuery = '',
}: {
  first?: Page<Call>
  operator?: boolean
  initial?: string
  initialQuery?: string
}) {
  const [{ search, attempt, customer, unit }, set] = useState({
    search: initialQuery,
    attempt: 0,
    customer: initial,
    unit: '',
  })
  const [text, edit] = useState(initialQuery)
  const [scope, scopeTo] = useState(initial)
  const [currency, choose] = useState('')
  const filtered = !!(search || customer || unit)
  const [results, list] = useState<Page<Call>>()
  const [error, warn] = useState('')

  useEffect(() => {
    if (!filtered && first) return
    let active = true
    listOrders(operator, { query: search, customer, unit }).then(
      (r) => {
        if (active) list(r)
      },
      (e) => {
        if (active) warn(describe(e))
      },
    )
    return () => {
      active = false
    }
  }, [search, operator, first, attempt, filtered, customer, unit])
  const data = !filtered && first ? first : results
  function find(q: string, clear = false) {
    set({
      search: q,
      attempt: attempt + 1,
      customer: clear ? '' : scope.trim(),
      unit: clear ? '' : currency,
    })
    list(undefined)
    warn('')
  }
  return (
    <>
      <form
        className="flex flex-wrap gap-2 px-5 pb-4 pt-2"
        onSubmit={(e) => {
          e.preventDefault()
          find(text.trim().replace(/^\/v1\//, ''))
        }}
      >
        <input
          className="input flex-1"
          type="search"
          aria-label={operator ? '查找订单' : 'Search orders'}
          maxLength={200}
          autoComplete="off"
          value={text}
          onChange={(e) => edit(e.target.value)}
          placeholder={operator ? '订单编号、请求编号或接口路径' : 'Order ID, request ID, or API path'}
        />
        {operator && (
          <>
            <input
              className="input flex-1 basis-44"
              aria-label="限定客户 ID"
              placeholder="限定客户 ID（可选）"
              maxLength={128}
              autoComplete="off"
              value={scope}
              onChange={(e) => scopeTo(e.target.value)}
            />
            <select
              className="input basis-32"
              aria-label="限定币种"
              value={currency}
              onChange={(e) => choose(e.target.value)}
            >
              <option value="">全部币种</option>
              {['TST', 'USD', 'HKD', 'CNY', 'EUR', 'GBP', 'SGD'].map((v) => (
                <option key={v} value={v}>
                  {v === 'TST' ? '测试点' : v}
                </option>
              ))}
            </select>
          </>
        )}
        <button className="btn btn-outline">
          <Search />
          {operator ? '查询' : 'Search'}
        </button>
        {filtered && (
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              edit('')
              scopeTo('')
              choose('')
              find('', true)
            }}
          >
            {operator ? '清除' : 'Clear'}
          </button>
        )}
        {operator && (
          <p className="w-full text-xs leading-5 text-muted">
            也可输入完整客户邮箱、客户 ID 或密钥前缀。请勿输入完整密钥。
          </p>
        )}
      </form>
      {error ? (
        <Feedback error={error} />
      ) : !data ? (
        <p role="status" className="p-5 text-sm">
          {operator ? '加载订单…' : 'Loading orders…'}
        </p>
      ) : !data.items.length ? (
        <Empty>
          {operator
            ? filtered
              ? '没有匹配的订单'
              : '还没有调用记录'
            : filtered
              ? 'No matching orders'
              : 'No API calls yet. '}
          {!operator && !search && (
            <a href="/#catalog" className="text-ink underline">
              Browse APIs
            </a>
          )}
        </Empty>
      ) : (
        <Paged
          first={data}
          key={search + data.items[0]?.id + data.items[0]?.state}
          load={(after) => listOrders(operator, { query: search, customer, unit }, after)}
        >
          {(rows) => <OrderRows rows={rows} operator={operator} />}
        </Paged>
      )}
    </>
  )
}

export function Ledger({
  entries,
  links = true,
  utc = false,
}: {
  entries: Entry[]
  links?: boolean
  utc?: boolean
}) {
  return (
    <Table
      head={
        isAdminPage()
          ? [
              utc ? '时间（UTC）' : '时间',
              '类型',
              '可用余额变化',
              '冻结额变化',
              ...(links ? ['关联编号'] : []),
            ]
          : [
              utc ? 'Time (UTC)' : 'Time',
              'Type',
              'Change in available balance',
              'Change in amount on hold',
              ...(links ? ['Reference ID'] : []),
            ]
      }
    >
      {entries.map((row) => (
        <tr key={row.seq}>
          <td>
            {utc
              ? new Date(row.created_at * 1000).toISOString().slice(0, 19).replace('T', ' ')
              : when(row.created_at)}
          </td>
          <td>
            <State state={row.kind} />
          </td>
          {[row.available_delta, row.held_delta].map((n, i) => (
            <td key={i}>
              {n > 0 ? '+' : ''}
              {amount(n, row.currency)}
            </td>
          ))}
          {links && (
            <td>
              {row.kind === 'credit' ? (
                <code>{row.event_id}</code>
              ) : (
                <a className="text-ink underline" href={orderUrl(row.event_id)}>
                  <code>{row.event_id}</code>
                </a>
              )}
            </td>
          )}
        </tr>
      ))}
    </Table>
  )
}

export function OrderDetails({ id, operator }: { id: string; operator: boolean }) {
  const [data, set] = useState<Order>()
  const [error, warn] = useState('')
  const [result, show] = useState<string>()
  const [version, reload] = useState(0)
  useEffect(() => {
    let active = true
    readOrder(id, operator).then(
      (r) => {
        if (active) set(r)
      },
      (e) => {
        if (active) warn(describe(e))
      },
    )
    return () => {
      active = false
    }
  }, [id, operator, version])
  const o = data?.order
  return (
    <section className="mx-auto w-full min-w-0 max-w-4xl space-y-5">
      <a className="btn btn-link px-0" href={operator ? '/#ops/orders' : '/#dashboard/calls'}>
        <ArrowLeft />
        {operator ? '返回订单查询' : 'Back to API calls'}
      </a>
      <Title
        title={operator ? '订单详情' : 'Order details'}
        action={
          <button
            className="btn btn-outline"
            onClick={() => {
              warn('')
              set(undefined)
              show(undefined)
              reload(version + 1)
            }}
          >
            <RefreshCw />
            {operator ? '刷新' : 'Refresh'}
          </button>
        }
      />
      {error ? (
        <Feedback error={error} />
      ) : !o ? (
        <p role="status">{operator ? '加载订单…' : 'Loading order…'}</p>
      ) : (
        <>
          <section className="space-y-4 rounded-lg border bg-canvas p-5 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-medium">{operator ? o.title : customerTitle(o)}</h2>
              <State state={o.state} />{' '}
              <code className="text-xs text-muted">
                {operator ? '接口版本' : 'API version'} {o.contract}
              </code>
            </div>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">{operator ? '订单编号' : 'Order ID'}</dt>
                <dd>
                  <code className="text-xs">{o.id}</code>{' '}
                  <CopyValue value={o.id} label={operator ? '复制订单号' : 'Copy order ID'} />
                </dd>
              </div>
              <div>
                <dt className="text-muted">{operator ? '请求编号' : 'Request ID'} · Idempotency-Key</dt>
                <dd>
                  <code className="text-xs">{o.nonce}</code>{' '}
                  <CopyValue value={o.nonce} label={operator ? '复制请求编号' : 'Copy request ID'} />
                </dd>
              </div>
              {operator && (
                <div>
                  <dt className="text-muted">首次上游请求</dt>
                  <dd>
                    {o.sent_at
                      ? when(o.sent_at) +
                        (o.upstream_status ? ' · HTTP ' + o.upstream_status : ' · 未收到响应')
                      : '无发送记录'}
                    {o.release && ' · 目录 ' + o.release.slice(0, 12)}
                  </dd>
                </div>
              )}
              {operator && (
                <div>
                  <dt className="text-muted">客户</dt>
                  <dd>
                    {o.email} · {o.user_id}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-muted">{operator ? 'API 密钥' : 'API key'}</dt>
                <dd>
                  {o.key_label} · <code>{o.key_prefix}</code>
                </dd>
              </div>
              <div>
                <dt className="text-muted">{operator ? '接口' : 'API path'}</dt>
                <dd>
                  <code>/v1/{o.slug}</code>
                </dd>
              </div>
              <div>
                <dt className="text-muted">{operator ? '受理时间' : 'Accepted at'}</dt>
                <dd>{when(o.created_at)}</dd>
              </div>
              <div>
                <dt className="text-muted">{operator ? '结算时间' : 'Settled at'}</dt>
                <dd>{o.finished_at ? when(o.finished_at) : operator ? '仍在处理' : 'Processing'}</dd>
              </div>
              <div>
                <dt className="text-muted">{operator ? '费用' : 'Cost'}</dt>
                <dd>
                  {o.state === 'reserved'
                    ? (operator ? '冻结 ' : 'On hold ') + amount(o.price, o.currency)
                    : (operator ? '实扣 ' : 'Charged ') + amount(o.charged, o.currency)}
                  {o.state === 'released' &&
                    (operator ? ' · 已退回 ' : ' · Released ') + amount(o.price, o.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{operator ? '试用次数' : 'Trial calls used'}</dt>
                <dd>{operator ? (o.sponsored ? '占用 1 次' : '不占次数') : o.sponsored ? 1 : 0}</dd>
              </div>
            </dl>
            {o.failure && (
              <div className="rounded-lg bg-warning p-3 text-sm leading-6 text-warning">
                <p>{messages[o.failure] ?? messages.upstream_failed}</p>
                {!operator && 'Error code '}
                <code className="text-xs">{o.failure}</code>
              </div>
            )}
            {o.state === 'reserved' && (
              <p className="guide">
                {operator
                  ? '订单处理中，费用已冻结。请稍后刷新，重试时沿用原请求编号、密钥、接口和参数。'
                  : 'Your order is processing. The funds are on hold. Refresh in a moment. If you retry, use the same request ID, API key, endpoint, and parameters.'}
              </p>
            )}
            {o.state === 'succeeded' && (
              <div className="space-y-3 border-t pt-4">
                <p className="guide">
                  {o.retrievable
                    ? (operator ? '结果保留至 ' : 'Result available until ') + when(o.expires_at!)
                    : operator
                      ? '结果已过 24 小时保留期，仍可查询订单和账单。'
                      : 'The result expired after 24 hours. You can still view the order and statement.'}
                </p>
                {!operator &&
                  !!o.retrievable &&
                  (!result ? (
                    <Form
                      caption="Retrieve result at no extra charge"
                      submit={async () => show(JSON.stringify(await downloadResult(id), null, 2))}
                    />
                  ) : (
                    <>
                      <CopyValue value={result} label="Copy result" />
                      <pre className="max-h-96 rounded-lg bg-subtle p-4" data-testid="saved-result">
                        {result}
                      </pre>
                    </>
                  ))}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <a className="btn btn-outline" href={'/apis/' + o.slug}>
                {operator ? '打开接口' : 'Open API'}
              </a>
              {operator ? (
                <a
                  className="btn btn-outline"
                  href={'/#ops/products?slug=' + encodeURIComponent(o.slug)}
                >
                  管理商品
                </a>
              ) : (
                <a href={'/#contact?order=' + encodeURIComponent(o.id)} className="btn btn-outline">
                  Contact support about this order
                </a>
              )}
            </div>
          </section>
          <Panel title={operator ? '账本流水' : 'Transactions'}>
            <Ledger entries={data!.ledger} links={false} />
          </Panel>
        </>
      )}
    </section>
  )
}
