import { directoryOffer, scale } from '../../shared/billing'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CloudSun,
  Database,
  Globe2,
  Clock3,
  Repeat2,
  ReceiptText,
  Search,
  Terminal,
  Users,
  Check,
  KeyRound,
} from 'lucide-react'
import { CopyValue, Empty, Field, Form, Modal, Title } from '@/components/shared'
import { amount, api, ServerError, str, type DirectoryItem, type Product, type Profile } from '@/lib/api'

export type Actions = {
  profile: Profile | null
  products: Product[]
  start: () => void
  refresh: () => Promise<void>
}
function SymbolMark({ product: p }: { product: Entry }) {
  const slug = 'slug' in p ? p.slug : ''
  const [Icon, style] = slug.includes('quake')
    ? ([Activity, 'bg-teal-50 text-teal-700'] as const)
    : slug.includes('population')
      ? ([Users, 'bg-sky-50 text-sky-700'] as const)
      : slug.includes('weather')
        ? ([CloudSun, 'bg-amber-50 text-amber-700'] as const)
        : ([Database, 'bg-slate-100 text-teal-700'] as const)
  return (
    <div className={'grid size-12 place-items-center rounded-xl ' + style}>
      <Icon className="size-6" strokeWidth={1.8} />
    </div>
  )
}
const groups = ['全部', '可调用', '搜索与网页', '采集器', '数据集'] as const
type Group = (typeof groups)[number]
const pageSize = 12

function category(id?: string | null): Group {
  if (!id) return '可调用'
  if (id.startsWith('scrape:')) return '采集器'
  return id.includes(':') ? '数据集' : '搜索与网页'
}

const inputs: Record<string, string> = {
  geo: '输入两位大写地区代码，查看当地热门搜索趋势。',
  fid: '输入 Google 地点标识符 fid，查询该地点的评论。',
  query: '用自然语言描述查询条件，匹配一条记录。此功能需额外开通 Beta 权限。',
  q: '输入关键词，获取搜索结果。',
}
function preview({ id, name, parameter }: DirectoryItem) {
  const [kind, , mode, domain] = id.split(':')
  let title = name
  let description = parameter ? inputs[parameter] : '读取预先指定的网页，提取 Markdown 正文。'
  if (kind === 'scrape') {
    const method =
      mode === 'collect_by_url'
        ? '按网址采集'
        : '按条件发现 · ' + mode.replace('discover_by_', '').replaceAll('_', ' ')
    title = name.split(' · ')[0] + ' · ' + method
    description = '从 ' + domain + ' 采集结构化数据。'
  } else if (kind === 'search' || kind === 'filter') {
    description =
      kind === 'search'
        ? '按字段条件同步搜索，返回一条匹配记录。'
        : '提交字段筛选条件，从数据集中提取一条匹配记录。'
  }
  return {
    ...directoryOffer,
    directoryId: id,
    title,
    description,
    parameter,
    source: 'DataSite · ' + category(id),
    name,
  }
}
type Preview = ReturnType<typeof preview>
type Entry = Product | Preview

let snapshot: Promise<Preview[]> | undefined
function loadDirectory() {
  return (snapshot ??= api<DirectoryItem[]>('/directory.json')
    .then((items) => items.map(preview))
    .catch((error) => {
      snapshot = undefined
      throw error
    }))
}

export function Catalog({ products, profile, start, refresh }: Actions) {
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<Entry | null>(null),
    [group, setGroup] = useState<Group>('全部'),
    [page, setPage] = useState(1),
    [directory, setDirectory] = useState<Preview[] | null>(null),
    [failed, setFailed] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (!failed) loadDirectory().then(setDirectory, () => setFailed(true))
  }, [failed])
  const entries = useMemo(() => {
    const active = new Set(products.map((p) => p.directoryId))
    return [...products, ...(directory ?? []).filter((p) => !active.has(p.directoryId))]
  }, [products, directory])
  const search = query.trim().toLowerCase()
  const matches = search
    ? entries.filter((p) =>
        [
          p.title,
          p.source,
          p.description,
          p.directoryId,
          ...('slug' in p ? [p.slug, p.attribution] : [p.name]),
        ].some((v) => v?.toLowerCase().includes(search)),
      )
    : entries
  function filter(g: Group) {
    if (g === '全部') return matches
    return matches.filter((p) => (g === '可调用' ? 'slug' in p : category(p.directoryId) === g))
  }
  const list = filter(group)
  const pages = Math.ceil(list.length / pageSize)
  const current = Math.min(page, pages || 1)
  function jump(n: number) {
    setPage(n)
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'start' })
  }
  return (
    <>
      <section className="relative isolate overflow-hidden rounded-2xl bg-teal-950 text-white">
        <img
          src="/network.svg"
          alt=""
          className="pointer-events-none absolute top-0 -right-48 -z-10 h-full max-w-none opacity-20 sm:-right-52 sm:opacity-40 md:-right-32 lg:-right-10 lg:opacity-90 xl:right-0"
        />
        <div className="px-5 py-8 sm:px-10 sm:py-11 lg:px-14 lg:py-12">
          <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-teal-100 sm:text-sm">
            <span className="inline-flex items-center gap-1.5">
              <Globe2 className="size-4" /> {products.length} 个可调用 API
            </span>
            {directory && (
              <span className="border-l border-teal-600 pl-3">
                {(entries.length - products.length).toLocaleString('en-US')} 项仅展示
              </span>
            )}
          </div>
          <h1 className="text-[1.65rem] leading-tight font-semibold sm:text-4xl lg:text-5xl">
            <span className="inline-block">一把密钥，</span>
            <span className="inline-block">接入多个数据源</span>
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-teal-50 sm:text-base">
            使用 GET 或 POST 查询数据，在控制台逐笔核对请求状态和扣费。
          </p>
          <ul className="mt-5 flex flex-wrap gap-x-6 gap-y-2.5 text-sm font-medium text-white sm:text-base">
            <li className="flex items-center gap-2">
              <ReceiptText className="size-4 text-teal-200" />
              成功后计费
            </li>
            <li className="flex items-center gap-2">
              <Repeat2 className="size-4 text-teal-200" />
              同号重试不重复扣费
            </li>
            <li className="flex items-center gap-2">
              <Clock3 className="size-4 text-teal-200" />
              成功结果 24 小时内可重取
            </li>
          </ul>
          <div className="mt-7 flex flex-wrap items-center gap-2">
            <button
              onClick={start}
              className="btn btn-lg bg-teal-200 font-semibold text-teal-950 hover:bg-teal-100"
            >
              {profile ? '进入控制台' : '免费试用'}
              <ArrowRight />
            </button>
            <a href="#docs" className="btn btn-lg text-teal-50 hover:bg-teal-900 hover:text-white">
              <BookOpen />
              开发文档
            </a>
          </div>
        </div>
      </section>
      <section className="mt-9 sm:mt-11">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 ref={heading} tabIndex={-1} className="scroll-mt-6 text-xl font-semibold sm:text-2xl">
              API 目录
            </h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-sm text-slate-600">
              {list.length}
            </span>
          </div>
          <label className="relative w-full sm:w-72">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" />
            <input
              aria-label="搜索接口或数据源"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(1)
              }}
              placeholder="搜索接口或数据源"
              className="input h-10 rounded-lg bg-white pl-9"
            />
          </label>
        </div>
        <div role="group" aria-label="筛选产品" className="mb-5 flex flex-wrap gap-2">
          {groups.map((g) => (
            <button
              key={g}
              aria-pressed={group === g}
              onClick={() => {
                setGroup(g)
                setPage(1)
              }}
              className="btn btn-sm border bg-white text-slate-600 hover:border-teal-600 aria-pressed:border-teal-900 aria-pressed:bg-teal-900 aria-pressed:text-white"
            >
              {g} <span className="text-xs opacity-80">{filter(g).length}</span>
            </button>
          ))}
        </div>
        {failed ? (
          <p role="alert" className="mb-4 text-sm">
            产品目录加载失败。
            <button className="btn btn-link" onClick={() => setFailed(false)}>
              重试
            </button>
          </p>
        ) : !directory ? (
          <p role="status">正在加载产品目录…</p>
        ) : (
          <p className="mb-4 text-sm text-slate-600">
            同一数据源可包含多种采集方式和查询操作。标有「仅展示」的产品暂未开放调用。
          </p>
        )}
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.slice((current - 1) * pageSize, current * pageSize).map((p) => (
            <article
              key={'slug' in p ? 'product:' + p.slug : p.directoryId}
              className="group relative flex min-w-0 flex-col wrap-anywhere rounded-xl border bg-white p-5 hover:border-teal-600 hover:shadow-sm sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <SymbolMark product={p} />
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600">
                  {'slug' in p ? (p.currency === 'TST' ? '测试 · JSON' : '正式 · JSON') : '仅展示'}
                </span>
              </div>
              <h3 className="mt-5 text-lg font-semibold">
                <button
                  className="text-left after:absolute after:inset-0 after:rounded-xl group-hover:text-teal-800"
                  onClick={() => setSelected(p)}
                >
                  {p.title}
                </button>
              </h3>
              <p className="mt-1 text-sm text-slate-500">{p.source}</p>
              <p className="mt-4 grow text-sm leading-6 text-slate-600">{p.description}</p>
              <div className="mt-6 flex items-center justify-between gap-3 border-t pt-4 text-sm">
                <span className="font-medium">
                  {amount(p.price, p.currency)} <span className="font-normal text-slate-500">/ 次</span>
                </span>
                <span className="flex items-center gap-1 font-medium text-teal-700">
                  {'slug' in p ? '查看接口' : '查看详情'} <ArrowUpRight className="size-4" />
                </span>
              </div>
            </article>
          ))}
        </div>
        {pages > 1 && (
          <nav aria-label="目录分页" className="mt-6 flex items-center justify-center gap-2 text-sm">
            <button
              className="btn btn-outline btn-sm"
              disabled={current === 1}
              onClick={() => jump(current - 1)}
            >
              上一页
            </button>
            <select
              aria-label="选择页码"
              className="w-auto px-2 py-1"
              value={current}
              onChange={(e) => jump(Number(e.target.value))}
            >
              {Array.from({ length: pages }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1} / {pages}
                </option>
              ))}
            </select>
            <button
              className="btn btn-outline btn-sm"
              disabled={current === pages}
              onClick={() => jump(current + 1)}
            >
              下一页
            </button>
          </nav>
        )}
        {list.length === 0 && directory && (
          <Empty>
            {query ? (
              <>
                <span>未找到匹配的接口</span>
                <button className="btn btn-outline" onClick={() => setQuery('')}>
                  清除搜索
                </button>
              </>
            ) : (
              '暂无已发布的接口'
            )}
          </Empty>
        )}
      </section>
      {selected && !('slug' in selected) && (
        <Modal title={selected.title} description={selected.source} onClose={() => setSelected(null)}>
          <div className="guide space-y-4 wrap-anywhere">
            <p>{selected.description}</p>
            {selected.parameter === 'input' && (
              <p>
                按采集方式提供一个 JSON 对象。网址限对应域名或其子域名下的 HTTPS
                地址，每次最多返回一条记录。
              </p>
            )}
            {selected.parameter === 'filter' && (
              <p>筛选条件包含字段名 name、运算符 operator 和比较值 value。</p>
            )}
            <p>
              输入参数 · <code>{selected.parameter ?? '无'}</code>
            </p>
            <p>
              产品标识
              <br />
              <code>{selected.directoryId}</code>
            </p>
            <p className="rounded-lg bg-slate-50 p-3">
              每次成功调用 {amount(selected.price, selected.currency)}。暂未开放调用，浏览详情不会扣费。
            </p>
          </div>
        </Modal>
      )}
      {selected && 'slug' in selected && (
        <TryApi
          key={profile?.member.id}
          product={selected}
          close={() => setSelected(null)}
          start={start}
          profile={profile}
          refresh={refresh}
        />
      )}
    </>
  )
}

function Snippet({ p, method, change }: { p: Product; method: string; change: (m: string) => void }) {
  const examples: Record<string, string> = {
    filter: JSON.stringify({ name: 'name', operator: 'includes', value: 'Acme' }),
    input: JSON.stringify({ url: 'https://example.com/item' }),
    geo: 'US',
    fid: '0x808fba02425dad8f:0x6c296c66619367e0',
  }
  const value = p.directoryId ? (examples[p.parameter ?? ''] ?? '香港咖啡') : 'example'
  const code = [
    'REQUEST_ID=$(uuidgen)',
    'curl -X ' + method + ' ' + location.origin + '/v1/' + p.slug,
    '  -H "Authorization: Bearer $DATASITE_KEY"',
    '  -H "Idempotency-Key: $REQUEST_ID"',
    ...(method === 'POST'
      ? [
          '  -H "Content-Type: application/json"',
          "  -d '" + JSON.stringify(p.parameter ? { value } : {}) + "'",
        ]
      : p.parameter
        ? ["  -G --data-urlencode 'value=" + value + "'"]
        : []),
  ]
  const command = code[0] + '\n' + code.slice(1).join(' \\' + '\n')
  return (
    <div className="overflow-hidden rounded-xl bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-700 px-4 py-2">
        <div className="flex items-center gap-2 font-mono text-xs">
          <Terminal className="size-4 text-teal-200" />
          cURL
          {['GET', 'POST'].map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={m === method}
              className={m === method ? 'rounded bg-teal-800 p-1' : 'p-1 text-slate-300'}
              onClick={() => change(m)}
            >
              {m}
            </button>
          ))}
        </div>
        <CopyValue label="复制命令" value={command} />
      </div>
      <pre className="p-4 text-teal-100">{command}</pre>
    </div>
  )
}
function resultPath(field: string) {
  if (/^[a-zA-Z_]\w*$/.test(field)) return 'data.' + field
  if (/^(0|[1-9]\d*)$/.test(field)) return 'data[' + field + ']'
  return 'data[' + JSON.stringify(field) + ']'
}

function TryApi({
  product: p,
  close,
  profile,
  start,
  refresh,
}: {
  product: Product
  close: () => void
  profile: Profile | null
  start: () => void
  refresh: () => Promise<void>
}) {
  const [result, setResult] = useState<unknown>()
  const [method, change] = useState('POST')
  const official = p.official
  const marker = 'datasite:pending:' + profile?.member.id + ':' + p.slug
  const [pending, remember] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(marker)
    } catch {
      return null
    }
  })
  function clear(nonce: string) {
    if (sessionStorage.getItem(marker) === nonce) sessionStorage.removeItem(marker)
    remember(null)
  }
  async function submit(form: FormData) {
    setResult(null)
    const nonce = pending ?? crypto.randomUUID()
    try {
      sessionStorage.setItem(marker, nonce)
    } catch {
      throw new Error('浏览器无法保留请求编号。请启用会话存储，或使用上方命令调用。')
    }
    try {
      const value = str(form, 'value')
      const query = method === 'GET' && p.parameter ? '?' + new URLSearchParams({ value }) : ''
      const body = method === 'GET' ? undefined : p.parameter ? { value } : {}
      const data = await api('/v1/' + p.slug + query, body, method, {
        Authorization: 'Bearer ' + str(form, 'key'),
        'Idempotency-Key': nonce,
      })
      setResult(data)
      clear(nonce)
      void refresh()
    } catch (e) {
      const definitive =
        e instanceof ServerError &&
        ['upstream_failed', 'upstream_timeout', 'expired_hold', 'result_expired'].includes(e.code)
      const limited = e instanceof ServerError && e.status === 429
      const rejected = e instanceof ServerError && e.status < 500 && !limited && e.code !== 'in_progress'
      if (definitive || (!pending && rejected)) clear(nonce)
      else remember(nonce)
      if (!rejected && !limited) void refresh()
      throw e
    }
  }
  const hasKey = profile?.keys.some((k) => !k.revoked_at && k.currency === p.currency)
  return (
    <Modal wide onClose={close} title={p.title} description={p.description}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded bg-teal-50 px-2 py-1 font-mono font-medium text-teal-800">
            GET / POST
          </span>
          <code className="break-all">/v1/{p.slug}</code>
          <span className="sm:ml-auto">{amount(p.price, p.currency)} / 次</span>
        </div>
        <div className="space-y-1 text-sm leading-6 text-slate-600">
          <p>来源 · {p.attribution}</p>
          {official && (
            <p>
              <a
                className="font-medium text-teal-800 underline underline-offset-4"
                href={official}
                target="_blank"
                rel="noreferrer"
              >
                免费查看官方 JSON（新窗口）
              </a>{' '}
              · 无需密钥。本站另提供格式检查、重取和对账。
              {p.slug === 'weather-alerts' ? ' 仅供统计分析，请以官方预警为准。' : ''}
            </p>
          )}
          <p>
            {p.parameter ? '用 value 传入 ' + p.parameter + '。' : 'GET 无需参数，POST 发送 {}。'}
            数据位于 <code>{resultPath(p.field)}</code>。
          </p>
        </div>
        <Snippet p={p} method={method} change={change} />
        {method === 'GET' && p.parameter && (
          <p className="guide">查询会出现在网址中。请用 POST 发送敏感参数。</p>
        )}
        {hasKey ? (
          <Form
            submit={submit}
            caption={pending ? '重试原请求' : '发送请求 · ' + amount(p.price, p.currency)}
          >
            <Field
              title="API 密钥"
              name="key"
              type="password"
              autoComplete="off"
              placeholder={p.currency === 'TST' ? 'ds_test_…' : 'ds_live_…'}
            />
            {p.parameter && (
              <Field
                name="value"
                title={'参数 · ' + p.parameter}
                maxLength={p.directoryId ? 4096 : 80}
                hint={
                  p.directoryId && ['input', 'filter'].includes(p.parameter)
                    ? '按商品描述输入单个 JSON 对象，示例字段需替换。'
                    : undefined
                }
              />
            )}
            {pending && (
              <div className="rounded-md bg-amber-50 p-3 text-sm leading-6 break-all text-amber-950">
                <p>
                  上次结果未确认。使用原密钥和参数重试，同一编号只扣一次。请求编号 <code>{pending}</code>
                </p>
                <button type="button" className="mt-2 underline" onClick={() => clear(pending)}>
                  我已核对账本，改用新编号（另行计费）
                </button>
              </div>
            )}
          </Form>
        ) : (
          <button
            className="btn btn-primary"
            onClick={() => {
              close()
              start()
            }}
          >
            <KeyRound />
            {profile ? '去控制台创建密钥' : '注册并试用'}
          </button>
        )}
        {!!result && (
          <div role="status">
            <div className="mb-2 flex items-center gap-1 text-sm text-teal-800">
              <Check className="size-4" />
              请求成功
              {profile?.trialFeedback && (
                <a href="#dashboard" onClick={close} className="ml-auto underline">
                  控制台 · 自愿价格调查
                </a>
              )}
            </div>
            <pre className="max-h-72 rounded-lg bg-slate-100 p-4" data-testid="result">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </Modal>
  )
}

export function Docs({ products, start, profile }: Actions) {
  const [slug, set] = useState('')
  const [method, change] = useState('POST')
  const item = products.find((p) => p.slug === slug) ?? products[0]
  return (
    <div className="mx-auto max-w-3xl">
      <Title title="开发文档" text="使用 HTTPS 发送 JSON。请在服务端保存你的 API 密钥。" />
      <div className="space-y-8 rounded-xl border bg-white p-6 sm:p-8">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">1. 准备密钥和余额</h2>
          <p className="guide">
            登录后在控制台领取一次性测试点，创建测试密钥。正式接口须使用同币种的正式密钥。把密钥保存为服务端环境变量{' '}
            <code>DATASITE_KEY</code>。登录密钥只用于登录。
          </p>
          <button className="btn btn-outline" onClick={start}>
            {profile ? '进入控制台' : '注册账号'}
            <ArrowRight />
          </button>
        </section>
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">2. 发送请求</h2>
          {item ? (
            <>
              <Field title="选择接口">
                <select value={item.slug} onChange={(e) => set(e.target.value)}>
                  {products.map((p) => (
                    <option key={p.slug} value={p.slug}>
                      {p.title} · {amount(p.price, p.currency)} / 次
                    </option>
                  ))}
                </select>
              </Field>
              <Snippet p={item} method={method} change={change} />
              <p className="guide">
                {item.parameter
                  ? '用 value 传入 ' +
                    item.parameter +
                    (item.directoryId ? '，按商品描述填写。' : '，最长 80 个字符。')
                  : 'GET 无需参数，POST 发送 {}。'}{' '}
                返回值含 <code>data</code>、来源 <code>source</code>、订单编号 <code>requestId</code>
                、币种 <code>currency</code> 和扣费 <code>charged</code>
                。金额为整数，每个货币单位分为 {scale(item.currency)} 份，例如 3 代表{' '}
                {amount(3, item.currency)}。
              </p>
            </>
          ) : (
            <Empty>暂无已发布接口</Empty>
          )}
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">3. 安全重试和对账</h2>
          <p className="guide">
            GET 和 POST 都会扣费，密钥只放在请求头。敏感查询请使用 POST。每个新请求使用唯一的{' '}
            <code>Idempotency-Key</code>，建议使用 UUID。网络中断、收到 429、503 或 409 in_progress
            时，保留原编号、参数和密钥，稍后只重跑 curl 部分。成功结果保留 24 小时，过期后返回
            410，同一编号不会再次扣费。
          </p>
          <ul className="guide space-y-2">
            {[
              '400 参数有误，检查 JSON 和请求编号。',
              '401 密钥无效或已撤销。402 表示可用余额不足。',
              '404 商品未发布或密钥币种不符。409 idempotency_conflict 表示请求编号已被其他操作占用。',
              '429 调用过于频繁，请稍后重试。502 表示上游失败，冻结金额已退回。',
            ].map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p className="guide">
            自定义数据源限制为 64 KiB、8 秒。目录数据源限制为 512 KiB、95 秒。中断的冻结记录超过 120
            秒后可由后台释放，自动任务每两分钟检查一次。可在控制台用原请求编号或订单编号核对明细。
          </p>
        </section>
      </div>
    </div>
  )
}
