import { useState, type ReactNode } from 'react'
import { api, str, when, type Page } from '@/lib/api'
import { orderUrl } from '@/lib/navigation'
import { Empty, Field, Form, Modal, Panel, State, Table } from './shared'
import { useRecords } from './useRecords'
import { usdCost } from './Support'
import { Month, thisMonth } from './Statement'
import { Paged } from '@/pages/Orders'

function Search({
  placeholder,
  apply,
  children,
}: {
  placeholder: string
  apply: (value: string) => void
  children?: ReactNode
}) {
  return (
    <form
      className="flex flex-wrap items-end gap-3 px-5 pb-4"
      onSubmit={(e) => {
        e.preventDefault()
        apply(str(new FormData(e.currentTarget), 'query'))
      }}
    >
      {children}
      <input
        type="search"
        className="input flex-1 basis-52"
        aria-label={placeholder}
        placeholder={placeholder}
        name="query"
        autoComplete="off"
        maxLength={200}
      />
      <button className="btn btn-outline">查询</button>
    </form>
  )
}

type Customer = {
  id: string
  name: string
  email: string
  email_verified: number
  restricted: number | null
  created_at: number
  keys: number
  requests: number
  latest: number | null
  attempts: number
}
export function Customers({ admin }: { admin: boolean }) {
  const path = '/api/ops/customers'
  const [filter, set] = useState({ query: '' })
  const { data, status, reload } = useRecords<Page<Customer>>(path, filter)
  const [selected, select] = useState<Customer>()
  return (
    <Panel title="客户管理">
      <Search placeholder="完整邮箱或客户 ID" apply={(query) => set({ query })} />
      {status}
      {data &&
        (data.items.length ? (
          <Paged key={filter.query} first={data} load={(after) => api(path, { ...filter, after })}>
            {(rows) => (
              <ul className="divide-y text-sm">
                {rows.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                    <div className="min-w-0 space-y-1 wrap-anywhere">
                      <p className="font-medium">
                        {r.name} · {r.email}{' '}
                        <span className="text-xs text-slate-500">
                          {r.email_verified ? '已验证' : '未验证'}
                        </span>
                      </p>
                      <p className="guide">
                        客户 ID <code>{r.id}</code> · 注册于{' '}
                        {new Date(r.created_at).toLocaleDateString('zh-CN')}
                      </p>
                      <p>
                        有效密钥 {r.keys} 把 · 受理 {r.requests} 次 · 占用试用 {r.attempts} 次{' '}
                        {r.latest ? ' · 最近调用 ' + when(r.latest) : ''}
                      </p>
                      {r.restricted && (
                        <p className="text-amber-800">自 {when(r.restricted)} 起暂停新调用</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      <a
                        className="btn btn-link"
                        href={'/#ops/orders?customer=' + encodeURIComponent(r.id)}
                      >
                        查看订单
                      </a>
                      {admin && (
                        <button className="btn btn-outline" onClick={() => select(r)}>
                          {r.restricted ? '恢复调用' : '暂停调用'}
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Paged>
        ) : (
          <Empty>没有匹配的客户</Empty>
        ))}
      {selected && (
        <Modal
          title={selected.restricted ? '恢复调用' : '暂停调用'}
          confirm
          onClose={() => select(undefined)}
          description="仅影响新订单。客户仍可登录、查询和重取原结果。"
        >
          <Form
            caption={selected.restricted ? '确认恢复' : '确认暂停'}
            destructive={!selected.restricted}
            submit={async (f) => {
              await api('/api/ops/restrictions', {
                id: selected.id,
                paused: !selected.restricted,
                reason: str(f, 'reason'),
              })
              select(undefined)
              reload()
            }}
          >
            <p className="text-sm wrap-anywhere">{selected.email}</p>
            <Field title="操作原因" name="reason" maxLength={160} />
          </Form>
        </Modal>
      )}
    </Panel>
  )
}

type Cost = {
  id: string
  slug: string
  state: string
  created_at: number
  revision: number | null
  usd_micros: number | null
  evidence: string | null
  reason: string | null
}
type CostsResult = Page<Cost> & { known: number; total: number; micros: number | null }
export function Costs() {
  const path = '/api/ops/costs'
  const [filter, set] = useState({ query: '', month: thisMonth(), missing: false })
  const { data, status, reload } = useRecords<CostsResult>(path, filter)
  const [selected, select] = useState<Cost>()
  return (
    <Panel title="上游成本核对">
      <Search
        placeholder="订单号、接口路径或账单行号"
        apply={(query) => set({ ...filter, query: query.replace(/^\/v1\//, '') })}
      >
        <Month value={filter.month} change={(month) => set({ ...filter, month })} />
        <label className="flex h-9 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filter.missing}
            onChange={(e) => set({ ...filter, missing: e.target.checked })}
          />
          只看待核对
        </label>
      </Search>
      {status}
      {data && (
        <>
          <p className="guide px-5 pb-4 tabular-nums">
            本月受理且已结算 {data.total} 笔 · 已核对 {data.known} 笔 · 已核实成本{' '}
            {data.micros === null ? '未取得' : usdCost(data.micros)}
          </p>
          {data.items.length ? (
            <Paged
              key={JSON.stringify(filter)}
              first={data}
              load={(after) => api(path, { ...filter, after })}
            >
              {(rows) => (
                <ul className="divide-y text-sm">
                  {rows.map((r) => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                    >
                      <div className="min-w-0 space-y-1 wrap-anywhere">
                        <div className="flex flex-wrap items-center gap-2">
                          <code>/v1/{r.slug}</code> <State state={r.state} />
                        </div>
                        <a className="text-teal-800 underline" href={orderUrl(r.id, true)}>
                          {r.id}
                        </a>
                        {r.evidence && (
                          <p className="guide">
                            账单行号 {r.evidence} · 第 {r.revision} 版 · {r.reason}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 tabular-nums">
                        <span>{r.usd_micros === null ? '未取得' : usdCost(r.usd_micros)}</span>
                        <button className="btn btn-outline" onClick={() => select(r)}>
                          {r.revision ? '更正成本' : '录入成本'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          ) : (
            <Empty>没有匹配的结算订单</Empty>
          )}
        </>
      )}
      {selected && (
        <Modal
          confirm
          title={selected.revision ? '更正成本' : '录入成本'}
          onClose={() => select(undefined)}
          description="仅填写已核对的上游账单。更正保留历史版本，客户账单不受影响。"
        >
          <Form
            caption="确认记录"
            submit={async (f) => {
              const match = /^(0|[1-9]\d{0,4})(?:\.(\d{1,6}))?$/.exec(str(f, 'amount'))
              if (!match || Number(match[0]) > 10000)
                throw new Error('请输入 0 到 10000 USD，最多六位小数。')
              const micros = Number(match[1]) * 1000000 + Number((match[2] ?? '').padEnd(6, '0'))
              await api(path + '/record', {
                id: selected.id,
                revision: selected.revision ?? 0,
                micros,
                evidence: str(f, 'evidence'),
                reason: str(f, 'reason'),
              })
              select(undefined)
              reload()
            }}
          >
            <p className="text-sm wrap-anywhere">{selected.id}</p>
            <Field
              title="成本（USD）"
              inputMode="decimal"
              name="amount"
              defaultValue={
                selected.usd_micros === null ? '' : (selected.usd_micros / 1000000).toFixed(6)
              }
            />
            <Field
              title="账单行号"
              name="evidence"
              minLength={3}
              maxLength={96}
              defaultValue={selected.evidence ?? ''}
              hint="填写唯一编号，例如 INV-042/17。"
            />
            <Field title="核对说明" name="reason" maxLength={160} />
          </Form>
        </Modal>
      )}
    </Panel>
  )
}

type Event = {
  seq: number
  action: string
  subject: string
  details: string | null
  created_at: number
  operator: string
}
const actions: Record<string, string> = {
  access_changed: '客户调用权限',
  cost_recorded: '上游成本',
  role_changed: '角色调整',
  trial_paused: '暂停试用',
  trial_resumed: '恢复试用',
  sponsorship_publish: '发布目录',
  sponsorship_publish_requested: '请求发布',
  sponsorship_publish_failed: '发布失败',
  payment_approved: '审核通过',
  payment_rejected: '审核驳回',
  contact_close: '工单解决',
  contact_claim: '工单认领',
  contact_reopen: '重开工单',
  email_prepared: '生成验证码',
  source_created: '创建数据源',
  product_created: '创建商品',
  published_rights_confirmed: '上架',
  unpublished: '下架',
  recovery: '恢复结算',
  funding_enabled: '开放收款',
  funding_disabled: '暂停收款',
}
function changes(r: Event) {
  const d = r.details ? JSON.parse(r.details) : null
  if (!d || typeof d !== 'object') return ''
  const format = (v: unknown) => {
    if (v == null) return '未记录'
    if (r.action === 'cost_recorded') return usdCost(Number(v))
    if (typeof v === 'boolean') return v ? '暂停' : '开放'
    return String(v)
  }
  return [
    d.reason,
    d.scope,
    d.evidence,
    'to' in d ? format(d.from) + ' → ' + format(d.to) : d.role,
    d.version,
    d.published !== undefined ? '上架 ' + d.published + ' · 可用 ' + d.enabled : null,
    d.released !== undefined ? '释放 ' + d.released + ' 笔' : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
export function Audit() {
  const path = '/api/ops/audit'
  const [filter, set] = useState({ query: '' })
  const { data, status } = useRecords<Page<Event>>(path, filter)
  return (
    <Panel title="操作审计">
      <Search placeholder="对象编号、操作代码或操作人邮箱" apply={(query) => set({ query })} />
      {status}
      {data &&
        (data.items.length ? (
          <Paged key={filter.query} first={data} load={(after) => api(path, { ...filter, after })}>
            {(rows) => (
              <Table head={['序号 / 时间', '操作人', '操作', '对象', '变更与原因']}>
                {rows.map((r) => (
                  <tr key={r.seq}>
                    <td>
                      #{r.seq} · {when(r.created_at)}
                    </td>
                    <td>{r.operator}</td>
                    <td>
                      {actions[r.action]} <code>{r.action}</code>
                    </td>
                    <td className="wrap-anywhere">{r.subject}</td>
                    <td className="max-w-md wrap-anywhere">{changes(r) || '—'}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Paged>
        ) : (
          <Empty>没有匹配的操作</Empty>
        ))}
    </Panel>
  )
}

const measures = {
  searched: '搜索目录',
  viewed: '查看接口',
  issued: '创建测试密钥',
  first_call: '首次受理',
  successful: '成功交付',
  repeated: '再次调用',
  repeat_success: '再次成功',
  opened: '打开调查',
  answered: '已回答',
  interested: '愿意按此价使用',
  direct: '其他来源或直连',
  too_expensive: '价格太高',
  poor_fit: '功能不符',
}
export function Demand() {
  const { data, status } =
    useRecords<
      (Record<keyof typeof measures | 'price' | 'starts' | 'ends', number> & { offer: string })[]
    >('/api/ops/demand')
  return (
    <Panel title="需求调查 · 去重账号">
      <div className="space-y-4 px-5 pb-5 text-sm">
        <p className="guide">
          各项独立计数，排除运营与保留域名账号。目录搜索和测试密钥为全站共用，按各自窗口显示。同号重取只算一笔订单。浏览数据从新版调查启动时开始记录。
        </p>
        {status}
        <div className="grid gap-4 md:grid-cols-2">
          {data?.map((row) => (
            <section key={row.offer} className="rounded-lg border p-4">
              <h3 className="font-medium">
                {row.price === 3 ? '搜索与采集' : '公开数据'} · 每千次 {row.price} USD
              </h3>
              <p className="guide">
                UTC {new Date(row.starts * 1000).toISOString().slice(0, 16).replace('T', ' ')} 至{' '}
                {new Date(row.ends * 1000).toISOString().slice(0, 16).replace('T', ' ')}
              </p>
              <dl className="mt-3 divide-y tabular-nums">
                {Object.entries(measures).map(([key, label]) => (
                  <div className="flex justify-between py-2" key={key}>
                    <dt>{label}</dt>
                    <dd className="font-medium">{row[key as keyof typeof measures]}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </Panel>
  )
}
