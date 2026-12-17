import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChevronRight, LogOut } from 'lucide-react'
import { Restore } from '@/components/Account'
import { permitted } from '../shared/roles'
import { Feedback, Field, Form, Modal, Secret } from '@/components/shared'
import { Catalog, Docs, SitePage, ProductSearch } from '@/pages/Catalog'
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
    ['catalog', '全部商品'],
    ['catalog/scrapers', '采集器'],
    ['pricing', '价格'],
    ['docs', '开发文档'],
  ]
  if (profile?.member.operator)
    links.push([operatorTabs.find((t) => permitted(profile.member.role, t.path))!.path, '运营管理'])
  else links.push(['contact', '联系我们'])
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
        跳至主要内容
      </a>
      <header className="border-b">
        <div className="shell vbg-custom-header">
          <a href="/#home" aria-label="商城首页" className="vbg-custom-wordmark">
            <img src="/icon.svg" alt="" width="28" height="28" />
            DataSite
          </a>
          <nav aria-label="主导航" className="vbg-custom-nav">
            {links.map(([id, name]) => {
              const active =
                id === 'catalog'
                  ? (page === 'catalog' && !current.path.startsWith('catalog/scrapers')) || detail
                  : (page === 'ops' && id.startsWith('ops/')) ||
                    id === current.path ||
                    id === page ||
                    (id === 'catalog/scrapers' && current.path.startsWith('catalog/scrapers/'))
              return (
                <a
                  key={id}
                  href={'/#' + id}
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
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1} data-home={home} className="shell vbg-custom-main grow">
        {title && !detail && (
          <nav aria-label="面包屑" className="mb-5 flex flex-wrap items-center gap-2 text-sm text-muted">
            <a href="/#home" className="hover:text-ink">
              商城首页
            </a>
            <ChevronRight className="size-3.5" />
            {category && category.path !== 'catalog' && (
              <>
                <a href="/#catalog" className="hover:text-ink">
                  全部商品
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            {current.path.startsWith('catalog/scrapers/') && (
              <>
                <a href={shopLink('catalog/scrapers', current.query)} className="hover:text-ink">
                  采集器
                </a>
                <ChevronRight className="size-3.5" />
              </>
            )}
            <span className="text-ink">{title}</span>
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
              <div className="h-72 rounded-lg bg-subtle" />
              <div className="grid grid-cols-3 gap-5">
                {[1, 2, 3].map((x) => (
                  <div key={x} className="h-52 rounded-lg bg-subtle" />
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
            <h1 className="mb-4 text-xl font-medium">页面不存在</h1>
            <a href="/#catalog" className="btn btn-primary">
              浏览全部商品
            </a>
          </section>
        ) : tab && !profile ? (
          <section className="rounded-lg border bg-canvas p-8 text-center">
            <h1 className="mb-4 text-xl font-medium">请先登录以查看{tab.label}</h1>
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
      <footer className="border-t">
        <div className="shell flex flex-wrap items-start justify-between gap-6 py-10 text-sm text-muted">
          <span className="flex items-center gap-2">
            <img alt="" src="/icon.svg" className="size-5" />© 2026 DataSite
          </span>
          <nav
            className="grid w-full grid-cols-2 gap-6 sm:grid-cols-3 lg:w-auto lg:grid-cols-6"
            aria-label="网站信息"
          >
            {pages.map((p) => (
              <a
                key={p.id}
                href={'/#' + p.id}
                aria-current={page === p.id ? 'page' : undefined}
                className="group text-sm text-ink aria-[current=page]:font-medium"
              >
                <span className="group-hover:underline">{p.title}</span>
                <span lang="en" className="mt-1 block text-xs font-normal text-muted">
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
              ? '生成并保存登录密钥，确认后完成注册。每个账号可领取一次 1.00 测试点。'
              : '请输入注册邮箱和登录密钥。API 密钥只能用于调用接口。'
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
                {signIn === 'register' ? '已有账号？登录' : '还没有账号？注册'}
              </button>
            }
          >
            {signIn === 'register' && (
              <>
                <p className="guide">
                  请在注册前阅读{' '}
                  <a href="/#terms" className="text-ink underline">
                    服务条款
                  </a>{' '}
                  和{' '}
                  <a href="/#privacy" className="text-ink underline">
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
                  className="text-sm text-ink underline"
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
