import { useEffect, useState } from 'react'
import { api, amount, describe, str, when, type Page } from '@/lib/api'
import { orderUrl } from '@/lib/navigation'
import { CopyValue, Empty, Feedback, Field, Form, Modal, Panel, Table } from './shared'
import { roles, type Role } from '../../shared/roles'
import { Paged } from '@/pages/Orders'

type Ticket = {
  id: string
  email: string
  topic: string
  message: string
  created_at: number
  order_id: string | null
  assigned: string | null
  owner: string | null
  revision: number
  handled_at: number | null
}
type Staff = { user_id: string; role: Role; email: string }
type Team = {
  members: Staff[]
  requests: (Pick<Staff, 'user_id' | 'email'> & { requested_at: number })[]
}
const cases = '/api/ops/inbox'

function useRecords<T>(path: string, body?: object) {
  const [data, set] = useState<T>()
  const [error, warn] = useState('')
  const [version, change] = useState(0)
  useEffect(() => {
    let active = true
    set(undefined)
    warn('')
    api<T>(path, body).then(
      (r) => {
        if (active) set(r)
      },
      (err) => {
        if (active) warn(describe(err))
      },
    )
    return () => {
      active = false
    }
  }, [path, body, version])
  const status = error ? (
    <Feedback error={error} />
  ) : !data ? (
    <p className="guide p-5" role="status">
      加载中…
    </p>
  ) : null
  return { data, status, reload: () => change((n) => n + 1) }
}
export function Inbox({ memberId }: { memberId: string }) {
  const [filter, apply] = useState({ state: 'open', query: '' })
  const { data, status, reload } = useRecords<Page<Ticket>>(cases, filter)
  const update = async (m: Ticket, action: string) => {
    await api(cases + '/' + m.id, { action, revision: m.revision })
    reload()
  }
  return (
    <Panel title="联系留言">
      <form
        className="flex flex-wrap gap-2 px-5 pb-4"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          apply({ state: str(f, 'state'), query: str(f, 'query') })
        }}
      >
        <select className="w-auto" name="state" aria-label="工单状态">
          <option value="open">待回复</option>
          <option value="closed">已解决</option>
          <option value="any">全部状态</option>
        </select>
        <input
          className="input min-w-0 flex-1"
          type="search"
          name="query"
          maxLength={96}
          aria-label="查找留言"
          placeholder="留言编号或订单号"
        />
        <button className="btn btn-outline">查询</button>
      </form>
      {status}
      {data &&
        (!data.items.length ? (
          <Empty>
            {filter.state === 'open' && !filter.query ? '暂无待处理留言。' : '没有匹配的留言。'}
          </Empty>
        ) : (
          <Paged first={data} load={(after) => api(cases, { ...filter, after })}>
            {(rows) => (
              <div className="divide-y">
                <p className="guide px-5 pb-4">
                  回复邮箱由访客填写。涉及账号资料请先核实身份。更新状态不会发送邮件。
                </p>
                {rows.map((m) => (
                  <section className="space-y-3 p-5 wrap-anywhere" key={m.id}>
                    <h3 className="font-semibold">
                      {m.topic} · {m.email}
                    </h3>
                    <p className="text-xs leading-5 text-slate-600">
                      {when(m.created_at)} · {m.id} · {m.handled_at ? '已解决' : '待回复'} ·{' '}
                      {m.assigned ? '负责人 ' + m.assigned : '未分配'}
                    </p>
                    {m.order_id && (
                      <a className="text-sm text-teal-800 underline" href={orderUrl(m.order_id, true)}>
                        关联订单 {m.order_id}
                      </a>
                    )}
                    <p className="guide whitespace-pre-wrap">{m.message}</p>
                    <div className="flex flex-wrap gap-2">
                      {!m.handled_at && m.owner !== memberId && (
                        <Form
                          caption={m.owner ? '转给我' : '认领留言'}
                          submit={() => update(m, 'claim')}
                        />
                      )}
                      <Form
                        caption={m.handled_at ? '重新打开' : '标记已处理'}
                        submit={() => update(m, m.handled_at ? 'reopen' : 'close')}
                      />
                    </div>
                  </section>
                ))}
              </div>
            )}
          </Paged>
        ))}
    </Panel>
  )
}

export function TeamPanel({ memberId }: { memberId: string }) {
  const path = '/api/ops/staff'
  const { data, status, reload } = useRecords<Team>(path)
  const [note, tell] = useState('')
  const [mail, set] = useState<{ email: string; code: string }>()
  return (
    <div className="space-y-4">
      {status}
      {note && (
        <p role="status" className="guide">
          {note}
        </p>
      )}
      {data && (
        <>
          <Panel title="邮箱验证申请">
            <p className="guide px-5 pb-3">
              按申请时间列出前 50 条。只向该账号的注册邮箱发送验证码，30 分钟内有效。超过 7
              天的申请自动清理。
            </p>
            {data.requests.length ? (
              <Table head={['申请时间', '注册邮箱', '人工发送']}>
                {data.requests.map((r) => (
                  <tr key={r.user_id}>
                    <td>{when(r.requested_at)}</td>
                    <td>{r.email}</td>
                    <td>
                      {r.user_id === memberId ? (
                        '由另一位管理员处理'
                      ) : (
                        <Form
                          caption="准备验证邮件"
                          submit={async () => {
                            const result = await api<{ code: string }>(path + '/verification', {
                              id: r.user_id,
                            })
                            set({ email: r.email, code: result.code })
                            reload()
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>暂无申请</Empty>
            )}
          </Panel>
          <Panel title="运营成员">
            <Table head={['邮箱', '角色', '账号 ID']}>
              {data.members.map((m) => (
                <tr key={m.user_id}>
                  <td>{m.email}</td>
                  <td>{roles[m.role]}</td>
                  <td>
                    <code>{m.user_id}</code>
                  </td>
                </tr>
              ))}
            </Table>
            <Form
              caption="确认变更角色"
              className="max-w-xl p-5"
              submit={async (f) => {
                await api(path, Object.fromEntries(f))
                tell('运营成员已更新。')
                reload()
              }}
            >
              <p className="guide">
                仅可授权已验证邮箱的账号。客服可查订单与工单，财务可审核、查单和对账，商品运营可管理接口和查看监控。管理员只能由站点所有者配置。
              </p>
              <Field title="成员账号 ID" name="id" maxLength={128} />
              <Field title="成员注册邮箱" name="email" type="email" maxLength={200} />
              <Field title="授予角色">
                <select name="role" required defaultValue="">
                  <option value="" disabled>
                    选择权限
                  </option>
                  <option value="support">客服</option>
                  <option value="finance">财务</option>
                  <option value="catalog">商品运营</option>
                  <option value="remove">移除运营权限</option>
                </select>
              </Field>
              <Field title="授权或移除原因" name="reason" maxLength={160} />
            </Form>
          </Panel>
        </>
      )}
      {mail && (
        <Modal
          title="准备验证邮件"
          description="使用工作邮箱发送以下内容。关闭后验证码将不再显示。"
          onClose={() => set(undefined)}
        >
          <div className="space-y-4 wrap-anywhere">
            <p>收件人 {mail.email}</p>
            <code className="block rounded-lg bg-slate-100 p-3 text-sm">{mail.code}</code>
            <CopyValue
              label="复制邮件正文"
              value={
                '你的 DataSite 邮箱验证码为 ' +
                mail.code +
                ' ，生成后 30 分钟内有效。请在控制台的「账号与安全」输入。若未申请请忽略。'
              }
            />
          </div>
        </Modal>
      )}
    </div>
  )
}

const counts = [
  'accepted',
  'attempts',
  'pending',
  'successes',
  'failed',
  'returned',
  'duration',
  'denied',
  'timed_out',
  'empty',
  'invalid',
  'refused',
  'busy',
  'rejected',
] as const
type Counts = Record<(typeof counts)[number], number>
type RecordRow = Counts & { site: string; slug: string; currency: string }
function summarize(rows: RecordRow[]) {
  const map = new Map<string, RecordRow>()
  for (const row of rows) {
    const key = row.site + ' ' + row.currency
    let total = map.get(key)
    if (!total) {
      total = { site: row.site, slug: '', currency: row.currency } as RecordRow
      map.set(key, total)
    }
    for (const field of counts) total[field] = (total[field] ?? 0) + (row[field] ?? 0)
  }
  return [...map.values()]
}
export function Metrics() {
  const { data, status } = useRecords<RecordRow[]>('/api/ops/metrics')
  const [site, group] = useState(true)
  const [query, search] = useState('')
  const [size, show] = useState(30)
  const filtered = (data ?? []).filter((r) =>
    (r.site + ' ' + r.slug).toLowerCase().includes(
      query
        .trim()
        .toLowerCase()
        .replace(/^\/v1\//, ''),
    ),
  )
  const rows = site ? summarize(filtered) : filtered
  return (
    <Panel title="接口监控 · 近 7 个 UTC 自然日">
      <div className="space-y-3 px-5 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-outline" aria-pressed={site} onClick={() => group(true)}>
            按站点
          </button>
          <button className="btn btn-outline" aria-pressed={!site} onClick={() => group(false)}>
            按接口
          </button>
          <input
            className="input min-w-0 flex-1"
            type="search"
            placeholder="域名或接口路径"
            aria-label="筛选监控"
            value={query}
            onChange={(e) => {
              search(e.target.value)
              show(30)
            }}
          />
        </div>
        <p className="guide">
          成功率按已结算订单计算，耗时取受理至结算的秒级时间差。参数拦截仅统计通过鉴权后未通过字段校验的请求。上游成本未取得。
        </p>
      </div>
      {status}
      {data &&
        (!rows.length ? (
          <Empty>暂无调用</Empty>
        ) : (
          <>
            <Table
              head={[
                site ? '站点' : '接口',
                '参数拦截',
                '受理 / 处理中',
                '成功率',
                '平均耗时',
                '占用次数',
                '退回金额',
                '失败原因',
              ]}
            >
              {rows.slice(0, size).map((r) => {
                const settled = r.successes + r.failed
                const reasons = [
                  ['权限', r.denied],
                  ['超时', r.timed_out],
                  ['空结果', r.empty],
                  ['格式', r.invalid],
                  ['拒绝', r.refused],
                  ['限流', r.busy],
                  ['其他', r.failed - r.denied - r.timed_out - r.empty - r.invalid - r.refused - r.busy],
                ]
                return (
                  <tr key={(site ? r.site : r.slug) + r.currency}>
                    <td>
                      {site ? (
                        r.site
                      ) : (
                        <a className="text-teal-800 underline" href={'/#ops/products?slug=' + r.slug}>
                          {r.slug}
                        </a>
                      )}
                    </td>
                    <td>{r.rejected ?? 0}</td>
                    <td>
                      {r.accepted ?? 0} / {r.pending ?? 0}
                    </td>
                    <td>{settled ? ((r.successes / settled) * 100).toFixed(1) + '%' : '—'}</td>
                    <td>{settled ? (r.duration / settled).toFixed(1) + ' 秒' : '—'}</td>
                    <td>{r.attempts ?? 0}</td>
                    <td>{amount(r.returned ?? 0, r.currency)}</td>
                    <td>
                      {reasons
                        .filter(([, n]) => n)
                        .map((pair) => pair.join(' '))
                        .join(' · ') || '—'}
                    </td>
                  </tr>
                )
              })}
            </Table>
            {rows.length > size && (
              <button className="btn btn-link" onClick={() => show(size + 30)}>
                继续查看，剩余 {rows.length - size} 项
              </button>
            )}
          </>
        ))}
    </Panel>
  )
}
