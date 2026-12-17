import { categories, scraperTabs, scraperTab, shopLink, type Route } from '@/lib/navigation'
import { describeItem } from '../../shared/sponsorship'
import { directoryOffer, scale } from '../../shared/billing'
import { useEffect, useMemo, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  LayoutGrid,
  ChevronRight,
  ScanLine,
  Zap,
  CloudSun,
  Database,
  Globe2,
  Clock3,
  Repeat2,
  ReceiptText,
  Terminal,
  Users,
  Check,
  KeyRound,
} from 'lucide-react'
import { CopyValue, Empty, Field, Form, Modal, Title } from '@/components/shared'
import {
  amount,
  api,
  ServerError,
  str,
  type Catalog as CatalogData,
  type DirectoryItem,
  type Product,
  type Profile,
} from '@/lib/api'

export type Actions = {
  quota?: CatalogData['sponsorship']
  profile: Profile | null
  products: Product[]
  start: () => void
  refresh: () => Promise<void>
}
const icons = [LayoutGrid, Zap, Globe2, ScanLine]
const pageSize = 12
type Category = (typeof categories)[number]

function category(id?: string | null): Category {
  if (!id) return categories[1]
  if (id.startsWith('scrape:')) return categories[3]
  return categories[2]
}

function productId(p: Entry) {
  return 'slug' in p ? 'api:' + p.slug : p.directoryId
}

function SymbolMark({ product: p }: { product: Entry }) {
  const slug = 'slug' in p ? p.slug : ''
  const [Icon, style] = slug.includes('quake')
    ? [Activity, 'bg-teal-50 text-teal-700']
    : slug.includes('population')
      ? [Users, 'bg-blue-50 text-blue-700']
      : slug.includes('weather')
        ? [CloudSun, 'bg-amber-50 text-amber-700']
        : p.directoryId?.startsWith('scrape:')
          ? [ScanLine, 'bg-violet-50 text-violet-700']
          : p.directoryId
            ? [Globe2, 'bg-sky-50 text-sky-700']
            : [Database, 'bg-teal-50 text-teal-700']
  return (
    <div className={'grid size-11 shrink-0 place-items-center rounded-xl ' + style}>
      <Icon className="size-6" strokeWidth={1.8} />
    </div>
  )
}
function preview({ id, name, parameter }: DirectoryItem) {
  return { ...directoryOffer, ...describeItem(id, name, parameter), directoryId: id, name, parameter }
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

function ProductGrid({ items, current }: { items: Entry[]; current: Route }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
      {items.map((p) => {
        const callable = 'slug' in p
        return (
          <article
            key={productId(p)}
            className="group relative flex min-w-0 flex-col rounded-xl border bg-white p-5 wrap-anywhere transition-colors hover:border-teal-600 hover:shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <SymbolMark product={p} />
              <span
                className={
                  'rounded-md px-2 py-1 text-xs font-medium ' +
                  (callable ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-600')
                }
              >
                {callable ? (p.currency === 'TST' ? '测试点试用' : '可调用') : '仅展示'}
              </span>
            </div>
            <h3 className="mt-4 text-lg leading-6 font-semibold">
              <a
                className="after:absolute after:inset-0 after:rounded-xl group-hover:text-teal-800"
                href={shopLink(current.path, current.query, current.page, productId(p))}
                aria-haspopup="dialog"
              >
                {p.title}
              </a>
            </h3>
            <p className="mt-1.5 text-xs leading-5 text-slate-500">{p.source}</p>
            <p className="mt-3 grow text-sm leading-6 text-slate-600">{p.description}</p>
            {callable && p.directoryId && (
              <code className="mt-3 text-xs text-teal-800">/v1/{p.slug}</code>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4 text-sm">
              <span className="font-semibold text-teal-900">
                {amount(p.price, p.currency)} <span className="font-normal text-slate-500">/ 次</span>
              </span>
              <span className="flex items-center gap-1 font-medium text-teal-700">
                {callable ? (p.currency === 'TST' ? '立即试用' : '查看接口') : '查看详情'}{' '}
                <ArrowUpRight className="size-4" />
              </span>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function Banner({
  count,
  display,
  profile,
  start,
}: Pick<Actions, 'profile' | 'start'> & { count: number; display?: number }) {
  return (
    <section className="relative isolate flex min-w-0 flex-col justify-center overflow-hidden rounded-2xl bg-teal-950 px-5 py-7 text-white sm:px-9 lg:px-11">
      <img
        src="/network.svg"
        alt=""
        className="pointer-events-none absolute top-0 -right-48 -z-10 h-full max-w-none opacity-25 sm:-right-36 sm:opacity-75 xl:-right-12"
      />
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-teal-100 sm:text-sm">
        <span>{count} 个可调用 API</span>
        {display !== undefined && display > 0 && (
          <span className="border-l border-teal-600 pl-3">
            {display.toLocaleString('en-US')} 项仅展示
          </span>
        )}
      </div>
      <h1 className="text-[1.65rem] leading-tight font-semibold sm:text-4xl xl:text-[2.6rem]">
        <span className="inline-block">一把密钥，</span>
        <span className="inline-block">接入多个数据源</span>
      </h1>
      <p className="mt-3 text-sm leading-6 text-teal-50 sm:text-base">
        使用 GET 或 POST 查询数据，在控制台逐笔核对请求状态和扣费。
      </p>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium">
        <li className="flex items-center gap-1.5">
          <ReceiptText className="size-4 text-teal-200" />
          成功后计费
        </li>
        <li className="flex items-center gap-1.5">
          <Repeat2 className="size-4 text-teal-200" />
          同号重试不重复扣费
        </li>
        <li className="flex items-center gap-1.5">
          <Clock3 className="size-4 text-teal-200" />
          成功结果 24 小时内可重取
        </li>
      </ul>
      <div className="mt-6 flex flex-wrap gap-2">
        <a
          href="#catalog"
          className="btn btn-lg bg-teal-200 font-semibold text-teal-950 hover:bg-teal-100"
        >
          浏览全部商品 <ArrowRight />
        </a>
        <button
          onClick={start}
          className="btn btn-lg border border-teal-700 text-white hover:bg-teal-900"
        >
          {profile ? '进入控制台' : '免费试用'}
        </button>
      </div>
    </section>
  )
}

// Mix sources on the storefront. A single site can have dozens of collection modes.
function highlights(items: Entry[]) {
  const chosen: Entry[] = []
  const sources = new Set<string>()
  for (const p of items) {
    const source = 'slug' in p ? p.slug : (p.directoryId.split(':')[3] ?? p.title.split(' ')[0])
    if (!sources.has(source)) chosen.push(p)
    sources.add(source)
    if (chosen.length === 3) return chosen
  }
  return items.slice(0, 3)
}

export function Catalog({
  products,
  profile,
  start,
  refresh,
  current,
  quota,
}: Actions & { current: Route }) {
  const [directory, setDirectory] = useState<Preview[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!failed) loadDirectory().then(setDirectory, () => setFailed(true))
  }, [failed])
  const home = current.section !== 'catalog'
  const { query, item } = current
  const sub = scraperTabs.find((t) => t.path === current.path)
  const active = sub ? categories[3] : (categories.find((c) => c.path === current.path) ?? categories[0])
  const entries = useMemo(() => {
    const published = new Set(products.map((p) => p.directoryId))
    return [...products, ...(directory ?? []).filter((p) => !published.has(p.directoryId))]
  }, [directory, products])
  const groups = useMemo(() => {
    const search = query.toLowerCase()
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
    return categories.map((group, index) => ({
      ...group,
      Icon: icons[index],
      items:
        index === 0
          ? matches
          : matches.filter((p) => (index === 1 ? 'slug' in p : category(p.directoryId) === group)),
    }))
  }, [entries, query])
  const byType = useMemo(() => {
    const entries = groups[3].items
    return scraperTabs.map((t) => ({
      ...t,
      items: entries.filter((p) => scraperTab(p.directoryId!) === t),
    }))
  }, [groups])
  const list = (
    sub ? byType.find((t) => t.path === sub.path) : groups.find((g) => g.path === active.path)
  )!.items
  const pages = Math.ceil(list.length / pageSize)
  const page = Math.min(current.page, pages || 1)
  function jump(n: number) {
    location.hash = shopLink(current.path, query, n)
  }
  const selected = item
    ? (entries.find((p) => productId(p) === item) ?? products.find((p) => p.directoryId === item))
    : null
  function close() {
    if (history.state?.fromList) history.back()
    else location.replace(shopLink(current.path, query, current.page))
  }
  const status = failed ? (
    <p role="alert" className="text-sm">
      产品目录加载失败。
      <button className="btn btn-link" onClick={() => setFailed(false)}>
        重试
      </button>
    </p>
  ) : !directory ? (
    <p role="status" className="guide">
      正在加载产品目录…
    </p>
  ) : null
  const menu = (
    <nav aria-label="商品分类" className="rounded-xl border bg-white p-2.5 lg:self-start">
      <h2 className="hidden px-3 py-2 text-base font-semibold lg:block">商品分类</h2>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-1">
        {groups.map(({ path, label, items, Icon }, i) => (
          <a
            key={path}
            href={shopLink(path, query)}
            aria-current={!home && active.path === path ? 'page' : undefined}
            className={
              'flex min-h-11 items-center gap-1 rounded-lg px-1 text-xs sm:gap-1.5 text-slate-700 hover:bg-teal-50 aria-[current=page]:bg-teal-50 aria-[current=page]:font-semibold aria-[current=page]:text-teal-800 sm:gap-3 sm:px-3 sm:text-sm lg:min-h-12 '
            }
          >
            <Icon className="hidden size-4 shrink-0 text-teal-700 min-[370px]:block sm:size-[18px]" />
            {label}
            <span className="ml-auto text-xs text-slate-500">
              {directory || i === 1 ? items.length : '…'}
            </span>
            <ChevronRight className="hidden size-3.5 text-slate-400 lg:block" />
          </a>
        ))}
      </div>
    </nav>
  )
  const filters = (
    <nav aria-label="采集方式" className="mb-5 flex flex-wrap gap-2">
      {[{ path: 'catalog/scrapers', label: '全部方式', items: groups[3].items }, ...byType].map((t) => (
        <a
          key={t.path}
          href={shopLink(t.path, query)}
          aria-current={current.path === t.path ? 'page' : undefined}
          className="inline-flex min-h-9 items-center gap-2 rounded-lg border bg-white px-3 text-sm text-slate-700 hover:border-teal-600 aria-[current=page]:border-teal-800 aria-[current=page]:bg-teal-800 aria-[current=page]:text-white"
        >
          {t.label} <span className="text-xs opacity-80">{t.items.length}</span>
        </a>
      ))}
    </nav>
  )
  return (
    <>
      {home ? (
        <div className="space-y-8 sm:space-y-10">
          <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-5">
            <div className="order-last lg:order-first">{menu}</div>
            <Banner
              count={products.length}
              display={directory ? entries.length - products.length : undefined}
              profile={profile}
              start={start}
            />
          </div>
          {status}
          {groups.slice(1).map(
            ({ path, label, items }) =>
              items.length > 0 && (
                <section key={path}>
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <h2 className="flex items-center gap-3 text-xl font-semibold sm:text-2xl">
                      {label}
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-sm font-normal text-slate-600">
                        {items.length}
                      </span>
                    </h2>
                    <a
                      href={'#' + path}
                      aria-label={'查看全部' + label}
                      className="inline-flex items-center gap-1 text-sm font-medium text-teal-800 hover:underline"
                    >
                      查看全部 <ChevronRight className="size-4" />
                    </a>
                  </div>
                  {path === 'catalog/scrapers' && filters}
                  <ProductGrid items={highlights(items)} current={current} />
                </section>
              ),
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          {menu}
          <section className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-semibold">
                {query ? '搜索结果' : (sub?.label ?? active.label)}
                <span className="ml-3 text-sm font-normal text-slate-500">共 {list.length} 项</span>
              </h1>
              {query && (
                <a className="btn btn-outline btn-sm" href={'#' + current.path}>
                  清除搜索
                </a>
              )}
            </div>
            {status}
            {active.path === 'catalog/scrapers' && filters}
            <ProductGrid items={list.slice((page - 1) * pageSize, page * pageSize)} current={current} />
            {pages > 1 && (
              <nav aria-label="商品分页" className="mt-6 flex items-center justify-center gap-2 text-sm">
                <button
                  className="btn btn-outline btn-sm"
                  disabled={page === 1}
                  onClick={() => jump(page - 1)}
                >
                  上一页
                </button>
                <select
                  aria-label="选择页码"
                  className="w-auto px-2 py-1"
                  value={page}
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
                  disabled={page === pages}
                  onClick={() => jump(page + 1)}
                >
                  下一页
                </button>
              </nav>
            )}
            {list.length === 0 && directory && (
              <Empty>
                {query ? '未找到匹配的商品' : '此分类暂无商品'}
                <a className="btn btn-outline" href="#catalog">
                  查看全部商品
                </a>
              </Empty>
            )}
          </section>
        </div>
      )}
      {item && !selected && directory && (
        <Modal title="商品暂不可用" description="此商品已下架或链接已失效。" onClose={close}>
          <a className="btn btn-primary" href="#catalog">
            浏览全部商品
          </a>
        </Modal>
      )}
      {selected && !('slug' in selected) && (
        <Modal title={selected.title} description={selected.source} onClose={close}>
          <div className="guide space-y-4 wrap-anywhere">
            <p>{selected.description}</p>
            {selected.parameter === 'input' && (
              <p>
                按采集方式提供一个 JSON 对象。网址限对应域名或其子域名下的 HTTPS
                地址，每次最多返回一条记录。
              </p>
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
          quota={quota}
          key={selected.slug + profile?.member.id}
          product={selected}
          close={close}
          start={start}
          profile={profile}
          refresh={refresh}
        />
      )}
    </>
  )
}

function scraperExample(id?: string | null) {
  const [, , mode, domain] = (id ?? '').split(':')
  if (!domain) return '{}'
  const key = mode.replace('discover_by_', '')
  if (mode === 'collect_by_url' || key.endsWith('url'))
    return JSON.stringify({ url: 'https://' + domain + '/…' })
  if (key === 'sitemap') return JSON.stringify({ url: 'https://' + domain + '/sitemap.xml' })
  return JSON.stringify({ [key]: '…' })
}

function Snippet({ p, method, change }: { p: Product; method: string; change: (m: string) => void }) {
  const examples: Record<string, string> = {
    input: scraperExample(p.directoryId),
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
  quota,
  close,
  profile,
  start,
  refresh,
}: {
  product: Product
  quota?: Actions['quota']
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
      if (
        (!rejected && !limited) ||
        (e instanceof ServerError && ['trial_limit', 'sponsorship_exhausted'].includes(e.code))
      )
        void refresh()
      throw e
    }
  }
  const sponsored = p.currency === 'TST' && !!p.directoryId && quota
  const exhausted =
    sponsored &&
    (sponsored.used >= sponsored.total || (profile && profile.sponsoredUsed >= sponsored.perAccount))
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
          {p.directoryId && <code className="block text-xs wrap-anywhere">{p.directoryId}</code>}
          {p.parameter === 'input' && (
            <p>
              传入一个 JSON 对象。请按目标网站替换示例中的字段和值，网址限该域名或其子域名的 HTTPS
              地址。每次最多返回一条记录。
            </p>
          )}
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
        {sponsored && (
          <p className="rounded-lg bg-teal-50 p-3 text-sm leading-6 text-teal-950">
            平台承担上游费用。全站剩余 {Math.max(0, sponsored.total - sponsored.used)} /{' '}
            {sponsored.total} 次，
            {profile
              ? '本账号剩余 ' +
                Math.max(0, sponsored.perAccount - profile.sponsoredUsed) +
                ' / ' +
                sponsored.perAccount +
                ' 次'
              : '每账号累计 ' + sponsored.perAccount + ' 次'}
            。搜索与采集器共用额度，受理后失败也占次数，成功才扣测试点。同编号重试不重复占用。
          </p>
        )}
        <Snippet p={p} method={method} change={change} />
        {method === 'GET' && p.parameter && (
          <p className="guide">查询会出现在网址中。请用 POST 发送敏感参数。</p>
        )}
        {exhausted && !pending ? (
          <p role="status">试用次数已用完，原请求仍可用原编号重取。</p>
        ) : hasKey ? (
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
                  p.directoryId && p.parameter === 'input'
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
              if (!profile) close()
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
                <a href="#dashboard" className="ml-auto underline">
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
            登录后在控制台领取一次性测试点，创建测试密钥。搜索与采集器共享平台试用额度，受理后失败也占次数，成功才扣测试点。正式接口须使用同币种的正式密钥。把密钥保存为服务端环境变量{' '}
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
