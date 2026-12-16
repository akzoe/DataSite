import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowRight, LogOut, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Feedback, Field, Form, Modal, Secret } from '@/components/shared'
import { Catalog, Docs } from '@/pages/Catalog'
import { Dashboard } from '@/pages/Dashboard'
import { OperatorPanel } from '@/pages/Operations'
import { api, describe, ServerError, str, type Catalog as Data, type Profile } from '@/lib/api'
import { cn } from '@/lib/utils'
import './styles.css'

function route() {
  return location.hash.slice(1) || 'catalog'
}

function App() {
  const [page, navigate] = useState(route)
  const [profile, who] = useState<Profile | null>(null),
    [catalog, list] = useState<Data | null>(null)
  const [signIn, open] = useState<'login' | 'register' | null>(null),
    [error, warn] = useState('')
  const [saved, save] = useState<{ key: string; email: string } | null>(null)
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
    const go = () => {
      navigate(route())
      window.scrollTo(0, 0)
      void refresh()
    }
    window.addEventListener('hashchange', go)
    void refresh()
    return () => window.removeEventListener('hashchange', go)
  }, [refresh])
  function start() {
    if (profile) location.hash = 'dashboard'
    else open('register')
  }
  async function enter() {
    open(null)
    save(null)
    await refresh()
    location.hash = 'dashboard'
  }
  async function login(form: FormData) {
    const email = str(form, 'email')
    if (signIn === 'register') {
      const { loginKey } = await api<{ loginKey: string }>('/api/auth/register', {
        email,
        name: str(form, 'name'),
      })
      open(null)
      save({ key: loginKey, email })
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
      location.hash = 'catalog'
      await refresh()
    } catch (e) {
      warn(describe(e))
    }
  }
  const links = [
    ['catalog', 'API 目录'],
    ['docs', '开发文档'],
  ]
  if (profile) links.push(['dashboard', '控制台'])
  if (profile?.member.operator) links.push(['ops', '运营管理'])
  const common = { profile, products: catalog?.products ?? [], start, refresh }
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-white">
        <div className="shell flex flex-wrap items-center gap-x-6 lg:gap-x-12">
          <a href="#catalog" className="flex h-16 items-center gap-2 text-xl font-bold sm:h-18">
            <img src="/icon.svg" alt="" className="size-8" />
            DataSite
          </a>
          <nav
            aria-label="主导航"
            className="order-3 flex w-full items-stretch gap-5 overflow-x-auto sm:order-none sm:w-auto sm:gap-6 lg:gap-8"
          >
            {links.map(([id, name]) => (
              <a
                key={id}
                href={'#' + id}
                aria-current={page === id ? 'page' : undefined}
                className={cn(
                  'flex h-11 shrink-0 items-center border-b-2 border-transparent text-sm font-medium text-slate-600 hover:text-teal-800 sm:h-18',
                  page === id && 'border-teal-700 text-teal-800',
                )}
              >
                {name}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {profile ? (
              <>
                <button
                  className="flex items-center gap-2 rounded-lg text-sm font-medium"
                  onClick={start}
                >
                  <span className="grid size-8 place-items-center rounded-full bg-teal-100 font-semibold text-teal-900">
                    {profile.member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="hidden max-w-32 truncate lg:block">{profile.member.name}</span>
                </button>
                <Button
                  aria-label="退出登录"
                  title="退出登录"
                  variant="ghost"
                  size="icon"
                  onClick={() => void logout()}
                >
                  <LogOut />
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={() => open('login')}>
                  登录
                </Button>
                <Button onClick={() => open('register')}>
                  免费注册
                  <ArrowRight />
                </Button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="shell grow py-6 sm:py-9">
        {error && (
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <Feedback error={error} />
            <Button variant="outline" onClick={() => void refresh()}>
              重试
            </Button>
          </div>
        )}
        {!catalog ? (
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
        ) : page === 'docs' ? (
          <Docs {...common} />
        ) : page === 'ops' && profile?.member.operator ? (
          <OperatorPanel refresh={refresh} />
        ) : page === 'dashboard' && profile ? (
          <Dashboard profile={profile} refresh={refresh} />
        ) : (
          <Catalog {...common} />
        )}
      </main>
      <footer className="mt-6 border-t bg-white">
        <div className="shell flex flex-wrap items-center justify-between gap-4 py-6 text-xs text-slate-600 sm:text-sm">
          <span className="flex items-center gap-2">
            <img alt="" src="/icon.svg" className="size-5" />
            DataSite
          </span>
          <span className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-teal-700" />
            {catalog?.currency ? '正式余额与测试点独立结算' : '测试点仅用于试用，不涉及真实扣款'}
          </span>
        </div>
      </footer>
      {signIn && (
        <Modal
          title={signIn === 'register' ? '创建账号' : '登录 DataSite'}
          description={
            signIn === 'register'
              ? '注册后请保存系统生成的登录密钥。可在控制台免费领取 1.00 测试点。'
              : '使用注册时保存的登录密钥。API 密钥仅用于调用数据接口。'
          }
          onClose={() => open(null)}
        >
          <Form
            key={signIn}
            caption={signIn === 'register' ? '创建账号' : '登录'}
            submit={login}
            secondary={
              <Button
                type="button"
                variant="link"
                onClick={() => open(signIn === 'register' ? 'login' : 'register')}
              >
                {signIn === 'register' ? '已有账号，去登录' : '还没有账号？注册'}
              </Button>
            }
          >
            {signIn === 'register' && (
              <Field title="显示名称" name="name" autoComplete="name" maxLength={60} />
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
      {saved && <Secret account={saved.email} value={saved.key} onDone={() => void enter()} />}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
