import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, ChevronRight, Headphones, LogOut, Search } from 'lucide-react'
import { Restore } from '@/components/Account'
import { permitted } from '../shared/roles'
import { Feedback, Field, Form, Modal, Secret } from '@/components/shared'
import { Catalog, Docs, SitePage } from '@/pages/Catalog'
import { pages, Trust } from '@/pages/Trust'
import { Pricing } from '@/pages/Pricing'
import { Dashboard } from '@/pages/Dashboard'
import { OperatorPanel } from '@/pages/Operations'
import { api, describe, ServerError, str, type Status, type Profile } from '@/lib/api'
import { categories, scraperTabs, route, shopLink, accountTabs, operatorTabs } from '@/lib/navigation'
import { loadMarket, siteUrl, type Market } from '@/lib/market'
import { OrderDetails } from '@/pages/Orders'
import './styles.css'

type Prepared = { loginKey: string; proof: string }
const Workspace = lazy(() => import('@/pages/Workspace'))
const initialDescription = document.querySelector<HTMLMetaElement>('meta[name=description]')!.content

function App() {
  const [current, navigate] = useState(route)
  const previous = useRef(location.href)
  const page = current.section
  const [profile, who] = useState<Profile | null>(null)
  const [status, setStatus] = useState<Status>()
  const [store, setStore] = useState<Market>()
  const cached = useRef<Awaited<ReturnType<typeof loadMarket>> | null>(null)
  const [signIn, open] = useState<'login' | 'register' | 'restore' | null>(null),
    [error, warn] = useState('')
  const [saved, save] = useState<{ name: string; email: string; step: Prepared } | null>(null)
  const info = pages.find((p) => p.id === current.path)
  const category = [...categories, ...scraperTabs].find((c) => c.path === current.path)
  const tab =
    [...accountTabs, ...operatorTabs].find((t) => t.path === current.path) ??
    (current.order
      ? page === 'ops'
        ? operatorTabs.find((t) => t.path === 'ops/orders')
        : accountTabs[0]
      : undefined)
  const operation = current.item ? store?.lookup.get(current.item) : undefined
  const site = current.site ? store?.sites.get(current.site) : undefined
  const observed = useRef(new Set<string>())
  const event = current.query
    ? 'search'
    : operation?.product.official
      ? 'view_public'
      : operation?.product.directoryId && operation.product.currency === 'TST'
        ? 'view_directory'
        : null
  const account = profile?.observing ? profile.member.id : null
  useEffect(() => {
    if (!account || !event) return
    const key = account + ':' + event
    if (observed.current.has(key)) return
    observed.current.add(key)
    void api('/api/me/interest', { event, account }).catch(() => observed.current.delete(key))
  }, [account, event])
  const needsMarket = ['catalog', 'home', 'sites', 'apis', 'docs'].includes(page)
  const detail = !!current.item || page === 'apis' || page === 'sites'
  const title =
    operation?.title ??
    (site ? site.name + ' API' : undefined) ??
    info?.title ??
    category?.label ??
    (tab && (page === 'ops' ? '运营管理' : '控制台')) ??
    (current.path === 'pricing'
      ? '价格与套餐'
      : current.path === 'docs'
        ? '开发文档'
        : current.path === 'home'
          ? ''
          : undefined)
  useEffect(() => {
    document.title = title
      ? [current.order ? '订单详情' : tab?.label, title, info?.name, 'DataSite']
          .filter(Boolean)
          .join(' · ')
      : 'DataSite · 数据商城'
    document.querySelector<HTMLMetaElement>('meta[name=description]')!.content =
      operation?.description ??
      (site
        ? site.name + ' 的 ' + site.items.length + ' 个 API。选择数据类型，查看参数、响应和调用示例。'
        : initialDescription)
    const href = operation?.href ?? (site ? siteUrl(site.key) : null)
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
  }, [info, title, tab, current, operation, site, page])
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++generation.current
    try {
      const needsStore = ['catalog', 'home', 'sites', 'apis', 'docs'].includes(route().section)
      let data = cached.current
      let state: Status
      if (needsStore && !data) {
        data = await loadMarket()
        state = data.catalog
      } else {
        state = await api<Status>('/api/status')
        if (needsStore && data?.catalog.revision !== state.revision) {
          data = await loadMarket()
          state = data.catalog
        }
      }
      const me = state.sessionPresent
        ? await api<Profile>('/api/me').catch((e) => {
            if (e instanceof ServerError && e.status === 401) return null
            throw e
          })
        : null
      if (id === generation.current) {
        cached.current = data
        setStore(data?.market)
        setStatus(state)
        who(me)
        warn('')
      }
    } catch (e) {
      if (id === generation.current) warn(describe(e))
    }
  }, [])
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
      if (!/^\/(?:sites\/|apis\/|$)/.test(a.pathname)) return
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
  }, [page, refresh])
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
      const step = await api<Prepared>('/api/auth/register', { email, name, step: 'prepare' })
      open(null)
      save({ name, email, step })
    } else {
      await api('/api/auth/login', { email, loginKey: str(form, 'loginKey') })
      await enter()
    }
  }
  async function logout() {
    try {
      await api('/api/auth/logout', {})
      generation.current++
      who(null)
      if (route().section === 'home') await refresh()
      else location.hash = 'home'
    } catch (e) {
      warn(describe(e))
    }
  }
  const links = [
    ['home', '商城首页'],
    ['catalog', '全部商品'],
    ['catalog/scrapers', '采集器'],
    ['pricing', '价格'],
    ['docs', '开发文档'],
  ]
  if (profile?.member.operator)
    links.push([operatorTabs.find((t) => permitted(profile.member.role, t.path))!.path, '运营管理'])
  const common = {
    quota: status?.sponsorship!,
    profile,
    start,
    refresh,
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-white">
        <div className="shell flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-3 sm:py-4">
          <a
            href="/#home"
            className="flex shrink-0 items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl"
          >
            <img src="/icon.svg" alt="" className="size-8 sm:size-9" />
            DataSite
            <span className="ml-1 hidden border-l pl-3 text-base font-semibold tracking-wider text-teal-800 lg:inline">
              数据商城
            </span>
          </a>
          <form
            role="search"
            className="order-last flex h-10 w-full overflow-hidden rounded-lg border border-teal-700 bg-white focus-within:ring-2 focus-within:ring-teal-700/25 sm:order-none sm:h-11 sm:max-w-xl sm:flex-1"
            onSubmit={(e) => {
              e.preventDefault()
              const q = str(new FormData(e.currentTarget), 'q')
              const match = store?.lookup.get(q) ?? store?.lookup.get('api:' + q.replace(/^\/v1\//, ''))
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
            <Search className="my-auto ml-3 size-4 shrink-0 text-slate-500" />
            <input
              key={current.path + '?' + current.query}
              defaultValue={current.query}
              type="search"
              name="q"
              maxLength={400}
              aria-label="搜索数据商品"
              placeholder="搜索网站或数据"
              className="min-w-0 flex-1 px-2.5 text-base focus:outline-none md:text-sm"
            />
            <button className="bg-teal-800 px-4 text-sm font-semibold text-white hover:bg-teal-900 md:px-6">
              搜索
            </button>
          </form>
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {profile ? (
              <>
                <a
                  href="/#dashboard"
                  className="flex items-center gap-2 rounded-lg text-sm font-medium hover:text-teal-800"
                  aria-current={page === 'dashboard' ? 'page' : undefined}
                >
                  <span
                    aria-hidden="true"
                    className="grid size-8 place-items-center rounded-full bg-teal-100 font-semibold text-teal-900"
                  >
                    {profile.member.name.slice(0, 1).toUpperCase()}
                  </span>
                  控制台
                </a>
                <button
                  className="btn btn-ghost btn-icon"
                  aria-label="退出登录"
                  title="退出登录"
                  onClick={() => void logout()}
                >
                  <LogOut />
                </button>
              </>
            ) : (
              <>
                <button className="btn btn-ghost px-2 sm:px-4" onClick={() => open('login')}>
                  登录
                </button>
                <button className="btn btn-primary px-3" onClick={() => open('register')}>
                  免费注册
                  <ArrowRight className="hidden sm:block" />
                </button>
              </>
            )}
          </div>
        </div>
        <nav
          aria-label="主导航"
          className="shell flex flex-wrap items-center gap-x-3 text-xs min-[370px]:text-[13px] sm:gap-x-6 sm:text-sm"
        >
          {links.map(([id, name]) => {
            const active =
              id === 'catalog'
                ? (page === 'catalog' && !current.path.startsWith('catalog/scrapers')) || detail
                : id === current.path ||
                  id === page ||
                  (id === 'catalog/scrapers' && current.path.startsWith('catalog/scrapers/'))
            return (
              <a
                key={id}
                href={'/#' + id}
                aria-current={active ? 'page' : undefined}
                className="inline-flex h-11 items-center gap-1.5 border-b-2 border-transparent font-medium whitespace-nowrap text-slate-600 hover:text-teal-800 aria-[current=page]:border-teal-700 aria-[current=page]:text-teal-800"
              >
                {name}
              </a>
            )
          })}
          <a
            href="/#contact"
            className="ml-auto hidden items-center gap-1.5 text-slate-600 hover:text-teal-800 sm:inline-flex"
            aria-current={page === 'contact' ? 'page' : undefined}
          >
            <Headphones className="size-4" />
            联系我们
          </a>
        </nav>
      </header>
      <main className="shell grow py-5 sm:py-7">
        {title && !detail && (
          <nav
            aria-label="面包屑"
            className="mb-5 flex flex-wrap items-center gap-2 text-sm text-slate-500"
          >
            <a href="/#home" className="hover:text-teal-800">
              商城首页
            </a>
            <ChevronRight className="size-3.5" />
            {category && category.path !== 'catalog' && (
              <>
                <a href="/#catalog" className="hover:text-teal-800">
                  全部商品
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            {current.path.startsWith('catalog/scrapers/') && (
              <>
                <a href={shopLink('catalog/scrapers', current.query)} className="hover:text-teal-800">
                  采集器
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            <span className="text-slate-800">{title}</span>
            {(tab || current.query) && (
              <>
                <ChevronRight className="size-3.5" />
                <span className="min-w-0 wrap-anywhere">
                  {tab?.label ?? '搜索「' + current.query + '」'}
                </span>
              </>
            )}
          </nav>
        )}
        {error && !info && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <Feedback error={error} />
            <button className="btn btn-outline" onClick={() => void refresh()}>
              重试
            </button>
          </div>
        )}
        {info ? (
          <Trust key={location.hash} page={info} />
        ) : !status || (needsMarket && !store) ? (
          !error && (
            <div role="status" aria-label="正在加载" className="space-y-6">
              <div className="h-72 rounded-xl bg-slate-100" />
              <div className="grid grid-cols-3 gap-5">
                {[1, 2, 3].map((x) => (
                  <div key={x} className="h-52 rounded-xl bg-slate-100" />
                ))}
              </div>
            </div>
          )
        ) : operation ? (
          <Suspense fallback={<p role="status">正在加载接口…</p>}>
            <Workspace {...common} op={operation} market={store!} key={operation.href} />
          </Suspense>
        ) : site ? (
          <SitePage {...common} site={site} />
        ) : detail || title === undefined ? (
          <section>
            <h1 className="mb-4 text-xl font-semibold">页面不存在</h1>
            <a href="/#catalog" className="btn btn-primary">
              浏览全部商品
            </a>
          </section>
        ) : tab && !profile ? (
          <section className="rounded-xl border bg-white p-8 text-center">
            <h1 className="mb-4 text-xl font-semibold">请先登录以查看{tab.label}</h1>
            <button className="btn btn-primary" onClick={() => open('login')}>
              登录 DataSite
            </button>
          </section>
        ) : page === 'ops' && !profile?.member.operator ? (
          <p role="alert">此账号没有运营权限。</p>
        ) : current.order && profile ? (
          <OrderDetails
            id={current.order}
            operator={page === 'ops'}
            key={profile.member.id + current.path}
          />
        ) : page === 'pricing' ? (
          <Pricing {...common} />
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
          <Dashboard
            quota={common.quota}
            path={current.path}
            key={profile.member.id}
            profile={profile}
            refresh={refresh}
          />
        ) : (
          <Catalog {...common} market={store!} current={current} />
        )}
      </main>
      <footer className="mt-6 border-t bg-white">
        <div className="shell flex flex-wrap items-center justify-between gap-4 py-6 text-xs text-slate-600 sm:text-sm">
          <span className="flex items-center gap-2">
            <img alt="" src="/icon.svg" className="size-5" />© 2026 DataSite
          </span>
          <nav
            className="grid w-full grid-cols-2 gap-x-4 gap-y-4 border-t pt-5 sm:grid-cols-3 lg:grid-cols-6"
            aria-label="网站信息"
          >
            {pages.map((p) => (
              <a
                key={p.id}
                href={'/#' + p.id}
                aria-current={page === p.id ? 'page' : undefined}
                className="group text-sm text-slate-700 hover:text-teal-800 aria-[current=page]:font-semibold"
              >
                <span className="group-hover:underline">{p.title}</span>
                <span lang="en" className="mt-1 block text-xs font-normal text-slate-500">
                  {p.name}
                </span>
              </a>
            ))}
          </nav>
        </div>
      </footer>
      {signIn === 'restore' && <Restore close={() => open(null)} done={() => open('login')} />}
      {(signIn === 'login' || signIn === 'register') && (
        <Modal
          title={signIn === 'register' ? '创建账号' : '登录 DataSite'}
          description={
            signIn === 'register'
              ? '先保存系统生成的登录密钥，确认后才创建账号。注册后可以领取 1.00 测试点。'
              : '使用注册时保存的登录密钥。API 密钥仅用于调用数据接口。'
          }
          onClose={() => open(null)}
        >
          <Form
            key={signIn}
            caption={signIn === 'register' ? '生成登录密钥' : '登录'}
            submit={login}
            secondary={
              <button
                className="btn btn-link"
                type="button"
                onClick={() => open(signIn === 'register' ? 'login' : 'register')}
              >
                {signIn === 'register' ? '已有账号，去登录' : '还没有账号？注册'}
              </button>
            }
          >
            {signIn === 'register' && (
              <>
                <p className="guide">
                  请在注册前阅读{' '}
                  <a href="/#terms" className="text-teal-800 underline">
                    服务条款
                  </a>{' '}
                  和{' '}
                  <a href="/#privacy" className="text-teal-800 underline">
                    隐私政策
                  </a>
                  。
                </p>
                <Field title="显示名称" name="name" autoComplete="name" maxLength={60} />
              </>
            )}
            <Field
              title="邮箱"
              name="email"
              type="email"
              autoComplete="username"
              maxLength={200}
              placeholder="name@example.com"
            />
            {signIn === 'login' && (
              <>
                <Field
                  title="登录密钥"
                  name="loginKey"
                  type="password"
                  autoComplete="current-password"
                  placeholder="ds_login_…"
                />
                <button
                  type="button"
                  className="text-sm text-teal-800 underline"
                  onClick={() => open('restore')}
                >
                  使用恢复密钥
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
            await api('/api/auth/register', saved)
            await enter()
          }}
          onCancel={() => save(null)}
        />
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
