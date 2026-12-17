import { useRecords } from '@/components/useRecords'
import { Customers, Costs, Audit, Demand } from '@/components/Reports'
import { Inbox, Metrics, TeamPanel } from '@/components/Support'
import { permitted, type Role } from '../packages/access/index'
import { TrialControls } from '@/components/TrialControls'
import { OrderSearch, Paged } from './Orders'
import { operatorTabs, orderUrl } from '@/packages/navigation/index'
import { directoryOffer } from '../packages/money/index'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Plus, RefreshCw, ShieldCheck, TriangleAlert } from 'lucide-react'
import {
  Empty,
  Feedback,
  Field,
  Form,
  Modal,
  Money,
  Panel,
  State,
  Table,
  Title,
} from '@/components/shared'
import { amount, currencyName, minor, units } from '@/packages/money/index'
import { api, describe, str, when } from '@/packages/http/client'
import { type DirectoryItem, type Product } from '@/packages/store/models'
import { type Deposit } from '@/packages/deposits/model'
import { type Operations, type Reconciliation } from '@/packages/operations/models'

type Overlay =
  'directory' | 'source' | 'product' | { p: Product } | { d: Deposit; approve: boolean } | null
type OperatorProps = { path: string; role: Role; memberId: string; refresh: () => Promise<void> }
export function OperatorPanel(props: OperatorProps) {
  const { path, role, memberId } = props
  const [revision, update] = useState(0)
  const visible = operatorTabs.filter((t) => permitted(role, t.path))
  const tab = visible.find((t) => t.path === path)?.path ?? visible[0].path
  const customer = new URLSearchParams(location.hash.split('?')[1]).get('customer') ?? ''
  function content() {
    switch (tab) {
      case 'ops/reconcile':
        return <Reconcile refresh={props.refresh} />
      case 'ops/orders':
        return (
          <Panel title="订单查询">
            <OrderSearch key={customer} operator initial={customer} />
          </Panel>
        )
      case 'ops/inbox':
        return <Inbox memberId={memberId} />
      case 'ops/metrics':
        return <Metrics />
      case 'ops/customers':
        return <Customers admin={role === 'admin'} />
      case 'ops/costs':
        return <Costs />
      case 'ops/audit':
        return <Audit />
      case 'ops/demand':
        return <Demand />
      case 'ops/staff':
        return <TeamPanel memberId={memberId} />
      default:
        return <Management {...props} path={tab} />
    }
  }
  return (
    <div className="space-y-5">
      <Title
        title="运营管理"
        action={
          <button className="btn btn-outline" onClick={() => update((n) => n + 1)}>
            <RefreshCw />
            刷新
          </button>
        }
      />
      <nav aria-label="运营栏目" className="flex flex-wrap gap-x-5 border-b">
        {visible.map(({ path, label }) => (
          <button
            key={path}
            aria-pressed={path === tab}
            className="vbg-custom-tab"
            onClick={() => {
              location.hash = path
            }}
          >
            {label}
          </button>
        ))}
      </nav>
      <div key={tab + revision}>{content()}</div>
    </div>
  )
}
function Management({ path: tab, memberId, refresh }: OperatorProps) {
  const [modal, set] = useState<Overlay>(null)
  const [reviewed, viewHistory] = useState(false)
  const [revision, update] = useState(0)
  const initial = new URLSearchParams(location.hash.split('?')[1]).get('slug') ?? ''
  const [account, load] = useState<Operations>()
  const [sourceId, selectSource] = useState('')
  const [notice, tell] = useState(''),
    [error, warn] = useState('')
  const generation = useRef(0)
  const reload = useCallback(async () => {
    const id = ++generation.current
    warn('')
    try {
      const ops = await api<Operations>('/api/ops')
      if (id !== generation.current) return
      load(ops)
      update(id)
    } catch (e) {
      if (id === generation.current) warn(describe(e))
    }
  }, [])
  useEffect(() => {
    set(null)
    tell('')
    void reload()
  }, [reload, tab])
  async function done(message: string) {
    set(null)
    tell(message)
    await Promise.all([reload(), refresh()])
  }
  const close = () => set(null)
  if (!account)
    return (
      <div>
        <Feedback error={error} />
        {error ? (
          <button className="btn btn-primary" onClick={() => void reload()}>
            重新加载
          </button>
        ) : (
          <p role="status">加载运营数据…</p>
        )}
      </div>
    )
  const { settings, canActivate, hosts, sources, products } = account
  const chosen = sources.find((s) => s.id === sourceId) ?? sources[0]
  const fixedPrice = chosen?.directoryId && chosen.currency === directoryOffer.currency
  const choices = units(settings.currency)
  const testReview = modal && typeof modal === 'object' && 'd' in modal && modal.d.currency === 'TST'
  return (
    <div className="space-y-5">
      <Feedback error={error} />
      {!!notice && (
        <p role="status" className="rounded-lg bg-subtle p-3 text-sm text-ink">
          {notice}
        </p>
      )}
      {tab === 'ops' && (
        <Panel
          title="充值申请"
          action={
            <div className="flex flex-wrap gap-2 text-sm">
              <button
                className="btn btn-outline btn-sm"
                aria-pressed={!reviewed}
                onClick={() => viewHistory(false)}
              >
                待审 {account.pending}
              </button>
              <button
                className="btn btn-outline btn-sm"
                aria-pressed={reviewed}
                onClick={() => viewHistory(true)}
              >
                已审核
              </button>
            </div>
          }
        >
          {!reviewed && account.overdue > 0 && (
            <p role="status" className="mx-5 mb-4 rounded-lg bg-warning p-3 text-sm text-warning">
              {account.overdue} 笔申请已等待超过 24 小时
            </p>
          )}
          <Paged
            key={String(reviewed) + revision}
            first={reviewed ? account.reviews.reviewed : account.reviews.pending}
            load={(after) => api('/api/ops/reviews', { pending: !reviewed, after })}
          >
            {(payments) =>
              payments.length ? (
                <Table head={['申请时间', '客户与转账附言', '申请金额', '状态', '审核 / 流水号']}>
                  {payments.map((d) => (
                    <tr key={d.id}>
                      <td>{when(d.created_at)}</td>
                      <td>
                        {d.email}
                        <br />
                        <code>{d.id}</code>
                      </td>
                      <td>{amount(d.amount, d.currency)}</td>
                      <td>
                        <State state={d.state} />
                      </td>
                      <td>
                        {d.state === 'pending' && d.currency !== 'TST' && d.user_id === memberId ? (
                          '需由其他运营人员审核'
                        ) : d.state === 'pending' ? (
                          <div className="flex gap-2">
                            <button
                              className="btn btn-primary btn-sm"
                              disabled={d.currency !== 'TST' && !canActivate}
                              onClick={() => set({ d, approve: true })}
                            >
                              {d.currency === 'TST' ? '发放测试点' : '核实到账'}
                            </button>
                            <button
                              className="btn btn-outline btn-sm"
                              onClick={() => set({ d, approve: false })}
                            >
                              驳回
                            </button>
                          </div>
                        ) : (
                          <>
                            <p>{d.reference || d.note}</p>
                            <p className="text-xs text-muted">
                              {d.reviewer_email} · {d.reviewed_at && when(d.reviewed_at)}
                            </p>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty>{reviewed ? '暂无审核记录' : '暂无待审申请'}</Empty>
              )
            }
          </Paged>
        </Panel>
      )}
      {tab === 'ops/products' && (
        <>
          <TrialControls
            initial={initial}
            refresh={revision}
            onDone={done}
            used={account.sponsored.used}
          />
          <Panel
            title="上游数据源"
            action={
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-outline" onClick={() => set('directory')}>
                  数据产品
                </button>
                <button className="btn btn-primary" onClick={() => set('source')}>
                  <Plus />
                  添加数据源
                </button>
              </div>
            }
          >
            {sources.length ? (
              <Table head={['名称', '地址', '授权方式', '结果字段', '币种', '署名']}>
                {sources.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="max-w-xs truncate" title={s.url}>
                      {s.url ? s.method + ' ' + s.url : s.directoryId}
                    </td>
                    <td>{s.directoryId ? '数据产品' : (s.header ?? '公开')}</td>
                    <td>{s.field}</td>
                    <td>{currencyName(s.currency)}</td>
                    <td>{s.attribution}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>先添加一个 HTTPS JSON 数据源。</Empty>
            )}
          </Panel>
          <Panel
            title="API 商品"
            action={
              <button
                className="btn btn-primary"
                disabled={!sources.length}
                onClick={() => set('product')}
              >
                <Plus />
                创建商品
              </button>
            }
          >
            {products.length ? (
              <Table head={['名称', '路径', '来源', '单价', '状态', '操作']}>
                {products.map((p) => (
                  <tr key={p.slug}>
                    <td>{p.title}</td>
                    <td>
                      <code>/v1/{p.slug}</code>
                    </td>
                    <td>{p.source}</td>
                    <td>{amount(p.price, p.currency)}</td>
                    <td>{p.published ? '已发布' : '未发布'}</td>
                    <td>
                      <button className="btn btn-outline btn-sm" onClick={() => set({ p })}>
                        {p.published ? '下架' : '发布'}
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>选择数据源并设置一个固定的单次成功调用价格。</Empty>
            )}
          </Panel>
        </>
      )}
      {tab === 'ops/settings' && (
        <Panel title="正式收款">
          <Form
            key={JSON.stringify(settings)}
            className="max-w-xl px-5 pb-6"
            caption="保存设置"
            submit={async (f) => {
              await api('/api/ops/settings', {
                currency: settings.currency || str(f, 'currency'),
                instructions: str(f, 'instructions'),
                active: f.has('active'),
              })
              await done('已保存收款设置。')
            }}
          >
            <Field title="结算币种" hint="首次保存后币种锁定。测试点单独记账。">
              <select
                name="currency"
                required
                disabled={!!settings.currency}
                defaultValue={settings.currency ?? ''}
              >
                <option value="">请选择正式币种</option>
                {['HKD', 'USD', 'CNY', 'EUR', 'GBP', 'SGD'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </Field>
            <Field title="收款说明" hint="将向已登录的客户显示。不要填写密码或密钥。">
              <textarea
                name="instructions"
                maxLength={800}
                minLength={4}
                required
                rows={4}
                defaultValue={settings.instructions ?? ''}
              />
            </Field>
            {!settings.currency && (
              <label className="check">
                <input type="checkbox" required />
                我已确认币种，理解首次保存后无法修改。
              </label>
            )}
            <label className="check">
              <input
                type="checkbox"
                name="active"
                disabled={!canActivate}
                defaultChecked={canActivate && !!settings.active}
              />
              向客户开放正式商品和人工转账
            </label>
            {!canActivate && (
              <p className="guide">
                当前仅开放试用。确认 Workers Paid 已生效并部署正式配置后，才能开启收款。
              </p>
            )}
          </Form>
        </Panel>
      )}
      {modal === 'directory' && (
        <DirectorySources currency={settings.currency} close={close} done={done} hosts={hosts} />
      )}
      {modal === 'source' && (
        <Modal
          wide
          title="添加上游数据源"
          description={
            'HTTPS GET 传查询参数，POST 传 JSON 对象。允许的域名为 ' + hosts.join('、') + '。'
          }
          onClose={close}
        >
          <Form
            caption="保存数据源"
            submit={async (f) => {
              const key = str(f, 'credential'),
                header = str(f, 'header')
              if (!!key !== !!header) throw new Error('请同时填写授权方式与密钥。')
              await api('/api/ops/sources', {
                name: str(f, 'name'),
                url: str(f, 'url'),
                method: str(f, 'method'),
                parameter: str(f, 'parameter') || undefined,
                field: str(f, 'field'),
                attribution: str(f, 'attribution'),
                currency: str(f, 'currency'),
                auth: key ? { header, key } : undefined,
              })
              await done('数据源已保存，可以创建商品。')
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field title="数据源名称" name="name" maxLength={70} />
              <Field title="币种">
                <select name="currency">
                  {choices.map((v) => (
                    <option value={v} key={v}>
                      {currencyName(v)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field title="上游请求方式">
              <select name="method">
                <option>GET</option>
                <option>POST</option>
              </select>
            </Field>
            <Field
              title="上游 URL"
              name="url"
              type="url"
              placeholder="https://"
              maxLength={700}
              hint="仅填写公开地址与固定参数，不得含密钥。"
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                title="必需的顶层结果字段"
                name="field"
                placeholder="data"
                maxLength={50}
                hint="顶层数组可填索引，例如 1。"
              />
              <Field
                title="可变参数名（可选）"
                name="parameter"
                required={false}
                maxLength={40}
                hint="留空时 GET 不追加参数，POST 发送 {}。"
              />
              <Field title="授权方式">
                <select name="header">
                  <option value="">公开接口</option>
                  <option>Bearer</option>
                  <option>X-API-Key</option>
                </select>
              </Field>
              <Field
                title="上游密钥（仅正式源）"
                name="credential"
                type="password"
                required={false}
                autoComplete="off"
                maxLength={512}
              />
            </div>
            <Field title="来源署名和许可信息" name="attribution" maxLength={160} />
          </Form>
        </Modal>
      )}
      {modal === 'product' && (
        <Modal
          title="创建 API 商品"
          description="新商品默认不公开。单价和来源锁定，如需调整，请下架并创建新路径。"
          onClose={close}
        >
          <Form
            caption="保存为草稿"
            submit={async (f) => {
              await api('/api/ops/products', {
                title: str(f, 'title'),
                description: str(f, 'description'),
                sourceId: str(f, 'sourceId'),
                slug: str(f, 'slug'),
                price: fixedPrice
                  ? directoryOffer.price
                  : minor(str(f, 'price'), chosen.currency, 'price'),
              })
              await done('商品草稿已保存。')
            }}
          >
            <Field title="上游数据源">
              <select name="sourceId" value={chosen?.id} onChange={(e) => selectSource(e.target.value)}>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {currencyName(s.currency)}
                  </option>
                ))}
              </select>
            </Field>
            <Field title="商品名称" name="title" maxLength={70} />
            <Field title="描述" name="description" maxLength={260} />
            <Field
              title="路径 /v1/ 后的部分"
              name="slug"
              placeholder="world-data"
              pattern="[a-z][a-z0-9\-]{1,47}"
            />
            {fixedPrice ? (
              <p className="guide">
                每次成功调用单价 · {amount(directoryOffer.price, directoryOffer.currency)}
              </p>
            ) : (
              <Money title="每次成功调用单价" name="price" placeholder="0.01" />
            )}
          </Form>
        </Modal>
      )}
      {modal && typeof modal === 'object' && 'p' in modal && (
        <Modal
          confirm
          title={(modal.p.published ? '下架' : '发布') + '商品？'}
          description={modal.p.title + ' · ' + amount(modal.p.price, modal.p.currency) + ' / 次'}
          onClose={close}
        >
          <Form
            caption={modal.p.published ? '确认下架' : '确认发布'}
            submit={async (f) => {
              await api('/api/ops/products/' + modal.p.slug, {
                published: !modal.p.published,
                rightsConfirmed: f.has('rights'),
                reason: str(f, 'reason') || undefined,
              })
              await done(modal.p.published ? '已下架。' : '已发布。付费接口需启用收款后才能调用。')
            }}
          >
            <Field title="变更原因（可选）" name="reason" required={false} maxLength={160} />
            {!modal.p.published && (
              <label className="check">
                <input required type="checkbox" name="rights" />
                我已核对数据源许可、用途和署名。
              </label>
            )}
          </Form>
        </Modal>
      )}
      {modal && typeof modal === 'object' && 'd' in modal && (
        <Modal
          confirm
          title={modal.approve ? (testReview ? '发放测试点' : '核实到账') : '驳回申请'}
          description={modal.d.email + ' · ' + amount(modal.d.amount, modal.d.currency)}
          onClose={close}
        >
          <Form
            caption={modal.approve ? (testReview ? '确认发放' : '确认入账') : '确认驳回'}
            destructive={!modal.approve}
            submit={async (f) => {
              await api(
                '/api/ops/payments/' + modal.d.id,
                modal.approve
                  ? {
                      state: 'approved',
                      amount: minor(str(f, 'amount'), modal.d.currency, 'payment'),
                      currency: modal.d.currency,
                      reference: str(f, 'reference'),
                    }
                  : { state: 'rejected', note: str(f, 'note') },
              )
              await done(
                modal.approve ? (testReview ? '测试点已发放。' : '款项已入账。') : '申请已驳回。',
              )
            }}
          >
            <p className="text-sm break-all">
              {testReview ? '测试点申请编号' : '转账附言'} · {modal.d.id}
            </p>
            {modal.approve ? (
              <>
                <Money
                  title={
                    testReview
                      ? '核实发放数量 · 测试点'
                      : '核实到账金额 · ' + currencyName(modal.d.currency)
                  }
                />
                <Field
                  title={testReview ? '测试流水号' : '到账流水号'}
                  name="reference"
                  minLength={6}
                  maxLength={64}
                  hint={
                    (testReview ? '填写唯一的模拟编号' : '使用银行的唯一流水号') +
                    '，支持字母、数字、连字符和下划线。'
                  }
                />
                <label className="check">
                  <input type="checkbox" required />
                  {testReview ? '我已核对客户账号和测试点数量。' : '我已核实到账记录、附言和金额。'}
                </label>
              </>
            ) : (
              <Field title="驳回原因（客户可见）" name="note" maxLength={160} />
            )}
          </Form>
        </Modal>
      )}
    </div>
  )
}

function DirectorySources({
  currency,
  hosts,
  close,
  done,
}: {
  currency: string | null
  hosts: string[]
  close: () => void
  done: (s: string) => Promise<void>
}) {
  const [group, setGroup] = useState('tools')
  const [items, load] = useState<DirectoryItem[]>()
  const [query, search] = useState('')
  const [selected, choose] = useState('')
  const [error, warn] = useState('')
  useEffect(() => {
    let current = true
    api<DirectoryItem[]>('/api/ops/directory/' + group)
      .then((data) => {
        if (current) load(data)
      })
      .catch((e) => {
        if (current) warn(describe(e))
      })
    return () => {
      current = false
    }
  }, [group])
  const matches = items?.filter((i) =>
    (i.name + ' ' + i.id).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const item = matches?.find((i) => i.id === selected) ?? matches?.[0]
  return (
    <Modal
      wide
      title="数据产品目录"
      description="从目录添加付费数据源后，请设置单价并确认数据授权。浏览目录不会发起采集。"
      onClose={close}
    >
      <Form
        caption="添加正式数据源"
        disabled={!item || !currency}
        submit={async (f) => {
          if (!item || !currency) return
          await api('/api/ops/sources', {
            group,
            directoryId: item.id,
            currency,
            target: str(f, 'target') || undefined,
          })
          await done('已添加 ' + item.name + '，可以创建商品。')
        }}
      >
        <Field title="产品类型">
          <select
            value={group}
            onChange={(e) => {
              setGroup(e.target.value)
              search('')
              choose('')
              load(undefined)
              warn('')
            }}
          >
            <option value="tools">搜索与网页</option>
            <option value="scrapers">预置采集器</option>
          </select>
        </Field>
        <Field
          title="筛选产品"
          placeholder="名称、采集方式或产品 ID"
          value={query}
          onChange={(e) => search(e.target.value)}
          required={false}
        />
        {error ? (
          <Feedback error={error} />
        ) : !matches ? (
          <p role="status">正在获取目录…</p>
        ) : !item ? (
          <Empty>没有符合条件的产品。</Empty>
        ) : (
          <>
            <Field title={'选择产品（' + matches.length + '）'} hint={item.id}>
              <select value={item.id} onChange={(e) => choose(e.target.value)}>
                {matches.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
              </select>
            </Field>
            {item.id === 'web' ? (
              <Field
                name="target"
                title="固定网页 HTTPS 地址"
                type="url"
                maxLength={700}
                hint={'仅限 ' + hosts.join('、')}
              />
            ) : (
              <p className="guide">
                参数为 {item.parameter}。
                {group === 'scrapers'
                  ? '传单条采集输入的 JSON 字符串，网址限采集器域名。'
                  : '请在商品描述中说明所需的搜索条件。'}
              </p>
            )}
          </>
        )}
        <p className="guide">
          {currency ? '正式币种为 ' + currency + '。' : '尚未设置正式币种，可先浏览目录。'}{' '}
          发布前请核对数据源的调用权限和计费规则。
        </p>
      </Form>
    </Modal>
  )
}

function Reconcile({ refresh }: Pick<OperatorProps, 'refresh'>) {
  const path = '/api/ops/reconcile'
  const { data: audit, status, reload } = useRecords<Reconciliation>(path)
  const [notice, tell] = useState('')
  if (!audit) return status
  return (
    <div className="space-y-5">
      {notice && (
        <p className="text-sm text-ink" role="status">
          {notice}
        </p>
      )}
      <div
        className={
          'flex items-center gap-3 rounded-lg p-4 ' +
          (audit.ok ? 'bg-subtle text-ink' : 'bg-warning text-warning')
        }
      >
        {audit.ok ? <ShieldCheck /> : <TriangleAlert />}
        <div>
          <h2 className="font-medium">{audit.ok ? '账目一致' : '发现对账差异'}</h2>
          <p className="mt-1 text-sm">
            已入账金额应等于成功扣款、可用余额和冻结额之和。系统还会逐笔核对账本记录。
          </p>
        </div>
      </div>
      <Panel title="按币种汇总">
        {audit.totals.length ? (
          <Table head={['币种', '入账', '扣款', '余额', '冻结', '差额', '成功 / 调用', '已退回']}>
            {audit.totals.map((v) => (
              <tr key={v.currency}>
                <td>{currencyName(v.currency)}</td>
                {[v.funded, v.charged, v.available, v.held, v.difference].map((n, i) => (
                  <td key={i}>{amount(n, v.currency)}</td>
                ))}
                <td>
                  {v.successes} / {v.requests}
                </td>
                <td>{v.released}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>还没有入账记录</Empty>
        )}
      </Panel>
      {!!audit.issues.length && (
        <Panel title="差异记录">
          <Paged
            first={{ items: audit.issues, next: audit.next }}
            load={(after) => api(path, { kind: 'issues', after })}
          >
            {(rows) => (
              <Table head={['原因', '客户', '编号', '币种']}>
                {rows.map((v) => (
                  <tr key={v.id}>
                    <td>{v.reason}</td>
                    <td>{v.user_id}</td>
                    <td>{v.event_id}</td>
                    <td>{v.currency}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Paged>
        </Panel>
      )}
      <Panel
        title="冻结中的请求"
        action={
          <Form
            caption="释放过期冻结"
            submit={async () => {
              const result = await api<{ released: number }>('/api/ops/recover', {})
              tell('已释放 ' + result.released + ' 笔超时冻结。')
              reload()
              await refresh()
            }}
          />
        }
      >
        {audit.holds.items.length ? (
          <Paged first={audit.holds} load={(after) => api(path, { kind: 'holds', after })}>
            {(holds) => (
              <Table head={['请求时间', '编号', '商品', '金额']}>
                {holds.map((h) => (
                  <tr key={h.id}>
                    <td>{when(h.created_at)}</td>
                    <td>
                      <a className="text-ink underline" href={orderUrl(h.id, true)}>
                        {h.id}
                      </a>
                    </td>
                    <td>{h.slug}</td>
                    <td>{amount(h.price, h.currency)}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Paged>
        ) : (
          <Empty>暂无冻结金额。只会释放超过 120 秒的请求。</Empty>
        )}
      </Panel>
    </div>
  )
}
