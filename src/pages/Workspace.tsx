import { useEffect, useState } from 'react'
import { ChevronRight, FileCode2, Terminal } from 'lucide-react'
import { CopyValue, Field } from '@/components/shared'
import { Console } from '@/components/Console'
import { amount, describe } from '@/lib/api'
import { quotaInfo, siteUrl, sponsored, type Actions, type Market, type Operation } from '@/lib/market'
import { requestExample, type Language, type Method } from '@/lib/examples'
import {
  contract,
  descriptions,
  formValues,
  inputHelp,
  inputLabel,
  issueText,
  kinds,
  prepareInput,
  reference,
  serialize,
  type Contract,
  type Reference,
  type Values,
} from '@/lib/contract'
import { parseObject, type InputField } from '../../shared/parameters'
import { OperationList, ReturnLink } from './Catalog'

type Props = Actions & { op: Operation; market: Market }

export default function Workspace(props: Props) {
  const [ref, load] = useState<Reference>()
  const [error, warn] = useState('')
  const scrape = props.op.category === 'scrapers'
  useEffect(() => {
    if (!scrape || error) return
    let current = true
    reference().then(
      (r) => {
        if (current) load(r)
      },
      (e) => {
        if (current) warn(describe(e))
      },
    )
    return () => {
      current = false
    }
  }, [scrape, error])
  if (error)
    return (
      <div className="space-y-3">
        <p role="alert">参数与返回字段加载失败。{error}</p>
        <button className="btn btn-outline" onClick={() => warn('')}>
          重试
        </button>
      </div>
    )
  if (scrape && !ref)
    return (
      <div role="status" className="space-y-4">
        <h1 className="text-2xl font-medium">{props.op.title}</h1>
        <div className="h-80 rounded-lg bg-subtle" />
      </div>
    )
  return <Workbench {...props} spec={contract(props.op, ref)} />
}

function Parameter({
  op,
  field,
  values,
  change,
  invalid,
}: {
  op: Operation
  field: InputField
  values: Values
  change: (v: Values) => void
  invalid: boolean
}) {
  const { type, name, required } = field
  const set = (value: string) => change({ ...values, [name]: value })
  const value = values[name] ?? ''
  const title = inputLabel(op, field)
  const hint = [
    name,
    kinds[type] ?? type,
    required ? '必填' : '可选',
    type === 'url'
      ? op.site + ' 或其子域名'
      : name === 'value'
        ? op.id
          ? '最多 512 字符'
          : '最多 80 字符'
        : '',
    inputHelp(op, field),
  ]
    .filter(Boolean)
    .join(' · ')
  if (type === 'boolean')
    return (
      <Field title={title} hint={hint}>
        <select value={value} onChange={(e) => set(e.target.value)} aria-invalid={invalid}>
          <option value="">不指定</option>
          <option value="true">true · 是</option>
          <option value="false">false · 否</option>
        </select>
      </Field>
    )
  if (type === 'array' || type === 'object')
    return (
      <Field title={title} hint={hint}>
        <textarea
          placeholder={type === 'array' ? '[]' : '{}'}
          value={value}
          onChange={(e) => set(e.target.value)}
          aria-invalid={invalid}
        />
      </Field>
    )
  return (
    <Field
      title={title}
      hint={hint}
      required={required}
      aria-invalid={invalid}
      name={name}
      type={type === 'date' ? 'date' : type === 'url' ? 'url' : 'text'}
      autoComplete="off"
      inputMode={type === 'number' ? 'decimal' : undefined}
      maxLength={name === 'value' ? (op.id ? 512 : 80) : 4096}
      placeholder={type === 'url' ? '请输入 ' + op.site + ' 的 HTTPS 网址' : title}
      value={value}
      onChange={(e) => set(e.target.value)}
    />
  )
}

function Code({
  op,
  value,
  method,
  invalid,
}: {
  op: Operation
  value?: string
  method: Method
  invalid: boolean
}) {
  const [language, choose] = useState<Language>('cURL')
  const command = requestExample(location.origin + '/v1/' + op.product.slug, method, language, value)
  return (
    <section aria-label="代码示例" className="min-w-0">
      <div className="vbg-custom-code min-w-0 rounded-lg border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="flex items-center gap-2 font-medium">
            <Terminal className="size-4" />
            代码示例
          </h2>
          {!invalid && <CopyValue value={command} label="复制代码" />}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 border-b px-4">
          {(['cURL', 'Python', 'JavaScript'] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={language === name}
              className="vbg-custom-tab"
              onClick={() => choose(name)}
            >
              {name}
            </button>
          ))}
        </div>
        {invalid ? (
          <p className="p-5 text-sm leading-6 text-muted">
            修正请求参数后，即可复制 {method} 请求代码。
          </p>
        ) : (
          <pre className="max-h-[32rem] rounded-b-lg bg-subtle p-4" data-testid="snippet" tabIndex={0}>
            {command}
          </pre>
        )}
      </div>
      <div className="mt-3 space-y-1.5 text-xs leading-5 wrap-anywhere text-muted">
        <p>
          {language === 'Python'
            ? 'Python 3 · 无需安装额外依赖。'
            : language === 'JavaScript'
              ? '在 Node.js 22 或更新版本运行。'
              : '在 Bash 或 zsh 中运行。'}{' '}
          先设置环境变量 <code>DATASITE_KEY</code>。
          <a href="/#docs" className="text-ink underline">
            密钥设置
          </a>
        </p>
        <p>
          示例默认生成请求编号。重试时将 <code>DATASITE_REQUEST_ID</code>{' '}
          设为原编号，保持密钥、接口和参数不变。发起新请求前清除该变量。
        </p>
      </div>
    </section>
  )
}

function ResponseGuide({ spec, op }: { spec: Contract; op: Operation }) {
  const [all, set] = useState(false)
  const { sample, output, row, path, type } = spec
  const fields = all ? output : output.slice(0, 8)
  return (
    <section className="min-w-0 space-y-3 border-t pt-5">
      <h2 className="text-xl font-medium">返回结果</h2>
      <p className="text-sm leading-6 wrap-anywhere text-muted">
        <code className="text-ink">{path}</code> · {type}
      </p>
      {!sample && spec.scrape && (
        <p className="guide">以下为接口定义中的字段，实际返回内容取决于目标页面。</p>
      )}
      {sample && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">实测样本 · 2026-12-17</h3>
          <p className="text-xs leading-5 wrap-anywhere text-muted">
            输入 {Object.values(sample.input).join(' ')}，仅列出部分响应字段。
          </p>
          <pre className="rounded-lg bg-subtle p-4 whitespace-pre">
            {JSON.stringify({ data: sample.data }, null, 2)}
          </pre>
        </div>
      )}
      {fields.length > 0 && (
        <>
          <p className="text-sm leading-6 wrap-anywhere text-muted">
            <code>{row}</code> 的字段说明。部分字段可能缺失或为 null。
          </p>
          <dl className="divide-y text-sm">
            {fields.map(([name, kind], i) => (
              <div
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                key={name + i}
              >
                <dt className="min-w-0 wrap-anywhere">
                  <code className="text-xs">{name}</code>
                  {descriptions[name] && (
                    <span className="ml-2 text-xs text-muted">{descriptions[name]}</span>
                  )}
                </dt>
                <dd className="text-xs text-muted">{kinds[kind] ?? kind}</dd>
              </div>
            ))}
          </dl>
          {output.length > 8 && (
            <button className="btn btn-link px-0" aria-expanded={all} onClick={() => set(!all)}>
              {all ? '收起字段' : '查看全部 ' + output.length + ' 个字段'}
            </button>
          )}
        </>
      )}
      <details className="border-t pt-3 text-sm leading-6 text-ink">
        <summary className="cursor-pointer font-medium text-ink">响应与费用字段</summary>
        <div className="mt-2 space-y-2">
          <p>
            响应中的 <code>requestId</code> 是订单号，重试时请用请求头中原来的{' '}
            <code>Idempotency-Key</code>。<code>product</code> 是接口路径末段，<code>source</code>{' '}
            是数据来源。
          </p>
          <p>
            实际费用为 <code>charged / unitsPerCurrency</code>，单位由 <code>currency</code>{' '}
            指定。同编号重取时显示原订单金额，响应头 <code>Idempotency-Replayed: true</code>{' '}
            表示没有重新扣费。
          </p>
          <p>
            成功结果保留 24 小时。
            {op.id
              ? '数据源请求超时为 95 秒，响应上限为 512 KiB。'
              : '数据源请求超时为 8 秒，响应上限为 64 KiB。'}
          </p>
        </div>
      </details>
      <details className="border-t pt-3 text-sm leading-6 text-ink">
        <summary className="cursor-pointer font-medium text-ink">失败原因、费用与重试</summary>
        <p className="mt-2">
          400 请按 <code>field</code> 和 <code>reason</code> 修改参数。401 检查 API 密钥，402
          检查余额，403 查看账号状态和剩余试用次数。未受理的请求不扣费，也不占次数。
        </p>
        {op.product.parameter && (
          <pre className="mt-2 rounded-lg bg-subtle p-3 whitespace-pre">
            {JSON.stringify(
              {
                error: 'invalid_parameter',
                field: spec.fields.find((f) => f.required)?.name ?? 'value',
                reason: 'required',
                charged: 0,
                attempts: 0,
              },
              null,
              2,
            )}
          </pre>
        )}
        <p className="mt-2">
          502 表示订单已失败，冻结额已退回。
          {sponsored(op.product) && '已受理的请求仍占 1 次试用。'}
          原编号只能查到这次失败，重新查询请使用新编号。
        </p>
        <pre className="my-2 rounded-lg bg-subtle p-3 whitespace-pre">
          {JSON.stringify(
            {
              error: 'upstream_failed',
              reason: spec.scrape ? 'no_results' : 'invalid_payload',
              charged: 0,
              released: op.product.price,
              currency: op.product.currency,
              attempts: sponsored(op.product) ? 1 : 0,
            },
            null,
            2,
          )}
        </pre>
        {spec.scrape && (
          <p className="mb-2">
            <code>no_results</code> 表示没有找到记录。请检查目标页面或放宽筛选条件。
          </p>
        )}
        <p>
          网络中断或收到 429、503 时，先在控制台查询原订单，再用原编号重试。409 <code>in_progress</code>{' '}
          表示仍在处理，等 2 秒后再试。410 表示结果已过期，仍可查账。
        </p>
        <a className="btn btn-link px-0" href="/#docs">
          错误码与重试说明
        </a>
      </details>
    </section>
  )
}

function Workbench({ op, market, spec, ...actions }: Props & { spec: Contract }) {
  const [method, choose] = useState<Method>('POST')
  const [values, change] = useState<Values>(spec.initial)
  const [json, raw] = useState<string | null>(spec.scrape && !spec.fields.length ? '{}' : null)
  const [notice, warn] = useState('')
  const { value, issue } = prepareInput(op, spec, values, json)
  const { product: p } = op
  const site = market.sites.get(op.site)
  const trial = quotaInfo(actions)
  const required = spec.fields.filter((f) => f.required)
  const optional = spec.fields.filter((f) => !f.required)
  const field = (f: InputField) => (
    <Parameter
      key={f.name}
      field={f}
      op={op}
      values={values}
      change={change}
      invalid={issue?.field === f.name}
    />
  )
  function flip() {
    warn('')
    if (json === null) raw(JSON.stringify(serialize(spec.fields, values), null, 2))
    else {
      const data = parseObject(json)
      if (!data || Object.keys(data).some((k) => !spec.fields.some((f) => f.name === k))) {
        warn('请保留 JSON 模式，或先移除未列入表单的字段。')
        return
      }
      change(formValues(data))
      raw(null)
    }
  }
  const related = site && site.items.length > 1
  const target = op.site && site ? site.name : '公开数据'
  return (
    <div className="min-w-0 space-y-5">
      <nav aria-label="接口路径" className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <ReturnLink />
        <ChevronRight className="size-4" />
        <a href={site ? siteUrl(site.key) : '/#catalog/public'} className="hover:text-ink">
          {target}
        </a>
        {op.site.includes('.') && (
          <>
            <ChevronRight className="size-4" />
            <span className="wrap-anywhere">{op.object}</span>
          </>
        )}
      </nav>
      <header className="flex flex-wrap items-start justify-between gap-2 border-b pb-4 sm:gap-4">
        <div className="min-w-0 space-y-2">
          <h1 className="vbg-custom-title wrap-anywhere">{op.title}</h1>
          <p className="guide wrap-anywhere">{op.description}</p>
          {op.offers.length > 1 && (
            <nav aria-label="选择报价" className="flex flex-wrap gap-2">
              {op.offers.map((offer) => (
                <a
                  href={'/apis/' + offer.slug}
                  key={offer.slug}
                  aria-current={offer === p ? 'page' : undefined}
                  className={offer === p ? 'btn btn-sm btn-secondary' : 'btn btn-sm btn-outline'}
                >
                  {offer.currency === 'TST' ? '试用' : '按量'} ·{' '}
                  {offer.unavailable ? '暂停' : amount(offer.price, offer.currency)}
                </a>
              ))}
            </nav>
          )}
          {p.slug && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="rounded-md bg-subtle px-2 py-1 font-mono text-xs font-medium text-ink">
                GET / POST
              </span>
              <code className="break-all">/v1/{p.slug}</code>
              {p.contract && <span className="text-xs text-muted">版本 {p.contract}</span>}
              <CopyValue value={location.origin + '/v1/' + p.slug} label="复制地址" />
            </div>
          )}
          {p.official && (
            <p className="guide">
              <a href={p.official} target="_blank" rel="noreferrer" className="text-ink underline">
                免费查看官方 JSON（新窗口）↗
              </a>
              {p.slug === 'weather-alerts' ? ' · 仅供统计分析，请以官方预警为准。' : ''}
            </p>
          )}
        </div>
        <div className="space-y-1 text-sm leading-6">
          <p className="font-medium text-ink">
            {p.unavailable
              ? p.slug
                ? '已暂停'
                : '暂未开放调用'
              : '成功扣 ' + amount(p.price, p.currency)}
          </p>
          {sponsored(p) && (
            <p>
              {trial.summary}
              {!trial.exhausted &&
                (actions.profile || trial.shared >= actions.quota.perAccount) &&
                ' · 全站剩余 ' + trial.shared + ' 次'}
            </p>
          )}
          <p className="text-xs text-muted">{p.attribution}</p>
        </div>
      </header>
      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {related && (
          <aside className="hidden min-w-0 self-start border-r pr-6 xl:col-span-3 xl:block">
            <h2 className="mb-4 border-b pb-3 font-medium wrap-anywhere">{site.name} 接口</h2>
            <OperationList site={site} active={op} />
          </aside>
        )}
        {related && (
          <details className="min-w-0 rounded-lg border bg-canvas p-4 lg:col-span-12 xl:hidden">
            <summary className="cursor-pointer text-sm font-medium">
              切换接口 · 共 {site.items.length} 个
            </summary>
            <div className="mt-4">
              <OperationList site={site} active={op} />
            </div>
          </details>
        )}
        <div
          data-nav={!!related}
          className="min-w-0 space-y-5 self-start lg:col-span-6 xl:data-[nav=true]:col-span-4"
        >
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-medium">请求参数</h2>
              <div className="inline-flex rounded-lg bg-subtle p-1">
                {(['GET', 'POST'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={method === m}
                    onClick={() => choose(m)}
                    className="rounded-md px-3 py-1.5 font-mono text-xs font-medium text-muted aria-pressed:bg-canvas aria-pressed:text-ink aria-pressed:shadow-sm"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {p.parameter ? (
              <>
                <p className="text-sm leading-6 text-muted">
                  {spec.scrape
                    ? '每次提交一条记录。页面会将 JSON 对象转成字符串，放入 value 字段。'
                    : method === 'POST'
                      ? '用 JSON 字段 value 提交。'
                      : '用查询参数 value 提交。'}
                  {op.method === '文件网址'
                    ? ' 文件链接应含 /blob/，查询仓库请切换到「仓库网址」。'
                    : ''}
                </p>
                {spec.scrape && !spec.sample && Object.keys(spec.initial).length > 0 && (
                  <p className="text-xs leading-5 text-muted">请将示例替换为要查询的内容。</p>
                )}
                {json === null ? (
                  <>
                    {required.map(field)}
                    {optional.length > 0 && (
                      <details open={!required.length}>
                        <summary className="cursor-pointer text-sm font-medium text-ink">
                          {required.length ? '可选参数' : '筛选条件，至少填写一项'}（{optional.length}）
                        </summary>
                        <div className="mt-4 space-y-4">{optional.map(field)}</div>
                      </details>
                    )}
                  </>
                ) : (
                  <Field
                    title="输入 JSON"
                    hint={
                      spec.fields.length
                        ? '填写单个 JSON 对象，无需手动转义。'
                        : '此接口暂无字段说明。请按数据源要求填写单个 JSON 对象。'
                    }
                  >
                    <textarea
                      rows={7}
                      className="font-mono text-sm"
                      spellCheck={false}
                      value={json}
                      onChange={(e) => {
                        raw(e.target.value)
                        warn('')
                      }}
                    />
                  </Field>
                )}
                {spec.scrape && spec.fields.length > 0 && (
                  <button className="text-sm text-ink underline" onClick={flip}>
                    {json === null ? '编辑 JSON' : '返回表单'}
                  </button>
                )}
                {Object.keys(spec.initial).length > 0 && (
                  <button
                    className="ml-3 text-sm text-ink underline"
                    onClick={() => {
                      change(spec.initial)
                      raw(null)
                      warn('')
                    }}
                  >
                    恢复示例
                  </button>
                )}
                {notice && (
                  <p role="alert" className="text-sm text-warning">
                    {notice}
                  </p>
                )}
                {issue && (
                  <p role="alert" className="rounded-lg bg-warning p-3 text-sm leading-6 text-warning">
                    {issueText(op, spec, issue)} 未提交，不扣费、不占试用次数。
                  </p>
                )}
              </>
            ) : (
              <p className="guide">
                无需参数。GET 直接请求接口地址，POST 发送空对象 <code>{'{}'}</code>。
              </p>
            )}
            <div className="border-t pt-4">
              <Console
                {...actions}
                key={actions.profile?.member.id ?? 'guest'}
                op={op}
                method={method}
                value={value}
                invalid={!!issue}
              />
            </div>
          </section>
          {op.id && (
            <details className="border-t pt-4 text-sm">
              <summary className="cursor-pointer font-medium">接口标识与输入格式</summary>
              <p className="mt-3 text-xs leading-6 wrap-anywhere">
                <code>{op.id}</code>
              </p>
              <p className="mt-2 text-sm leading-6 text-muted">
                {spec.scrape
                  ? 'value 上限 4,096 字符。网址仅限 ' + op.site + ' 及其子域名的 HTTPS 地址。'
                  : 'value 上限 512 字符。'}{' '}
                POST 请求体上限 8 KiB。GET 查询需要 URL 编码。
              </p>
            </details>
          )}
        </div>
        <div
          data-nav={!!related}
          className="min-w-0 space-y-5 lg:col-span-6 xl:data-[nav=true]:col-span-5"
        >
          {!p.unavailable && <Code op={op} method={method} value={value} invalid={!!issue} />}
          <ResponseGuide spec={spec} op={op} />
        </div>
      </div>
      {related && (
        <a className="btn btn-link px-0" href={siteUrl(site.key)}>
          <FileCode2 />
          查看 {target} 全部 {site.items.length} 个接口
        </a>
      )}
    </div>
  )
}
