import { useState } from 'react'
import {
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  Database,
  Globe2,
  LayoutGrid,
  ScanLine,
  Search,
  Package,
  FileCode2,
  Check,
} from 'lucide-react'
import { Empty, Field, Title } from '@/components/shared'
import { categories, scraperTabs, scraperTab, shopLink, type Route } from '@/lib/navigation'
import {
  groupBy,
  quotaInfo,
  siteUrl,
  sponsored,
  type Actions,
  type Market,
  type Operation,
  type Group,
} from '@/lib/market'
import { amount, str } from '@/lib/api'

export function ProductSearch({ current, market }: { current: Route; market?: Market }) {
  return (
    <form
      role="search"
      className="vbg-custom-search"
      onSubmit={(e) => {
        e.preventDefault()
        const q = str(new FormData(e.currentTarget), 'q')
        const match = market?.lookup.get(q) ?? market?.lookup.get('api:' + q.replace(/^\/v1\//, ''))
        if (match) {
          if (match.href === location.pathname && !location.hash) {
            window.scrollTo(0, 0)
            return
          }
          history.replaceState({ ...history.state, scroll: scrollY }, '')
          history.pushState({ fromList: shopLink('catalog', q) }, '', match.href)
          window.dispatchEvent(new PopStateEvent('popstate'))
        } else location.hash = shopLink('catalog', q).slice(1)
      }}
    >
      <Search className="size-4 shrink-0" aria-hidden="true" />
      <input
        key={current.path + '?' + current.query}
        defaultValue={current.query}
        type="search"
        name="q"
        maxLength={400}
        aria-label="搜索数据商品"
        placeholder={current.section === 'home' ? '搜网站或接口路径' : '搜索数据商品'}
      />
      <button type="submit" aria-label="搜索">
        <span>搜索</span>
        <ArrowRight className="size-4" />
      </button>
    </form>
  )
}

const icons = [LayoutGrid, Check, Globe2, ScanLine, Database]
const pageSize = 12
const priority = [
  'amazon.com',
  'github.com',
  'google.com',
  'youtube.com',
  'linkedin.com',
  'tiktok.com',
  'instagram.com',
  'reddit.com',
  'facebook.com',
]
const tasks: Record<string, string> = {
  gd_l7q7dkf244hwjntr0: '查询单件商品，或从关键词、分类、榜单和 UPC 发现商品。',
  gd_le8e811kzy4ggddlq: '查看商品评论内容、评分和发布日期。',
  gd_lwhideng15g8jg63s7: '按品牌、卖家、关键词或页面查询全球商品信息。',
  gd_lwdb4vjm1ehb499uxs: '输入站点和关键词，读取搜索结果中的商品信息。',
  gd_lhotzucw1etoe5iw1k: '使用卖家页查询店铺名称和评分。',
  gd_lyrexgxc24b3d4imjt: '读取文件信息，或从仓库、搜索结果页查找文件链接。',
}
export function ReturnLink() {
  const from = history.state?.fromList
  return (
    <a
      className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      href={typeof from === 'string' && /^\/#(?:catalog|home|$)/.test(from) ? from : '/#catalog'}
    >
      <ArrowLeft className="size-4" />
      返回商城
    </a>
  )
}

function Card({ group, actions, quick }: { group: Group; actions: Actions; quick: boolean }) {
  const { items } = group
  const op = items[0]
  const multi = items.length > 1
  const active = items.filter((i) => !i.product.unavailable)
  const p = (active[0] ?? op).product
  const objects = [...new Set(items.map((i) => i.object))]
  const Icon =
    op.category === 'search'
      ? Search
      : op.category === 'public'
        ? Database
        : op.site === 'amazon.com'
          ? Package
          : op.site === 'github.com'
            ? FileCode2
            : Globe2
  const summary =
    objects.length > 1
      ? objects.slice(0, 4).join('、')
      : op.object +
        ' · ' +
        items
          .slice(0, 4)
          .map((i) => i.method)
          .join(' / ')
  const paused = p.unavailable
  const limited = sponsored(p) && quotaInfo(actions).exhausted
  const badge = paused
    ? p.slug
      ? '已暂停'
      : '仅展示'
    : limited || (multi ? active.length + ' 个可用接口' : '')
  return (
    <article className="vbg-custom-product relative flex min-w-0 flex-col wrap-anywhere">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          {op.site.includes('.') ? op.site : op.category === 'search' ? '搜索与网页' : p.source}
        </span>
        {badge && (
          <span className="text-right" data-disabled={!!(limited || paused)}>
            {badge}
          </span>
        )}
      </div>
      <h3 className="mt-5 text-xl font-medium">
        <a className="after:absolute after:inset-0" href={multi ? siteUrl(op.site) : op.href}>
          {multi ? group.name : op.title}
        </a>
      </h3>
      <p className="mt-2 grow text-sm leading-6 text-muted">{multi ? summary : op.description}</p>
      {quick && p.slug && <code className="mt-5 text-xs text-muted">/v1/{p.slug}</code>}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-medium">
          {paused
            ? '暂未开放'
            : multi &&
                active.some((i) => i.product.currency !== p.currency || i.product.price !== p.price)
              ? '查看各接口价格'
              : amount(p.price, p.currency) + ' / 次'}
        </span>
        <span className="flex items-center gap-1 text-muted">
          {multi ? '选择接口' : limited || paused ? '查看文档' : null}
          <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </div>
    </article>
  )
}

function Cards({
  items,
  actions,
  quick = false,
}: {
  items: Group[]
  actions: Actions
  quick?: boolean
}) {
  return (
    <div className="vbg-custom-products">
      {items.map((group) => (
        <Card quick={quick} actions={actions} key={group.key} group={group} />
      ))}
    </div>
  )
}
function singles(items: Operation[]) {
  return items.map((op) => ({ key: op.href, name: op.title, items: [op] }))
}

function SectionLink({
  title,
  href,
  label = '查看全部',
}: {
  title: string
  href: string
  label?: string
}) {
  return (
    <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="vbg-custom-section-title">{title}</h2>
      <a href={href} className="flex items-center gap-1 text-sm font-medium text-ink hover:underline">
        {label}
        <ChevronRight className="size-4" />
      </a>
    </div>
  )
}

function matches(items: Operation[], query: string) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  return terms.length ? items.filter((i) => terms.every((term) => i.search.includes(term))) : items
}

export function Catalog({ current, market, ...actions }: Actions & { market: Market; current: Route }) {
  const { profile, start } = actions
  const { query } = current
  const home = current.section === 'home'
  const mode = scraperTabs.find((t) => t.path === current.path)
  const active = mode
    ? categories[3]
    : (categories.find((c) => c.path === current.path) ?? categories[0])
  const entries = matches(market.items, query)
  const sections = [
    entries,
    entries.filter((i) => !i.product.unavailable),
    ...['search', 'scrapers', 'public'].map((kind) => entries.filter((i) => i.category === kind)),
  ]
  const filtered = sections[3]
  const methods = scraperTabs.map((t) => ({
    ...t,
    items: filtered.filter((i) => scraperTab(i.id) === t),
  }))
  const items = mode
    ? methods.find((m) => m.path === mode.path)!.items
    : sections[categories.indexOf(active)]
  const grouped = groupBy(items, 'site')
  const pages = Math.ceil(grouped.length / pageSize)
  const page = Math.min(current.page, pages || 1)
  const jump = (n: number) => {
    location.hash = shopLink(current.path, query, n).slice(1)
  }
  const available = sections[1].length
  const trial = quotaInfo(actions)
  const menu = (
    <nav aria-label="商品分类" data-home={home} className="vbg-custom-categories">
      {!home && <h2 className="hidden px-3 pb-3 text-sm font-medium lg:block">商品分类</h2>}
      <div>
        {categories.map(({ path, label }, i) => {
          if (i === 1 && entries.length === available && active.path !== path) return null
          const Icon = icons[i]
          return (
            <a
              href={shopLink(path, query)}
              key={path}
              aria-current={!home && active.path === path ? 'page' : undefined}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {label} <span className="ml-auto text-xs text-muted">{sections[i].length}</span>
            </a>
          )
        })}
      </div>
    </nav>
  )
  const filters = (
    <nav aria-label="采集方式" className="vbg-custom-filters mb-6 flex flex-wrap gap-x-4 gap-y-1">
      {[{ path: 'catalog/scrapers', label: '全部方式', items: filtered }, ...methods].map((t) => (
        <a
          key={t.path}
          href={shopLink(t.path, query)}
          aria-current={current.path === t.path ? 'page' : undefined}
          className="inline-flex min-h-9 items-center gap-2 text-sm"
        >
          {t.label} <span className="text-xs opacity-80">{t.items.length}</span>
        </a>
      ))}
    </nav>
  )
  if (home) {
    const featured = priority
      .map((id) => market.sites.get(id))
      .filter((g): g is Group => !!g)
      .slice(0, 6)
    return (
      <div className="vbg-custom-store">
        <section className="vbg-custom-hero">
          <div>
            <h1>
              把网页数据
              <br />
              接入你的应用。
            </h1>
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
              <span className="font-medium text-ink">
                {available.toLocaleString('en-US')} 个已开放 API
              </span>
              <span>GET / POST</span>
              <span>24 小时内可重取结果</span>
            </div>
          </div>
          <div className="vbg-custom-discovery">
            <p>
              按网站查找搜索结果、商品详情和评论。在线调试 API，或复制 cURL、Python 和 JavaScript 示例。
            </p>
            <ProductSearch current={current} market={market} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span>{trial.summary} · 成功扣点</span>
              {trial.exhausted ? (
                <a className="btn btn-link" href="/#catalog/public">
                  查看公开数据
                  <ArrowRight />
                </a>
              ) : (
                <button onClick={start} className="btn btn-link">
                  {profile ? '进入控制台' : '免费试用'}
                  <ArrowRight />
                </button>
              )}
            </div>
          </div>
        </section>
        {menu}
        {!!market.quick.length && (
          <section>
            <SectionLink title="快速接入" href="/#docs" label="第一次调用 API" />
            <Cards quick items={singles(market.quick)} actions={actions} />
          </section>
        )}
        <section>
          <SectionLink title="按网站找数据" href="/#catalog/scrapers" />
          {filters}
          <Cards items={featured} actions={actions} />
        </section>
        {!!sections[4].length && (
          <section>
            <SectionLink title="公开数据" href="/#catalog/public" />
            <Cards items={singles(sections[4].slice(0, 3))} actions={actions} />
          </section>
        )}
      </div>
    )
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-10">
      {menu}
      <section className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="vbg-custom-title">
            {query ? '搜索结果' : (mode?.label ?? active.label)}
            <span className="ml-3 text-sm font-normal text-muted">
              {grouped.length} 项 · {items.length} 个接口
            </span>
          </h1>
          {query && (
            <a className="btn btn-outline btn-sm" href={'/#' + current.path}>
              清除搜索
            </a>
          )}
        </div>
        {active.path === 'catalog/scrapers' && filters}
        <Cards items={grouped.slice((page - 1) * pageSize, page * pageSize)} actions={actions} />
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
        {items.length === 0 && (
          <Empty>
            {query ? '未找到匹配的商品' : '此分类暂无商品'}
            <a className="btn btn-outline" href="/#catalog">
              查看全部商品
            </a>
          </Empty>
        )}
      </section>
    </div>
  )
}

export function OperationList({ site, active }: { site: Group; active?: Operation }) {
  const objects = groupBy(site.items, 'source')
  return (
    <div className="vbg-custom-operations divide-y" data-compact={!!active}>
      {objects.map((group) => {
        const first = group.items[0]
        const tool = first.category === 'search'
        return (
          <section key={group.key} className="min-w-0 py-4 first:pt-0 last:pb-0">
            {!tool && (
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-medium wrap-anywhere">{group.name}</h3>
                {!active && tasks[group.key] && <p className="guide">{tasks[group.key]}</p>}
              </div>
            )}
            <div className="flex flex-wrap items-start gap-2">
              {group.items.map((op) => (
                <a
                  href={op.href}
                  key={op.href}
                  aria-current={active && op.offers.includes(active.product) ? 'page' : undefined}
                  className="inline-flex min-h-9 max-w-full items-center gap-2 rounded-md border px-3 py-2 text-sm wrap-anywhere"
                >
                  {tool ? op.title : op.method}
                  {op.offers.length > 1 && ' · ' + op.offers.length + ' 种报价'}
                  {op.product.unavailable && (op.product.slug ? ' · 已暂停' : ' · 仅展示')}
                  {!active && <ArrowRight className="size-4 shrink-0" />}
                </a>
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}

export function SitePage({ site, ...actions }: Actions & { site: Group }) {
  const objects = groupBy(site.items, 'source')
  const trial = quotaInfo(actions)
  const open = site.items.filter((i) => !i.product.unavailable)
  const prices = new Set(open.map(({ product: p }) => amount(p.price, p.currency)))
  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <ReturnLink />
      <section className="min-w-0">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="vbg-custom-title wrap-anywhere">{site.name} API</h1>
            <p className="mt-2 text-sm text-muted">
              {site.key.includes('.') ? site.key + ' · ' : ''}
              {objects.length} 类数据 · {site.items.length} 个接口
            </p>
          </div>
          {!!open.length && (
            <div className="text-sm leading-6">
              <p className="font-medium text-ink">
                {prices.size === 1 ? '成功扣 ' + [...prices][0] : open.length + ' 个已开放接口'}
              </p>
              {open.some((i) => sponsored(i.product)) && <p>{trial.summary}</p>}
            </div>
          )}
        </div>
        <h2 className="mb-6 border-t pt-6 text-xl font-medium">选择数据和采集方式</h2>
        <OperationList site={site} />
      </section>
      <a className="btn btn-link" href="/#docs">
        阅读接入指南 <ArrowRight />
      </a>
    </div>
  )
}

export function Docs({ market, start, profile }: Actions & { market: Market }) {
  const [query, set] = useState('')
  const results = query.trim()
    ? matches(market.items, query).slice(0, 8)
    : [...market.quick, ...market.items.filter((i) => !i.site).slice(0, 3)]
  return (
    <article className="mx-auto max-w-3xl">
      <Title title="开发文档" text="从获取密钥到读取第一条数据。" />
      <div className="vbg-custom-docs space-y-10 border-t pt-8">
        <section className="space-y-3">
          <h2 className="text-xl font-medium">1. 找到接口</h2>
          <Field
            title="搜索网站、数据或接口路径"
            type="search"
            value={query}
            required={false}
            onChange={(e) => set(e.target.value)}
            placeholder="例如 Amazon 商品、/v1/try-google"
          />
          <div className="divide-y">
            {results.map((op) => (
              <a
                className="flex flex-wrap items-center justify-between gap-1 py-3 text-sm text-ink hover:underline"
                href={op.href}
                key={op.href}
              >
                <span>{op.title}</span>
                <code className="text-xs wrap-anywhere">
                  {op.product.unavailable ? '暂未开放' : '/v1/' + op.product.slug}
                </code>
              </a>
            ))}
            {!results.length && <Empty>没有匹配的接口</Empty>}
            <a className="btn btn-link px-0" href={shopLink('catalog', query)}>
              浏览全部结果
              <ArrowRight />
            </a>
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">2. 创建 API 密钥</h2>
          <p className="guide">
            注册后，在接口页领取 1.00
            测试点并生成密钥。在线调试可直接填入密钥。运行示例时，在服务端终端设置环境变量{' '}
            <code>DATASITE_KEY</code>。登录密钥仅用于登录。
          </p>
          <pre className="rounded-lg bg-subtle p-4">{'read -rs DATASITE_KEY\nexport DATASITE_KEY'}</pre>
          <p className="guide">
            在 Bash 或 zsh 中运行第一行，粘贴密钥后回车，再执行第二行。密钥不会回显。
          </p>
          <button className="btn btn-outline" onClick={start}>
            {profile ? '进入控制台' : '注册账号'}
            <ArrowRight />
          </button>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">3. 调用与返回值</h2>
          <p className="guide">
            接口页会按所填参数生成 GET 或 POST 代码。两者都需要 <code>Authorization: Bearer</code> 和{' '}
            <code>Idempotency-Key</code> 请求头。请求编号为 8 至 96 位英文字母、数字或 <code>._:-</code>
            ，建议使用 UUID。
          </p>
          <p className="guide">
            POST 发送 JSON，最大 8 KiB。GET 查询必须编码，敏感输入请用 POST。返回值中{' '}
            <code>requestId</code> 是订单号，<code>data</code> 是查询结果。费用等于{' '}
            <code>charged / unitsPerCurrency</code>，例如 1 / 100 为 0.01 测试点。
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">4. 重试与核账</h2>
          <p className="guide">
            每笔新请求使用新编号。网络中断、429、503 或 409 in_progress
            时，在控制台按请求编号查单。重试必须沿用原编号、密钥、接口和参数，成功结果保存 24 小时。
          </p>
          <p className="guide">
            搜索和采集器受理后占一次额度，成功扣点，失败退点。自定义来源限制为 64 KiB、8
            秒，目录接口限制为 512 KiB、95 秒。冻结超过 120 秒后可释放。
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm leading-6 text-ink">
            <dt>400 / 413 / 415</dt>
            <dd>核对报错字段、正文大小和 Content-Type。</dd>
            <dt>401 / 402 / 403</dt>
            <dd>检查密钥、余额和剩余次数。</dd>
            <dt>404 / 409</dt>
            <dd>核对接口、密钥币种和原请求状态。编号冲突时先查原订单。</dd>
            <dt>410</dt>
            <dd>原结果已过期，仍可查看扣费记录。</dd>
            <dt>502</dt>
            <dd>订单已退回冻结额。按 reason 检查原因，确认后用新编号再次请求。</dd>
          </dl>
        </section>
      </div>
    </article>
  )
}
