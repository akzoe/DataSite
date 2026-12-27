import { useInterest } from '@/packages/demand/client'
import { requiresCatalog, createStorefront } from '@/packages/store/session'
import {
  type ComponentType,
  type ReactNode,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react'
import { createRoot } from 'react-dom/client'
import { ChevronRight, LogOut } from 'lucide-react'
import { Restore } from '@/components/Account'
import { permitted } from './packages/access/index'
import { Feedback, Field, Form, Modal, Secret } from '@/components/shared'
import { Catalog, Docs, SitePage, ProductSearch } from '@/pages/Catalog'
import { footerPages, legalPage } from '@/packages/presentation/legal'
import { Pricing } from '@/pages/Pricing'

import { OperatorPanel } from '@/pages/Operations'
import { str } from '@/packages/presentation/index'
import { describe } from '@/packages/http/client'
import { type Status } from '@/packages/store/models'
import { type Profile } from '@/packages/profile/model'
import {
  categories,
  scraperTabs,
  route,
  shopLink,
  accountTabs,
  operatorTabs,
} from '@/packages/navigation/index'
import { pageInfo } from '@/packages/navigation/page'
import { type Market } from '@/packages/store/client'
import { OrderDetails } from '@/pages/Orders'
import './styles.css'

import {
  signInMember,
  endSession,
  beginRegistration,
  confirmRegistration,
  type Prepared,
} from '@/packages/identity/client'

function DownloadError() {
  return (
    <div className="space-y-3">
      <p role="alert">Could not load this page. Check your connection and reload.</p>
      <button className="btn btn-outline" onClick={() => location.reload()}>
        Reload page
      </button>
    </div>
  )
}

function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let pending: ReturnType<typeof load>
  const Page = lazy(() => (pending = load().catch(() => ({ default: DownloadError }))))
  return [Page, () => pending] as const
}

function PageBoundary({
  name,
  initial,
  children,
}: {
  name: string
  initial?: () => Promise<unknown>
  children: ReactNode
}) {
  const [, wake] = useState(false)
  const loading = useCallback(() => {
    if (!initial) return
    let active = true
    initial().then(() => {
      if (active) wake(true)
    })
    return () => {
      active = false
    }
  }, [initial])
  const fallback = (
    <p role="status" ref={loading}>
      Loading {name}…
    </p>
  )
  return <Suspense fallback={fallback}>{children}</Suspense>
}

const [Dashboard, dashboardReady] = lazyPage(() => import('@/pages/Dashboard'))
const Trust = lazy(() => import('@/pages/Trust'))
const [Workspace, workspaceReady] = lazyPage(() => import('@/pages/Workspace'))
const initialDescription = document.querySelector<HTMLMetaElement>('meta[name=description]')!.content

const adminDescription =
  '通过 DataSite 接口获取搜索结果、商品详情、评论和公开数据。按网站查找接口，在线调试 GET 或 POST 请求，复制 cURL、Python 和 JavaScript 示例。'

function marketSection({ path, section }: ReturnType<typeof route>) {
  return path === 'dashboard/playground' ? path : section
}

function App() {
  const [current, navigate] = useState(route)
  const [first] = useState(current)
  const previous = useRef(location.href)
  const page = current.section
  const marketPage = marketSection(current)
  const admin = page === 'ops'
  const text = (english: string, chinese: string) => (admin ? chinese : english)
  const [profile, who] = useState<Profile | null>(null)
  const [status, setStatus] = useState<Status>()
  const [store, setStore] = useState<Market>()
  const [storefront] = useState(() => createStorefront())
  const refresh = useCallback(
    () =>
      storefront.refresh(
        marketSection(route()),
        ({ market, state, me }) => {
          setStore(market)
          setStatus(state)
          who(me)
          warn('')
        },
        warn,
      ),
    [storefront],
  )
  const [signIn, open] = useState<'login' | 'register' | 'restore' | null>(null),
    [error, warn] = useState('')
  const [saved, save] = useState<{ name: string; email: string; step: Prepared } | null>(null)
  const info = legalPage(current.path)
  const category = [...categories, ...scraperTabs].find((c) => c.path === current.path)
  const tab =
    [...accountTabs, ...operatorTabs].find((t) => t.path === current.path) ??
    (current.order
      ? page === 'ops'
        ? operatorTabs.find((t) => t.path === 'ops/orders')
        : accountTabs.find((t) => t.path === 'dashboard/calls')
      : undefined)
  const operation = current.item ? store?.resolveOffer(current.item) : undefined
  const site = current.site ? store?.offersForSite(current.site) : undefined
  useInterest(profile, current.query, operation?.product)
  const needsMarket = requiresCatalog(marketPage)
  const detail = !!current.item || page === 'apis' || page === 'sites'
  const { title, heading, description, href } = pageInfo(
    current,
    admin ? adminDescription : initialDescription,
    {
      operation,
      site,
      info,
      category,
      tab,
    },
  )
  useEffect(() => {
    document.documentElement.lang = page === 'ops' ? 'zh-Hans' : 'en-US'
    document.title = heading
    document.querySelector<HTMLMetaElement>('meta[name=description]')!.content = description
    if (!href) return
    const canonical = document.createElement('link')
    canonical.rel = 'canonical'
    canonical.href = href
    document.head.append(canonical)
    if (current.item && (page !== 'apis' || location.pathname !== href)) {
      history.replaceState(
        { ...history.state, fromList: shopLink(current.path, current.query, current.page) },
        '',
        href,
      )
      previous.current = location.href
      navigate(route())
    }
    return () => canonical.remove()
  }, [heading, description, href, current, page])
  useEffect(() => {
    history.scrollRestoration = 'manual'
    function go() {
      if (previous.current === location.href) return
      if (location.pathname !== '/' && location.hash)
        history.replaceState(history.state, '', '/' + location.hash)
      previous.current = location.href
      navigate(route())
      open(null)
      const y = Number(history.state?.scroll) || 0
      window.scrollTo(0, 0)
      if (y) requestAnimationFrame(() => window.scrollTo(0, y))
    }
    function follow(event: MouseEvent) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return
      const a = event.target instanceof Element ? event.target.closest('a') : null
      if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return
      if (!/^\/(?:sites\/|apis\/|legal\/|$)/.test(a.pathname)) return
      event.preventDefault()
      const before = route()
      const fromList = ['catalog', 'home'].includes(before.section)
        ? '/' + location.hash
        : history.state?.fromList
      history.replaceState({ ...history.state, scroll: scrollY }, '')
      const next = a.getAttribute('href')!.startsWith('#')
        ? '/' + a.hash
        : a.pathname + a.search + a.hash
      if (new URL(next, location.origin).href === location.href) {
        window.scrollTo(0, 0)
        return
      }
      history.pushState({ fromList }, '', next)
      go()
    }
    window.addEventListener('popstate', go)
    window.addEventListener('hashchange', go)
    document.addEventListener('click', follow)
    return () => {
      window.removeEventListener('popstate', go)
      window.removeEventListener('hashchange', go)
      document.removeEventListener('click', follow)
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [marketPage, refresh])
  function start() {
    if (profile) location.hash = 'dashboard'
    else open('register')
  }
  async function enter() {
    open(null)
    save(null)
    if (['ops', 'dashboard', 'apis', 'sites'].includes(route().section) || route().item) await refresh()
    else location.hash = 'dashboard'
  }
  async function login(form: FormData) {
    const email = str(form, 'email')
    if (signIn === 'register') {
      const name = str(form, 'name')
      const step = await beginRegistration(name, email)
      open(null)
      save({ name, email, step })
    } else {
      await signInMember(email, str(form, 'loginKey'))
      await enter()
    }
  }
  async function logout() {
    try {
      await endSession()
      storefront.cancel()
      who(null)
      if (route().section === 'home') await refresh()
      else location.hash = 'home'
    } catch (e) {
      warn(describe(e))
    }
  }
  const links = [
    ['catalog', text('All APIs', '全部商品')],
    ['catalog/scrapers', text('Scrapers', '采集器')],
    ['pricing', text('Pricing', '价格')],
    ['docs', text('Docs', '开发文档')],
  ]
  if (profile?.member.operator)
    links.push([
      operatorTabs.find((t) => permitted(profile.member.role, t.path))!.path,
      text('Admin', '运营管理'),
    ])
  else links.push(['contact', text('Contact us', '联系我们')])
  const home = page === 'home' && !detail
  const common = {
    quota: status?.sponsorship!,
    profile,
    start,
    refresh,
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        className="vbg-skip-link"
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('content')?.focus()
        }}
      >
        {text('Skip to main content', '跳至主要内容')}
      </a>
      <header className="border-b">
        <div className="shell vbg-custom-header">
          <a
            href="/#home"
            aria-label={text('DataSite home', '商城首页')}
            className="vbg-custom-wordmark"
          >
            <img src="/icon.svg" alt="" width="28" height="28" />
            DataSite
          </a>
          <nav aria-label={text('Main navigation', '主导航')} className="vbg-custom-nav">
            {links.map(([id, name]) => {
              const active =
                id === 'catalog'
                  ? (page === 'catalog' && !current.path.startsWith('catalog/scrapers')) || detail
                  : (page === 'ops' && id.startsWith('ops/')) ||
                    id === info?.id ||
                    id === current.path ||
                    id === page ||
                    (id === 'catalog/scrapers' && current.path.startsWith('catalog/scrapers/'))
              return (
                <a
                  key={id}
                  href={id === 'contact' ? '/legal/contact' : '/#' + id}
                  aria-current={active ? 'page' : undefined}
                  className="vbg-custom-nav-link"
                >
                  {name}
                </a>
              )
            })}
          </nav>
          {!home && <ProductSearch current={current} market={store} />}
          <div className="vbg-custom-account flex shrink-0 items-center gap-1 sm:gap-2">
            {profile ? (
              <>
                <a
                  href="/#dashboard"
                  className="flex items-center gap-2 rounded-lg text-sm font-medium hover:text-ink"
                  aria-current={page === 'dashboard' ? 'page' : undefined}
                >
                  <span
                    aria-hidden="true"
                    className="grid size-8 place-items-center rounded-full bg-subtle font-medium text-ink"
                  >
                    {profile.member.name.slice(0, 1).toUpperCase()}
                  </span>
                  {text('Dashboard', '控制台')}
                </a>
                <button
                  className="btn btn-ghost btn-icon"
                  aria-label={text('Sign out', '退出登录')}
                  title={text('Sign out', '退出登录')}
                  onClick={() => void logout()}
                >
                  <LogOut />
                </button>
              </>
            ) : (
              <>
                <button className="btn btn-ghost px-2 sm:px-4" onClick={() => open('login')}>
                  {text('Sign in', '登录')}
                </button>
                <button className="btn btn-primary px-3" onClick={() => open('register')}>
                  {text('Sign up', '免费注册')}
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1} data-home={home} className="shell vbg-custom-main grow">
        {title && !detail && (
          <nav
            aria-label={text('Breadcrumbs', '面包屑')}
            className="mb-5 flex flex-wrap items-center gap-2 text-sm text-muted"
          >
            <a href="/#home" className="hover:text-ink">
              {text('DataSite home', '商城首页')}
            </a>
            <ChevronRight className="size-3.5" />
            {category && category.path !== 'catalog' && (
              <>
                <a href="/#catalog" className="hover:text-ink">
                  {text('All APIs', '全部商品')}
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            {current.path.startsWith('catalog/scrapers/') && (
              <>
                <a href={shopLink('catalog/scrapers', current.query)} className="hover:text-ink">
                  {text('Scrapers', '采集器')}
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            {info && info.id !== 'legal' && (
              <>
                <a href="/legal/" className="hover:text-ink">
                  Legal center
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            <span className="text-ink">{title}</span>
            {(tab || current.query) && (
              <>
                <ChevronRight className="size-3.5" />
                <span className="min-w-0 wrap-anywhere">
                  {tab?.label ?? `Search results for “${current.query}”`}
                </span>
              </>
            )}
          </nav>
        )}
        {error && !info && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <Feedback error={error} />
            <button className="btn btn-outline" onClick={() => void refresh()}>
              {text('Retry', '重试')}
            </button>
          </div>
        )}
        {info ? (
          <PageBoundary name="page">
            <Trust key={location.href} page={info} />
          </PageBoundary>
        ) : !status || (needsMarket && !store) ? (
          !error && (
            <div role="status" aria-label={text('Loading', '正在加载')} className="space-y-6">
              <div className="h-72 rounded-lg bg-subtle" />
              <div className="grid grid-cols-3 gap-5">
                {[1, 2, 3].map((x) => (
                  <div key={x} className="h-52 rounded-lg bg-subtle" />
                ))}
              </div>
            </div>
          )
        ) : operation ? (
          <PageBoundary name="API details" initial={current === first ? workspaceReady : undefined}>
            <Workspace {...common} op={operation} market={store!} key={operation.href} />
          </PageBoundary>
        ) : site ? (
          <SitePage {...common} site={site} />
        ) : detail || title === undefined ? (
          <section>
            <h1 className="mb-4 text-xl font-medium">{text('Page not found', '页面不存在')}</h1>
            <a href="/#catalog" className="btn btn-primary">
              {text('Browse all APIs', '浏览全部商品')}
            </a>
          </section>
        ) : tab && !profile ? (
          <section className="rounded-lg border bg-canvas p-8 text-center">
            <h1 className="mb-4 text-xl font-medium">
              {admin ? `请先登录以查看${tab.label}` : `Sign in to view ${tab.label}`}
            </h1>
            <button className="btn btn-primary" onClick={() => open('login')}>
              {text('Sign in to DataSite', '登录 DataSite')}
            </button>
          </section>
        ) : page === 'ops' && !profile?.member.operator ? (
          <p role="alert">此账号没有运营权限。</p>
        ) : current.order && admin && profile ? (
          <OrderDetails id={current.order} operator key={profile.member.id + current.path} />
        ) : page === 'pricing' ? (
          <Pricing {...common} paymentsOpen={!!status.currency} />
        ) : page === 'docs' ? (
          <Docs {...common} market={store!} />
        ) : page === 'ops' && profile?.member.operator ? (
          <OperatorPanel
            path={current.path}
            key={profile.member.id}
            memberId={profile.member.id}
            role={profile.member.role!}
            refresh={refresh}
          />
        ) : page === 'dashboard' && profile ? (
          <PageBoundary name="dashboard" initial={current === first ? dashboardReady : undefined}>
            <Dashboard
              order={current.order}
              market={store}
              start={start}
              quota={common.quota}
              path={current.path}
              key={profile.member.id}
              profile={profile}
              refresh={refresh}
            />
          </PageBoundary>
        ) : (
          <Catalog {...common} market={store!} current={current} />
        )}
      </main>
      <footer className="border-t">
        <div className="shell flex flex-wrap items-start justify-between gap-6 py-10 text-sm text-muted">
          <span className="flex items-center gap-2">
            <img alt="" src="/icon.svg" className="size-5" />© 2026 DataSite
          </span>
          <nav
            className="grid w-full grid-cols-2 gap-6 sm:grid-cols-3 lg:w-auto lg:grid-cols-7"
            aria-label={text('Site information', '网站信息')}
          >
            {footerPages.map((p) => (
              <a
                key={p.id}
                href={p.href}
                aria-current={info?.id === p.id ? 'page' : undefined}
                className="group text-sm text-ink aria-[current=page]:font-medium"
              >
                <span className="group-hover:underline">{text(p.title, p.zhTitle)}</span>
              </a>
            ))}
          </nav>
        </div>
      </footer>
      {signIn === 'restore' && <Restore close={() => open(null)} done={() => open('login')} />}
      {(signIn === 'login' || signIn === 'register') && (
        <Modal
          title={
            signIn === 'register'
              ? text('Create account', '创建账号')
              : text('Sign in to DataSite', '登录 DataSite')
          }
          description={
            signIn === 'register'
              ? text(
                  'Generate and save your sign-in key, then confirm to finish signing up. Each account can claim 1.00 in test credits once.',
                  '生成并保存登录密钥，确认后完成注册。每个账号可领取一次 1.00 测试点。',
                )
              : text(
                  'Enter your email address and sign-in key. API keys only work for API requests.',
                  '请输入注册邮箱和登录密钥。API 密钥只能用于调用接口。',
                )
          }
          onClose={() => open(null)}
        >
          <Form
            key={signIn}
            caption={
              signIn === 'register'
                ? text('Generate sign-in key', '生成登录密钥')
                : text('Sign in', '登录')
            }
            submit={login}
            secondary={
              <button
                className="btn btn-link"
                type="button"
                onClick={() => open(signIn === 'register' ? 'login' : 'register')}
              >
                {signIn === 'register'
                  ? text('Already have an account? Sign in', '已有账号？登录')
                  : text('New to DataSite? Sign up', '还没有账号？注册')}
              </button>
            }
          >
            {signIn === 'register' && (
              <>
                <p className="guide">
                  {text('Before you sign up, read our ', '请在注册前阅读')}
                  <a href="/legal/terms" className="text-ink underline">
                    {text('Terms of service', '服务条款')}
                  </a>
                  {text(' and ', '和')}
                  <a href="/legal/privacy" className="text-ink underline">
                    {text('Privacy policy', '隐私政策')}
                  </a>
                  {text('.', '。')}
                </p>
                <Field
                  title={text('Display name', '显示名称')}
                  name="name"
                  autoComplete="name"
                  maxLength={60}
                />
              </>
            )}
            <Field
              title={text('Email', '邮箱')}
              name="email"
              type="email"
              autoComplete="username"
              maxLength={200}
              placeholder="name@example.com"
            />
            {signIn === 'login' && (
              <>
                <Field
                  title={text('Sign-in key', '登录密钥')}
                  name="loginKey"
                  type="password"
                  autoComplete="current-password"
                  placeholder="ds_login_…"
                />
                <button
                  type="button"
                  className="text-sm text-ink underline"
                  onClick={() => open('restore')}
                >
                  {text('Use recovery key', '使用恢复密钥')}
                </button>
              </>
            )}
          </Form>
        </Modal>
      )}
      {saved && (
        <Secret
          account={saved.email}
          value={saved.step.loginKey}
          onDone={async () => {
            await confirmRegistration(saved)
            await enter()
          }}
          onCancel={() => save(null)}
        />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
