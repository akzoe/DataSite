import { useRef, useState } from 'react'
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CloudSun,
  Database,
  Globe2,
  Search,
  Terminal,
  Users,
  Check,
  KeyRound,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { CopyValue, Empty, Field, Form, Modal, Title } from '@/components/shared'
import { amount, api, ServerError, str, type Product, type Profile } from '@/lib/api'
import { cn } from '@/lib/utils'

const direct = new Map([
  ['earthquakes', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson'],
  [
    'population',
    'https://api.worldbank.org/v2/country/WLD/indicator/SP.POP.TOTL?format=json&per_page=5',
  ],
  ['weather-alerts', 'https://api.weather.gov/alerts/active/count'],
])

export type Actions = {
  profile: Profile | null
  products: Product[]
  start: () => void
  refresh: () => Promise<void>
}
function SymbolMark({ product: p }: { product: Product }) {
  const [Icon, style] = p.slug.includes('quake')
    ? ([Activity, 'bg-teal-50 text-teal-700'] as const)
    : p.slug.includes('population')
      ? ([Users, 'bg-sky-50 text-sky-700'] as const)
      : p.slug.includes('weather')
        ? ([CloudSun, 'bg-amber-50 text-amber-700'] as const)
        : ([Database, 'bg-slate-100 text-teal-700'] as const)
  return (
    <div className={cn('grid size-12 place-items-center rounded-xl', style)}>
      <Icon className="size-6" strokeWidth={1.8} />
    </div>
  )
}
export function Catalog({ products, profile, start, refresh }: Actions) {
  const [query, setQuery] = useState(''),
    [selected, setSelected] = useState<Product | null>(null)
  const list = products.filter((p) =>
    [p.title, p.source, p.description, p.slug, p.attribution].some((v) =>
      v.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  )
  return (
    <>
      <section className="relative isolate overflow-hidden rounded-2xl bg-teal-950 text-white">
        <img
          src="/network.svg"
          alt=""
          className="pointer-events-none absolute top-0 -right-48 -z-10 h-full max-w-none opacity-30 sm:-right-52 sm:opacity-60 md:-right-32 md:opacity-75 lg:-right-10 lg:opacity-100 xl:right-0"
        />
        <div className="px-6 py-10 sm:px-10 sm:py-12 lg:px-14 lg:py-14">
          <div className="mb-5 flex items-center gap-2 font-mono text-xs font-medium text-teal-200">
            <Globe2 className="size-4" /> DataSite / Data APIs
          </div>
          <h1 className="text-3xl leading-tight font-semibold sm:text-4xl lg:text-5xl">
            全球数据，一次接入
          </h1>
          <p className="mt-4 max-w-md text-sm leading-6 text-teal-50 sm:text-base">
            一个密钥访问多个数据源。逐次检查结果格式，24 小时内可重取原结果，同一请求只计费一次。
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              onClick={start}
              className="bg-teal-200 px-5 font-semibold text-teal-950 hover:bg-teal-100"
            >
              {profile ? '进入控制台' : '免费试用'}
              <ArrowRight />
            </Button>
            <Button
              size="lg"
              variant="ghost"
              asChild
              className="text-teal-50 hover:bg-teal-900 hover:text-white"
            >
              <a href="#docs">
                <BookOpen />
                开发文档
              </a>
            </Button>
          </div>
        </div>
      </section>
      <section className="mt-9 sm:mt-11">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-semibold sm:text-2xl">API 目录</h2>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-sm text-slate-600">
              {list.length}
            </span>
          </div>
          <label className="relative w-full sm:w-72">
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500" />
            <Input
              aria-label="搜索接口或数据源"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索接口或数据源"
              className="h-10 rounded-lg bg-white pl-9"
            />
          </label>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((p) => (
            <article
              key={p.slug}
              className="group relative flex flex-col rounded-xl border bg-white p-5 hover:border-teal-600 hover:shadow-sm sm:p-6"
            >
              <div className="flex items-start justify-between gap-4">
                <SymbolMark product={p} />
                <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs text-slate-600">
                  {p.currency === 'TST' ? '测试' : '正式'} · JSON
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
                  查看接口 <ArrowUpRight className="size-4" />
                </span>
              </div>
            </article>
          ))}
        </div>
        {list.length === 0 && (
          <Empty>
            {query ? (
              <>
                <span>未找到匹配的接口</span>
                <Button variant="outline" onClick={() => setQuery('')}>
                  清除搜索
                </Button>
              </>
            ) : (
              '暂无已发布的接口'
            )}
          </Empty>
        )}
      </section>
      {selected && (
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

function Snippet({ p }: { p: Product }) {
  const example = p.parameter ? { value: 'example' } : {}
  const code = [
    'REQUEST_ID=$(uuidgen)',
    'curl -X POST ' + location.origin + '/v1/' + p.slug,
    '  -H "Authorization: Bearer $DATASITE_KEY"',
    '  -H "Idempotency-Key: $REQUEST_ID"',
    '  -H "Content-Type: application/json"',
    "  -d '" + JSON.stringify(example) + "'",
  ]
  const command = code[0] + '\n' + code.slice(1).join(' \\' + '\n')
  return (
    <div className="overflow-hidden rounded-xl bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-700 px-4 py-2">
        <div className="flex items-center gap-2 font-mono text-xs">
          <Terminal className="size-4 text-teal-200" />
          cURL
        </div>
        <CopyValue label="复制命令" value={command} />
      </div>
      <pre className="p-4 text-teal-100">{command}</pre>
    </div>
  )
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
  const official = p.currency === 'TST' ? direct.get(p.slug) : null
  const marker = 'datasite:pending:' + profile?.member.id + ':' + p.slug
  const [pending, remember] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(marker)
    } catch {
      return null
    }
  })
  const nonce = useRef(pending ?? crypto.randomUUID())
  function clear() {
    if (sessionStorage.getItem(marker) === nonce.current) sessionStorage.removeItem(marker)
    remember(null)
    nonce.current = crypto.randomUUID()
  }
  async function submit(form: FormData) {
    setResult(null)
    try {
      sessionStorage.setItem(marker, nonce.current)
    } catch {
      throw new Error('浏览器无法保留请求编号。请启用会话存储，或使用上方命令调用。')
    }
    try {
      const data = await api('/v1/' + p.slug, p.parameter ? { value: str(form, 'value') } : {}, 'POST', {
        Authorization: 'Bearer ' + str(form, 'key'),
        'Idempotency-Key': nonce.current,
      })
      setResult(data)
      clear()
    } catch (e) {
      const definitive =
        e instanceof ServerError &&
        ['upstream_failed', 'upstream_timeout', 'expired_hold', 'result_expired'].includes(e.code)
      const rejected = e instanceof ServerError && e.status < 500 && e.code !== 'in_progress'
      if (definitive || (!pending && rejected)) clear()
      else remember(nonce.current)
      throw e
    } finally {
      void refresh()
    }
  }
  const hasKey = profile?.keys.some((k) => !k.revoked_at && k.currency === p.currency)
  return (
    <Modal wide onClose={close} title={p.title} description={p.description}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded bg-teal-50 px-2 py-1 font-mono font-medium text-teal-800">POST</span>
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
            {p.parameter
              ? '请求体的 value 会作为上游参数 ' + p.parameter + ' 发送。'
              : '不需要查询参数，请发送空 JSON 对象。'}
            数据位于{' '}
            <code>data{Number.isNaN(Number(p.field)) ? '.' + p.field : '[' + p.field + ']'}</code>。
          </p>
        </div>
        <Snippet p={p} />
        {hasKey ? (
          <Form
            key={p.slug}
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
            {p.parameter && <Field name="value" title={'参数 · ' + p.parameter} maxLength={80} />}
            {pending && (
              <div className="rounded-md bg-amber-50 p-3 text-sm leading-6 break-all text-amber-950">
                <p>
                  上次结果未确认。使用原密钥和参数重试，同一编号只扣一次。请求编号 <code>{pending}</code>
                </p>
                <button type="button" className="mt-2 underline" onClick={clear}>
                  我已核对账本，改用新编号（另行计费）
                </button>
              </div>
            )}
          </Form>
        ) : (
          <Button
            onClick={() => {
              close()
              start()
            }}
          >
            <KeyRound />
            {profile ? '去控制台创建密钥' : '注册并试用'}
          </Button>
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
          <Button variant="outline" onClick={start}>
            {profile ? '进入控制台' : '注册账号'}
            <ArrowRight />
          </Button>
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
              <Snippet p={item} />
              <p className="guide">
                {item.parameter
                  ? '用 value 传入 ' + item.parameter + '，最长 80 个字符。'
                  : '请求体为 {}。'}{' '}
                返回值含 <code>data</code>、来源 <code>source</code>、订单编号 <code>requestId</code>
                、币种 <code>currency</code> 和扣费 <code>charged</code>
                。扣费以百分之一单位的整数表示，例如 3 代表 {amount(3, item.currency)}。
              </p>
            </>
          ) : (
            <Empty>暂无已发布接口</Empty>
          )}
        </section>
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">3. 安全重试和对账</h2>
          <p className="guide">
            每个新请求使用唯一的 <code>Idempotency-Key</code>，建议使用 UUID。网络中断、收到 503 或 409
            in_progress 时，保留原编号、参数和密钥，稍后只重跑 curl 部分。成功结果保留 24
            小时，过期后返回 410，同一编号不会再次扣费。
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
            上游响应上限为 64 KiB，等待上限为 8 秒。中断的冻结记录超过 120
            秒后可由后台释放，自动任务每两分钟检查一次。可在控制台用原请求编号或订单编号核对明细。
          </p>
        </section>
      </div>
    </div>
  )
}
