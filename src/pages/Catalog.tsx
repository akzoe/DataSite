import { sponsored, offerStatus, quotaInfo } from '@/packages/trials/client'
import { siteUrl, categories, shopLink, type Route } from '@/packages/navigation/index'
import { prepareMarketSearch, matches } from '@/packages/store/search'
import { useMemo, useState } from 'react'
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
import {
  customerSource,
  groupBy,
  type Actions,
  type Market,
  type Operation,
  type Group,
} from '@/packages/store/client'
import { amount } from '@/packages/money/index'
import { str } from '@/packages/presentation/index'

export function ProductSearch({ current, market }: { current: Route; market?: Market }) {
  const admin = current.section === 'ops'
  const submit = admin ? '搜索' : 'Search catalog'
  const label = admin ? '搜索数据商品' : 'Search data products'
  return (
    <form
      role="search"
      className="vbg-custom-search"
      onSubmit={(e) => {
        e.preventDefault()
        const q = str(new FormData(e.currentTarget), 'q')
        const match = market?.directMatch(q)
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
        aria-label={label}
        placeholder={current.section === 'home' ? 'Search websites or APIs' : label}
      />
      <button type="submit" aria-label={submit}>
        <span>{submit}</span>
        <ArrowRight className="size-4" />
      </button>
    </form>
  )
}

const icons = [LayoutGrid, Check, Globe2, ScanLine, Database]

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
  gd_l7q7dkf244hwjntr0:
    'Look up a product or find products by keyword, category, bestseller list, or UPC.',
  gd_le8e811kzy4ggddlq: 'Read product reviews, ratings, and publication dates.',
  gd_lwhideng15g8jg63s7: 'Find products worldwide by brand, seller, keyword, or page URL.',
  gd_lwdb4vjm1ehb499uxs: 'Enter a website and keyword to get product details from search results.',
  gd_lhotzucw1etoe5iw1k: 'Get the store name and rating from a seller page.',
  gd_lyrexgxc24b3d4imjt:
    'Get file details or find file links in a repository or on a search results page.',
}
export function ReturnLink() {
  const from = history.state?.fromList
  return (
    <a
      className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
      href={typeof from === 'string' && /^\/#(?:catalog|home|$)/.test(from) ? from : '/#catalog'}
    >
      <ArrowLeft className="size-4" />
      Back to catalog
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
      ? objects.slice(0, 4).join(', ')
      : op.object +
        ' · ' +
        items
          .slice(0, 4)
          .map((i) => i.method)
          .join(' / ')
  const paused = p.unavailable
  const limited = sponsored(p) && quotaInfo(actions).exhausted
  const badge =
    offerStatus(p) ||
    limited ||
    (multi ? `${active.length} ${active.length === 1 ? 'API' : 'APIs'} available` : '')
  return (
    <article className="vbg-custom-product relative flex min-w-0 flex-col wrap-anywhere">
      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span className="inline-flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          {op.site.includes('.')
            ? op.site
            : op.category === 'search'
              ? 'Search and web'
              : customerSource(p.source)}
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
            ? 'Preview only'
            : multi &&
                active.some((i) => i.product.currency !== p.currency || i.product.price !== p.price)
              ? 'See pricing by API'
              : amount(p.price, p.currency) + ' per successful call'}
        </span>
        <span className="flex items-center gap-1 text-muted">
          {multi ? 'Choose an API' : limited || paused ? 'View docs' : null}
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
  label = 'View all',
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

export function Catalog({ current, market, ...actions }: Actions & { market: Market; current: Route }) {
  const { profile, start } = actions
  const { path, query } = current
  const home = current.section === 'home'
  const selectPage = useMemo(() => prepareMarketSearch(market, path, query), [market, path, query])
  const { mode, active, entries, sections, methods, items, filtered, total, pages, page, visible } =
    selectPage(current.page)
  const jump = (n: number) => {
    location.hash = shopLink(current.path, query, n).slice(1)
  }
  const available = sections[1].length
  const trial = quotaInfo(actions)
  const menu = (
    <nav aria-label="Categories" data-home={home} className="vbg-custom-categories">
      {!home && <h2 className="hidden px-3 pb-3 text-sm font-medium lg:block">Categories</h2>}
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
    <nav
      aria-label="Scraping methods"
      className="vbg-custom-filters mb-6 flex flex-wrap gap-x-4 gap-y-1"
    >
      {[{ path: 'catalog/scrapers', label: 'All methods', items: filtered }, ...methods].map((t) => (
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
      .map((id) => market.offersForSite(id))
      .filter((g): g is Group => !!g)
      .slice(0, 6)
    return (
      <div className="vbg-custom-store">
        <section className="vbg-custom-hero">
          <div>
            <h1>
              Get web data
              <br />
              via API.
            </h1>
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
              <span className="font-medium text-ink">
                {available.toLocaleString('en-US')} {available === 1 ? 'API' : 'APIs'} available
              </span>
              <span>GET / POST</span>
              <span>Results saved for 24 hours</span>
            </div>
          </div>
          <div className="vbg-custom-discovery">
            <p>
              Find product details, reviews, and search results by website. Try an API here or copy a
              cURL, Python, or JavaScript example.
            </p>
            <ProductSearch current={current} market={market} />
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
              <span>Search and scraping trial · {trial.summary}</span>
              {trial.exhausted ? (
                <a className="btn btn-link" href="/#catalog/public">
                  Browse public data
                  <ArrowRight />
                </a>
              ) : (
                <button onClick={start} className="btn btn-link">
                  {profile ? 'Dashboard' : 'Try for free'}
                  <ArrowRight />
                </button>
              )}
            </div>
          </div>
        </section>
        {menu}
        {!!market.quick.length && (
          <section>
            <SectionLink title="Quickstart" href="/#docs" label="Make your first API call" />
            <Cards quick items={singles(market.quick)} actions={actions} />
          </section>
        )}
        <section>
          <SectionLink title="Browse by website" href="/#catalog/scrapers" />
          {filters}
          <Cards items={featured} actions={actions} />
        </section>
        {!!sections[4].length && (
          <section>
            <SectionLink title="Public data" href="/#catalog/public" />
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
            {query ? 'Search results' : (mode?.label ?? active.label)}
            <span className="ml-3 text-sm font-normal text-muted">
              {total} {total === 1 ? 'product' : 'products'} · {items.length}{' '}
              {items.length === 1 ? 'API' : 'APIs'}
            </span>
          </h1>
          {query && (
            <a className="btn btn-outline btn-sm" href={'/#' + current.path}>
              Clear search
            </a>
          )}
        </div>
        {active.path === 'catalog/scrapers' && filters}
        <Cards items={visible} actions={actions} />
        {pages > 1 && (
          <nav
            aria-label="Catalog pages"
            className="mt-6 flex items-center justify-center gap-2 text-sm"
          >
            <button
              className="btn btn-outline btn-sm"
              disabled={page === 1}
              onClick={() => jump(page - 1)}
            >
              Previous
            </button>
            <select
              aria-label="Select page"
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
              Next
            </button>
          </nav>
        )}
        {items.length === 0 && (
          <Empty>
            {query
              ? 'No products found. Try a domain name or a shorter keyword.'
              : 'No products in this category yet.'}
            <a className="btn btn-outline" href="/#catalog">
              View all products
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
                  {op.offers.length > 1 && ' · ' + op.offers.length + ' offers'}
                  {op.product.unavailable && ' · ' + offerStatus(op.product)}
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
            <h1 className="vbg-custom-title wrap-anywhere">{site.name} APIs</h1>
            <p className="mt-2 text-sm text-muted">
              {site.key.includes('.') ? site.key + ' · ' : ''}
              {objects.length} {objects.length === 1 ? 'data type' : 'data types'} · {site.items.length}{' '}
              {site.items.length === 1 ? 'API' : 'APIs'}
            </p>
          </div>
          {!!open.length && (
            <div className="text-sm leading-6">
              <p className="font-medium text-ink">
                {prices.size === 1
                  ? [...prices][0] + ' per successful call'
                  : open.length + ' APIs available'}
              </p>
              {open.some((i) => sponsored(i.product)) && <p>{trial.summary}</p>}
            </div>
          )}
        </div>
        <h2 className="mb-6 border-t pt-6 text-xl font-medium">Choose a data type and method</h2>
        <OperationList site={site} />
      </section>
      <a className="btn btn-link" href="/#docs">
        Read the integration guide <ArrowRight />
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
      <Title
        title="Developer docs"
        text="Choose an API to try it here or copy the sample code to run on your server."
      />
      <div className="vbg-custom-docs space-y-10 border-t pt-8 wrap-anywhere">
        <section className="space-y-3">
          <h2 className="text-xl font-medium">1. Find an API</h2>
          <Field
            title="Search by website, data type, or API path"
            type="search"
            value={query}
            required={false}
            onChange={(e) => set(e.target.value)}
            placeholder="Try Amazon products or /v1/try-google"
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
                  {op.product.unavailable ? 'Preview only' : '/v1/' + op.product.slug}
                </code>
              </a>
            ))}
            {!results.length && <Empty>No matching APIs</Empty>}
            <a className="btn btn-link px-0" href={shopLink('catalog', query)}>
              View all results
              <ArrowRight />
            </a>
          </div>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">2. Create an API key</h2>
          <p className="guide">
            Claim 1.00 test credit on the API page. Create an API key and save it. Your sign-in key only
            works on this website. You cannot use it to call an API.
          </p>
          <p className="guide">
            To try the API here, paste your key into the API key field. Before running the examples on
            your server, set the <code>DATASITE_KEY</code> environment variable.
          </p>
          <pre className="rounded-lg bg-subtle p-4">{'read -rs DATASITE_KEY\nexport DATASITE_KEY'}</pre>
          <p className="guide">
            In Bash or zsh, run the first line, paste your key, and press Enter. Then run the second
            line. The terminal hides your key.
          </p>
          <button className="btn btn-outline" onClick={start}>
            {profile ? 'Dashboard' : 'Sign up'}
            <ArrowRight />
          </button>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">3. Send a request and read the result</h2>
          <p className="guide">
            Enter the parameters, select GET or POST, and copy the code. Both methods require these
            headers.
          </p>
          <ul className="guide list-disc space-y-1 pl-5 wrap-anywhere">
            <li>
              <code>Authorization: Bearer &lt;API key&gt;</code> — Replace <code>&lt;API key&gt;</code>,
              including the brackets, with your API key.
            </li>
            <li>
              <code>Idempotency-Key</code> — Generate a request ID with 8 to 96 characters. Use letters
              A–Z or a–z, digits, and <code>._:-</code>. We recommend a UUID.
            </li>
          </ul>
          <p className="guide">
            For GET, URL-encode the query parameters. For POST, send an <code>application/json</code>{' '}
            body of up to 8 KiB. Scrapers accept one object per request. Serialize the object as a string
            and put it in <code>value</code>. The examples do this for you.
          </p>
          <p className="guide">
            Read the result from <code>data</code>. DataSite returns the order ID in{' '}
            <code>requestId</code>. To retry, use your original <code>Idempotency-Key</code>.
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">4. Check charges and trial usage</h2>
          <p className="guide">
            DataSite places a hold for the price of each new call. We charge you on success and release
            the hold on failure. Divide <code>charged</code> by <code>unitsPerCurrency</code> to get the
            amount in <code>currency</code>. For example, <code>1 / 100</code> in TST means 0.01 test
            credits.
          </p>
          <p className="guide">
            Search and scraping share a trial limit. Each accepted trial order uses one call, even if it
            fails. Invalid parameters, repeat requests for the same order, and public data calls do not
            count toward this limit.
          </p>
          <p className="guide">
            In Dashboard → API calls, search by request ID or order ID. You can retrieve a successful
            result for 24 hours at no extra charge.
          </p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-medium">5. Handle errors and retries</h2>
          <p className="guide">
            If the connection drops or you get a 429 or 503 response, check your request history first.
            Retry with the same request ID, API key, endpoint, and parameters. A new ID starts a new
            request.
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm leading-6 text-ink">
            <dt>400 / 413 / 415</dt>
            <dd>
              Check the parameters for 400, the request body size for 413, and Content-Type for 415. For
              parameter errors, see <code>field</code> and <code>reason</code>.
            </dd>
            <dt>401 / 402 / 403</dt>
            <dd>
              For 401, check your API key. For 402, check your balance. For 403, check your account
              status and remaining trial calls.
            </dd>
            <dt>404</dt>
            <dd>Check the API path, API availability, and the currency of your key.</dd>
            <dt>409</dt>
            <dd className="wrap-anywhere">
              <code>in_progress</code> means the request is still running. Wait 2 seconds and retry with
              the same ID. <code>idempotency_conflict</code> means another request used that ID. Check
              the original order first.
            </dd>
            <dt>410</dt>
            <dd>
              The result expired. Billing records are still available. To fetch fresh data, use a new ID.
              A successful call incurs a new charge.
            </dd>
            <dt>502</dt>
            <dd>
              The order failed and we released the hold. Check <code>reason</code>. The original ID
              returns only the failure record. Use a new ID to try again.
            </dd>
          </dl>
        </section>
      </div>
    </article>
  )
}
