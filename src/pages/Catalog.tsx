import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  ChevronRight,
  Database,
  Globe2,
  LayoutGrid,
  ScanLine,
  Search,
  Zap,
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
import { amount } from '@/lib/api'

const icons = [LayoutGrid, Zap, Globe2, ScanLine, Database]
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
      className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-teal-800"
      href={typeof from === 'string' && /^\/#(?:catalog|home|$)/.test(from) ? from : '/#catalog'}
    >
      <ArrowLeft className="size-4" />
      返回商城
    </a>
  )
}

function Card({ group, actions }: { group: Group; actions: Actions }) {
  const { items } = group
  const op = items[0]
  const multi = items.length > 1
  const first = items.find((i) => !i.product.unavailable) ?? op
  const p = first.product
  const status = quotaInfo(actions)
  const active = items.filter((i) => !i.product.unavailable)
  const objects = [...new Set(items.map((i) => i.object))]
  const Icon = op.category === 'search' ? Search : op.category === 'scrapers' ? ScanLine : Database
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
  const limited = sponsored(p) && status.exhausted
  const badge = paused
    ? p.slug
      ? '已暂停'
      : '仅展示'
    : limited || (multi ? active.length + ' 个可用接口' : sponsored(p) ? status.summary : 'GET / POST')
  return (
    <article className="group relative flex min-w-0 flex-col rounded-xl border bg-white p-5 wrap-anywhere hover:border-teal-600 hover:shadow-sm">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex min-w-0 items-center gap-2 text-slate-600">
          <Icon className="size-4 shrink-0 text-teal-700" />
          {op.site.includes('.') ? op.site : op.category === 'search' ? '搜索与网页' : p.source}
        </span>
        <span
          data-disabled={!!(limited || paused)}
          className="rounded-md bg-teal-50 px-2 py-1 text-teal-800 data-[disabled=true]:bg-slate-100 data-[disabled=true]:text-slate-600"
        >
          {badge}
        </span>
      </div>
      <h3 className="mt-4 text-lg leading-6 font-semibold">
        <a
          className="after:absolute after:inset-0 after:rounded-xl group-hover:text-teal-800"
          href={multi ? siteUrl(op.site) : op.href}
        >
          {multi ? group.name : op.title}
        </a>
      </h3>
      <p className="mt-2 grow text-sm leading-6 text-slate-600">{multi ? summary : op.description}</p>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm">
        <span className="font-medium">
          {paused
            ? '暂未开放'
            : multi &&
                active.some((i) => i.product.currency !== p.currency || i.product.price !== p.price)
              ? '查看各接口价格'
              : amount(p.price, p.currency) + ' / 次'}
        </span>
        <span className="flex items-center gap-1 text-teal-800">
          {multi ? '选择接口' : limited || paused ? '查看文档' : '查看接口'}
          <ArrowUpRight className="size-4" />
        </span>
      </div>
    </article>
  )
}

function Cards({ items, actions }: { items: Group[]; actions: Actions }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((group) => (
        <Card actions={actions} key={group.key} group={group} />
      ))}
    </div>
  )
}
function singles(items: Operation[]) {
  return items.map((op) => ({ key: op.href, name: op.title, items: [op] }))
}

function SectionLink({ title, href }: { title: string; href: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 className="text-xl font-semibold sm:text-2xl">{title}</h2>
      <a
        href={href}
        className="flex items-center gap-1 text-sm font-medium text-teal-800 hover:underline"
      >
        查看全部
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
    <nav aria-label="商品分类" className="self-start rounded-xl border bg-white p-3">
      <h2 className="hidden px-3 py-2 text-base font-semibold lg:block">商品分类</h2>
      <div className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-1">
        {categories.map(({ path, label }, i) => {
          if (i === 1 && entries.length === available && active.path !== path) return null
          const Icon = icons[i]
          return (
            <a
              href={shopLink(path, query)}
              key={path}
              aria-current={!home && active.path === path ? 'page' : undefined}
              className="flex min-h-11 items-center gap-1 rounded-lg px-1 text-xs text-slate-700 hover:bg-teal-50 aria-[current=page]:bg-teal-50 aria-[current=page]:font-semibold aria-[current=page]:text-teal-800 sm:gap-2 sm:px-3 sm:text-sm lg:min-h-12"
            >
              <Icon className="hidden size-4 shrink-0 text-teal-700 sm:block" />
              {label} <span className="ml-auto text-xs text-slate-500">{sections[i].length}</span>
            </a>
          )
        })}
      </div>
      {home && (
        <div className="mt-2 hidden border-t px-3 pt-4 pb-2 lg:block">
          <a
            href="/#docs"
            className="flex items-center justify-between text-sm font-medium text-teal-800"
          >
            第一次调用 API
            <ArrowRight className="size-4" />
          </a>
          <p className="mt-2 text-xs leading-5 text-slate-500">从准备密钥到读取返回结果</p>
        </div>
      )}
    </nav>
  )
  const filters = (
    <nav aria-label="采集方式" className="mb-5 flex flex-wrap gap-2">
      {[{ path: 'catalog/scrapers', label: '全部方式', items: filtered }, ...methods].map((t) => (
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
  if (home) {
    const featured = priority
      .map((id) => market.sites.get(id))
      .filter((g): g is Group => !!g)
      .slice(0, 6)
    return (
      <div className="space-y-8 sm:space-y-10">
        <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-5">
          <div className="order-last lg:order-first">{menu}</div>
          <section className="relative isolate flex min-w-0 flex-col justify-center overflow-hidden rounded-2xl bg-teal-950 px-5 py-7 text-white sm:px-9">
            <img
              src="/network.svg"
              alt=""
              className="pointer-events-none absolute top-0 -right-48 -z-10 h-full max-w-none opacity-25 sm:opacity-50 xl:-right-12"
            />
            <div className="mb-4 flex flex-wrap gap-x-3 gap-y-1 text-sm font-medium text-teal-100">
              <span>{available.toLocaleString('en-US')} 个已开放 API</span>
              <span>GET / POST</span>
            </div>
            <h1 className="text-2xl leading-tight font-semibold sm:text-4xl">
              搜索网页，采集商品、评论和公开资料
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-7 text-teal-50 sm:text-base">
              按网站选择数据，在线调试或复制 cURL、Python 和 JavaScript 代码。
            </p>
            <p className="mt-3 text-sm text-teal-100">
              {trial.summary} · 成功后计费 · 24 小时内可重取结果
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <a
                href="/#catalog"
                className="btn btn-lg bg-teal-200 font-semibold text-teal-950 hover:bg-teal-100"
              >
                浏览全部商品 <ArrowRight />
              </a>
              {trial.exhausted ? (
                <a
                  className="btn btn-lg border border-teal-700 hover:bg-teal-900"
                  href="/#catalog/public"
                >
                  查看公开数据
                </a>
              ) : (
                <button onClick={start} className="btn btn-lg border border-teal-700 hover:bg-teal-900">
                  {profile ? '进入控制台' : '免费试用'}
                </button>
              )}
            </div>
          </section>
        </div>
        {!!market.quick.length && (
          <section>
            <SectionLink title="快速接入" href="/#docs" />
            <Cards items={singles(market.quick)} actions={actions} />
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
    <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      {menu}
      <section className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">
            {query ? '搜索结果' : (mode?.label ?? active.label)}
            <span className="ml-3 text-sm font-normal text-slate-500">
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
    <div className="divide-y">
      {objects.map((group) => {
        const first = group.items[0]
        const tool = first.category === 'search'
        return (
          <section key={group.key} className="min-w-0 space-y-2 py-4 first:pt-0 last:pb-0">
            {!tool && <h3 className="text-sm font-semibold wrap-anywhere">{group.name}</h3>}
            {!active && tasks[group.key] && <p className="guide">{tasks[group.key]}</p>}
            <div className="flex flex-wrap gap-2">
              {group.items.map((op) => (
                <a
                  href={op.href}
                  key={op.href}
                  aria-current={op === active ? 'page' : undefined}
                  className="inline-flex min-h-9 max-w-full items-center gap-1 rounded-lg border px-3 py-2 text-sm wrap-anywhere text-slate-700 hover:border-teal-700 hover:text-teal-800 aria-[current=page]:border-teal-800 aria-[current=page]:bg-teal-800 aria-[current=page]:text-white"
                >
                  {tool ? op.title : op.method}
                  {group.items.filter((i) => i.id === op.id).length > 1 &&
                    (op.product.currency === 'TST' ? ' · 试用' : ' · ' + op.product.currency)}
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
    <div className="mx-auto max-w-4xl space-y-5">
      <ReturnLink />
      <section className="rounded-xl border bg-white p-5 sm:p-7">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold wrap-anywhere">{site.name} API</h1>
            <p className="mt-2 text-sm text-slate-600">
              {site.key.includes('.') ? site.key + ' · ' : ''}
              {objects.length} 类数据 · {site.items.length} 个接口
            </p>
          </div>
          {!!open.length && (
            <div className="text-sm leading-6">
              <p className="font-semibold text-teal-800">
                {prices.size === 1 ? '成功扣 ' + [...prices][0] : open.length + ' 个已开放接口'}
              </p>
              {open.some((i) => sponsored(i.product)) && <p>{trial.summary}</p>}
            </div>
          )}
        </div>
        <h2 className="mb-5 border-t pt-5 font-semibold">选择数据和采集方式</h2>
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
      <div className="space-y-8 rounded-xl border bg-white p-5 sm:p-8">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">1. 找到接口</h2>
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
                className="flex flex-wrap items-center justify-between gap-1 py-3 text-sm text-teal-800 hover:underline"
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
          <h2 className="text-lg font-semibold">2. 创建 API 密钥</h2>
          <p className="guide">
            注册后，在接口页领取 1.00
            测试点并生成密钥。在线调试可直接填入密钥。运行示例时，在服务端终端设置环境变量{' '}
            <code>DATASITE_KEY</code>。登录密钥仅用于登录。
          </p>
          <pre className="rounded-lg bg-slate-950 p-4 text-teal-100">
            {'read -rs DATASITE_KEY\nexport DATASITE_KEY'}
          </pre>
          <p className="guide">
            在 Bash 或 zsh 中运行第一行，粘贴密钥后回车，再执行第二行。密钥不会回显。
          </p>
          <button className="btn btn-outline" onClick={start}>
            {profile ? '进入控制台' : '注册账号'}
            <ArrowRight />
          </button>
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">3. 调用与返回值</h2>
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
          <h2 className="text-lg font-semibold">4. 重试与核账</h2>
          <p className="guide">
            每笔新请求使用新编号。网络中断、429、503 或 409 in_progress
            时，在控制台按请求编号查单。重试必须沿用原编号、密钥、接口和参数，成功结果保存 24 小时。
          </p>
          <p className="guide">
            搜索和采集器受理后占一次额度，成功扣点，失败退点。自定义来源限制为 64 KiB、8
            秒，目录接口限制为 512 KiB、95 秒。冻结超过 120 秒后可释放。
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm leading-6 text-slate-700">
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
