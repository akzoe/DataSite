import { customerTitle } from '@/packages/store/client'
import { listOrders, readOrder, downloadResult } from '@/packages/orders/client'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowLeft, RefreshCw, Search } from 'lucide-react'
import { CopyValue, Empty, Feedback, Form, Panel, State, Table, Title } from '@/components/shared'
import { amount } from '@/packages/money/index'
import { messages } from '@/packages/presentation/messages'
import { when } from '@/packages/presentation/index'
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
          aria-label="记录分页"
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
            上一页
          </button>
          <span>第 {pages.length + 1} 页</span>
          <button
            className="btn btn-outline btn-sm"
            disabled={busy || !page.next}
            onClick={() => void next()}
          >
            {busy ? '加载中' : '下一页'}
          </button>
        </nav>
      )}
    </>
  )
}

function OrderRows({ rows, operator }: { rows: Call[]; operator: boolean }) {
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
              订单 <code>{row.id}</code>
            </p>
            <p className="text-xs leading-5 text-muted">
              请求 <code>{row.nonce}</code>
            </p>
            {row.failure && (
              <p className="text-xs text-warning">{messages[row.failure] ?? messages.upstream_failed}</p>
            )}
          </div>
          <div className="space-y-2 sm:text-right">
            <p>
              {row.state === 'reserved'
                ? '冻结 ' + amount(row.price, row.currency)
                : '实扣 ' + amount(row.charged, row.currency)}
            </p>
            <p className="text-xs text-ink">订单详情 →</p>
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
}: {
  first?: Page<Call>
  operator?: boolean
  initial?: string
}) {
  const [{ search, attempt, customer, unit }, set] = useState({
    search: '',
    attempt: 0,
    customer: initial,
    unit: '',
  })
  const [text, edit] = useState('')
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
          aria-label="查找订单"
          maxLength={200}
          autoComplete="off"
          value={text}
          onChange={(e) => edit(e.target.value)}
          placeholder="订单编号、请求编号或接口路径"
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
          查询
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
            清除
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
          加载订单…
        </p>
      ) : !data.items.length ? (
        <Empty>
          {filtered ? '没有匹配的订单' : '还没有调用记录'}
          {!operator && !search && (
            <a href="/#catalog" className="text-ink underline">
              浏览接口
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
      head={[
        utc ? '时间（UTC）' : '时间',
        '类型',
        '可用余额变化',
        '冻结额变化',
        ...(links ? ['关联编号'] : []),
      ]}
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
    <section className="mx-auto max-w-4xl space-y-5">
      <a className="btn btn-link px-0" href={operator ? '/#ops/orders' : '/#dashboard'}>
        <ArrowLeft />
        返回{operator ? '订单查询' : '调用记录'}
      </a>
      <Title
        title="订单详情"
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
            刷新
          </button>
        }
      />
      {error ? (
        <Feedback error={error} />
      ) : !o ? (
        <p role="status">加载订单…</p>
      ) : (
        <>
          <section className="space-y-4 rounded-lg border bg-canvas p-5 wrap-anywhere">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-medium">{operator ? o.title : customerTitle(o)}</h2>
              <State state={o.state} /> <code className="text-xs text-muted">接口版本 {o.contract}</code>
            </div>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">订单编号</dt>
                <dd>
                  <code className="text-xs">{o.id}</code> <CopyValue value={o.id} label="复制订单号" />
                </dd>
              </div>
              <div>
                <dt className="text-muted">请求编号 · Idempotency-Key</dt>
                <dd>
                  <code className="text-xs">{o.nonce}</code>{' '}
                  <CopyValue value={o.nonce} label="复制请求编号" />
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
                <dt className="text-muted">API 密钥</dt>
                <dd>
                  {o.key_label} · <code>{o.key_prefix}</code>
                </dd>
              </div>
              <div>
                <dt className="text-muted">接口</dt>
                <dd>
                  <code>/v1/{o.slug}</code>
                </dd>
              </div>
              <div>
                <dt className="text-muted">受理时间</dt>
                <dd>{when(o.created_at)}</dd>
              </div>
              <div>
                <dt className="text-muted">结算时间</dt>
                <dd>{o.finished_at ? when(o.finished_at) : '仍在处理'}</dd>
              </div>
              <div>
                <dt className="text-muted">费用</dt>
                <dd>
                  {o.state === 'reserved'
                    ? '冻结 ' + amount(o.price, o.currency)
                    : '实扣 ' + amount(o.charged, o.currency)}
                  {o.state === 'released' && ' · 已退回 ' + amount(o.price, o.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-muted">试用次数</dt>
                <dd>{o.sponsored ? '占用 1 次' : '不占次数'}</dd>
              </div>
            </dl>
            {o.failure && (
              <div className="rounded-lg bg-warning p-3 text-sm leading-6 text-warning">
                <p>{messages[o.failure] ?? messages.upstream_failed}</p>
                {!operator && '失败原因代码：'}
                <code className="text-xs">{o.failure}</code>
              </div>
            )}
            {o.state === 'reserved' && (
              <p className="guide">
                订单处理中，费用已冻结。请稍后刷新，重试时沿用原请求编号、密钥、接口和参数。
              </p>
            )}
            {o.state === 'succeeded' && (
              <div className="space-y-3 border-t pt-4">
                <p className="guide">
                  {o.retrievable
                    ? '结果保留至 ' + when(o.expires_at!)
                    : '结果已过 24 小时保留期，仍可查询订单和账单。'}
                </p>
                {!operator &&
                  !!o.retrievable &&
                  (!result ? (
                    <Form
                      caption="取回结果 · 不重复扣费"
                      submit={async () => show(JSON.stringify(await downloadResult(id), null, 2))}
                    />
                  ) : (
                    <>
                      <CopyValue value={result} label="复制结果" />
                      <pre className="max-h-96 rounded-lg bg-subtle p-4" data-testid="saved-result">
                        {result}
                      </pre>
                    </>
                  ))}
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <a className="btn btn-outline" href={'/apis/' + o.slug}>
                打开接口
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
                  就此订单联系支持
                </a>
              )}
            </div>
          </section>
          <Panel title="账本流水">
            <Ledger entries={data!.ledger} links={false} />
          </Panel>
        </>
      )}
    </section>
  )
}
