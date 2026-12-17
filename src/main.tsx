import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, ChevronRight, Headphones, LogOut, Search, ShieldCheck } from 'lucide-react'
import { Feedback, Field, Form, Modal, Secret } from '@/components/shared'
import { Catalog, Docs } from '@/pages/Catalog'
import { pages, Trust } from '@/pages/Trust'
import { Pricing } from '@/pages/Pricing'
import { Dashboard } from '@/pages/Dashboard'
import { OperatorPanel } from '@/pages/Operations'
import { api, describe, ServerError, str, type Catalog as Data, type Profile } from '@/lib/api'
import { categories, scraperTabs, route, shopLink, accountTabs, operatorTabs } from '@/lib/navigation'
import './styles.css'

type Prepared = { loginKey: string; proof: string }
function App() {
  const [current, navigate] = useState(route)
  const page = current.section
  const [profile, who] = useState<Profile | null>(null),
    [catalog, list] = useState<Data | null>(null)
  const [signIn, open] = useState<'login' | 'register' | null>(null),
    [error, warn] = useState('')
  const [saved, save] = useState<{ name: string; email: string; step: Prepared } | null>(null)
  const info = pages.find((p) => p.id === current.path)
  const category = [...categories, ...scraperTabs].find((c) => c.path === current.path)
  const tab = [...accountTabs, ...operatorTabs].find((t) => t.path === current.path)
  const title =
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
      ? [tab?.label, title, info?.name, 'DataSite'].filter(Boolean).join(' · ')
      : 'DataSite · 数据商城'
  }, [info, title, tab])
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const id = ++generation.current
    try {
      const items = await api<Data>('/api/catalog')
      const me = items.sessionPresent
        ? await api<Profile>('/api/me').catch((e) => {
            if (e instanceof ServerError && e.status === 401) return null
            throw e
          })
        : null
      if (id === generation.current) {
        list(items)
        who(me)
        warn('')
      }
    } catch (e) {
      if (id === generation.current) warn(describe(e))
    }
  }, [])
  useEffect(() => {
    const go = (e: HashChangeEvent) => {
      const previous = route(new URL(e.oldURL).hash)
      const next = route()
      navigate(next)
      const sameList =
        previous.path === next.path && previous.query === next.query && previous.page === next.page
      if (sameList && (previous.item || next.item)) {
        if (next.item && !previous.item) history.replaceState({ fromList: true }, '')
        return
      }
      open(null)
      if (previous.section !== next.section || next.section === 'catalog') window.scrollTo(0, 0)
      if (previous.section !== next.section) void refresh()
    }
    window.addEventListener('hashchange', go)
    void refresh()
    return () => window.removeEventListener('hashchange', go)
  }, [refresh])
  function start() {
    if (profile) location.hash = 'dashboard'
    else open('register')
  }
  async function goTo(target: string) {
    // Hash changes already refresh the catalog and profile.
    if (route().section === target) await refresh()
    else location.hash = target
  }
  async function enter() {
    open(null)
    save(null)
    await goTo(page === 'ops' ? 'ops' : 'dashboard')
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
      await goTo('home')
    } catch (e) {
      warn(describe(e))
    }
  }
  const links = [
    ['home', '商城首页'],
    ['catalog', '全部商品'],
    ['catalog/available', '可调用 API'],
    ['pricing', '价格'],
    ['docs', '开发文档'],
  ]
  if (profile?.member.operator) links.push(['ops', '运营管理'])
  const common = {
    quota: catalog?.sponsorship,
    profile,
    products: catalog?.products ?? [],
    start,
    refresh,
  }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-white">
        <div className="shell flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5 py-3 sm:py-4">
          <a
            href="#home"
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
              location.hash = shopLink('catalog', q)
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
              placeholder="搜索商品、网站或 ID"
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
                  href="#dashboard"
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
                ? page === 'catalog' && current.path !== 'catalog/available'
                : id === current.path || id === page
            return (
              <a
                key={id}
                href={'#' + id}
                aria-current={active ? 'page' : undefined}
                className="inline-flex h-11 items-center gap-1.5 border-b-2 border-transparent font-medium whitespace-nowrap text-slate-600 hover:text-teal-800 aria-[current=page]:border-teal-700 aria-[current=page]:text-teal-800"
              >
                {name}
              </a>
            )
          })}
          <a
            href="#contact"
            className="ml-auto hidden items-center gap-1.5 text-slate-600 hover:text-teal-800 sm:inline-flex"
            aria-current={page === 'contact' ? 'page' : undefined}
          >
            <Headphones className="size-4" />
            联系我们
          </a>
        </nav>
      </header>
      <main className="shell grow py-5 sm:py-7">
        {title && (
          <nav
            aria-label="面包屑"
            className="mb-5 flex flex-wrap items-center gap-2 text-sm text-slate-500"
          >
            <a href="#home" className="hover:text-teal-800">
              商城首页
            </a>
            <ChevronRight className="size-3.5" />
            {category && category.path !== 'catalog' && (
              <>
                <a href="#catalog" className="hover:text-teal-800">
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
          <Trust page={info} />
        ) : !catalog ? (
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
        ) : title === undefined ? (
          <section>
            <h1 className="mb-4 text-xl font-semibold">页面不存在</h1>
            <a href="#catalog" className="btn btn-primary">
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
        ) : page === 'pricing' ? (
          <Pricing {...common} />
        ) : page === 'docs' ? (
          <Docs {...common} />
        ) : page === 'ops' && profile?.member.operator ? (
          <OperatorPanel
            path={current.path}
            key={profile.member.id}
            memberId={profile.member.id}
            refresh={refresh}
          />
        ) : page === 'dashboard' && profile ? (
          <Dashboard path={current.path} key={profile.member.id} profile={profile} refresh={refresh} />
        ) : (
          <Catalog {...common} current={current} />
        )}
      </main>
      <footer className="mt-6 border-t bg-white">
        <div className="shell flex flex-wrap items-center justify-between gap-4 py-6 text-xs text-slate-600 sm:text-sm">
          <span className="flex items-center gap-2">
            <img alt="" src="/icon.svg" className="size-5" />© 2026 DataSite
          </span>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-teal-700" />
            {catalog?.currency ? '正式余额与测试点独立结算' : '测试点仅用于试用，不涉及真实扣款'}
          </span>
          <nav
            className="grid w-full grid-cols-2 gap-x-4 gap-y-4 border-t pt-5 sm:grid-cols-3 lg:grid-cols-6"
            aria-label="网站信息"
          >
            {pages.map((p) => (
              <a
                key={p.id}
                href={'#' + p.id}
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
      {signIn && (
        <Modal
          title={signIn === 'register' ? '创建账号' : '登录 DataSite'}
          description={
            signIn === 'register'
              ? '先保存系统生成的登录密钥，确认后才创建账号。可在控制台免费领取 1.00 测试点。'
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
                  <a href="#terms" className="text-teal-800 underline">
                    服务条款
                  </a>{' '}
                  和{' '}
                  <a href="#privacy" className="text-teal-800 underline">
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
              <Field
                title="登录密钥"
                name="loginKey"
                type="password"
                autoComplete="current-password"
                placeholder="ds_login_…"
              />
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
