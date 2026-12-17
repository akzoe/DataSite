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
        <h1 className="text-2xl font-semibold">{props.op.title}</h1>
        <div className="h-80 rounded-xl bg-slate-100" />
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
      <div className="overflow-hidden rounded-xl bg-slate-950 text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 px-4 py-3">
          <h2 className="flex items-center gap-2 font-semibold">
            <Terminal className="size-4 text-teal-200" />
            代码示例
          </h2>
          {!invalid && <CopyValue value={command} label="复制代码" />}
        </div>
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-800 px-2 py-1.5">
          {(['cURL', 'Python', 'JavaScript'] as const).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={language === name}
              className="rounded-md px-2.5 py-2 text-sm text-slate-300 hover:text-white aria-pressed:bg-slate-800 aria-pressed:text-teal-200"
              onClick={() => choose(name)}
            >
              {name}
            </button>
          ))}
        </div>
        {invalid ? (
          <p className="p-5 text-sm leading-6 text-slate-200">
            补齐有效参数后，这里会生成可复制的 {method} 请求。
          </p>
        ) : (
          <pre
            className="max-h-[32rem] p-4 whitespace-pre-wrap break-all text-teal-100"
            data-testid="snippet"
            tabIndex={0}
          >
            {command}
          </pre>
        )}
      </div>
      <div className="mt-3 space-y-1.5 text-xs leading-5 wrap-anywhere text-slate-600">
        <p>
          {language === 'Python'
            ? 'Python 3 · 无需安装额外依赖。'
            : language === 'JavaScript'
              ? '在 Node.js 22 或更新版本运行。'
              : '在 Bash 或 zsh 中运行。'}{' '}
          先设置环境变量 <code>DATASITE_KEY</code>。
          <a href="/#docs" className="text-teal-800 underline">
            密钥设置
          </a>
        </p>
        <p>
          每次运行会生成并输出请求编号。重试时将环境变量 <code>DATASITE_REQUEST_ID</code>{' '}
          设为原编号，沿用原密钥和参数。新请求前请清除此变量。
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
      <h2 className="text-lg font-semibold">返回结果</h2>
      <p className="text-sm leading-6 wrap-anywhere text-slate-600">
        <code className="text-teal-800">{path}</code> · {type}
      </p>
      {!sample && spec.scrape && (
        <p className="guide">字段来自接口定义。下面列出可能返回的字段，具体内容随目标页面变化。</p>
      )}
      {sample && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">实测样本 · 2026-12-17</h3>
          <p className="text-xs leading-5 wrap-anywhere text-slate-600">
            输入 {Object.values(sample.input).join(' ')}，仅列出部分响应字段。
          </p>
          <pre className="rounded-lg bg-slate-100 p-4 whitespace-pre-wrap break-all">
            {JSON.stringify({ data: sample.data }, null, 2)}
          </pre>
        </div>
      )}
      {fields.length > 0 && (
        <>
          <p className="text-sm leading-6 wrap-anywhere text-slate-600">
            <code>{row}</code> 的字段参考。具体记录可能缺少部分字段或返回 null。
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
                    <span className="ml-2 text-xs text-slate-600">{descriptions[name]}</span>
                  )}
                </dt>
                <dd className="text-xs text-slate-600">{kinds[kind] ?? kind}</dd>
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
      <details className="border-t pt-3 text-sm leading-6 text-slate-700">
        <summary className="cursor-pointer font-medium text-slate-900">响应与费用字段</summary>
        <div className="mt-2 space-y-2">
          <p>
            <code>requestId</code> 是订单号，<code>product</code> 是接口路径末段，<code>source</code>{' '}
            是来源。
          </p>
          <p>
            实际费用为 <code>charged / unitsPerCurrency</code>，单位由 <code>currency</code>{' '}
            指定。同编号重取时显示原订单金额，响应头 <code>Idempotency-Replayed: true</code>{' '}
            表示没有重新扣费。
          </p>
          <p>
            成功结果保留 24 小时。
            {op.id
              ? '目录查询最多等待 95 秒，数据上限 512 KiB。'
              : '查询最多等待 8 秒，数据上限 64 KiB。'}
          </p>
        </div>
      </details>
      <details className="border-t pt-3 text-sm leading-6 text-slate-700">
        <summary className="cursor-pointer font-medium text-slate-900">失败原因、退费与重试</summary>
        <p className="mt-2">
          400 表示输入有误，按 <code>field</code> 和 <code>reason</code> 修改。401 检查密钥，402
          检查余额，403 检查额度。请求未受理时不扣费。
        </p>
        {op.product.parameter && (
          <pre className="mt-2 rounded-lg bg-slate-100 p-3 whitespace-pre-wrap break-all">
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
          502 表示本次未取到有效结果，已退回冻结额。
          {sponsored(op.product) && '已受理的请求仍占 1 次试用。'}以下为 502 失败示例的部分字段。
        </p>
        <pre className="my-2 rounded-lg bg-slate-100 p-3 whitespace-pre-wrap break-all">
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
            返回空数组时，<code>reason</code> 为 <code>no_results</code>
            。先检查页面是否存在，或换用更宽的查询条件。
          </p>
        )}
        <p>
          网络中断、429、503 或 409 in_progress 时，先查询原订单，再用原编号重试。410
          表示结果已过期，原订单仍可核对。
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
      <nav aria-label="接口路径" className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <ReturnLink />
        <ChevronRight className="size-4" />
        <a href={site ? siteUrl(site.key) : '/#catalog/public'} className="hover:text-teal-800">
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
          <h1 className="text-xl font-semibold wrap-anywhere sm:text-3xl">{op.title}</h1>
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
              <span className="rounded-md bg-teal-50 px-2 py-1 font-mono text-xs font-medium text-teal-800">
                GET / POST
              </span>
              <code className="break-all">/v1/{p.slug}</code>
              {p.contract && <span className="text-xs text-slate-500">版本 {p.contract}</span>}
              <CopyValue value={location.origin + '/v1/' + p.slug} label="复制地址" />
            </div>
          )}
          {p.official && (
            <p className="guide">
              <a href={p.official} target="_blank" rel="noreferrer" className="text-teal-800 underline">
                免费查看官方 JSON（新窗口）
              </a>
              {p.slug === 'weather-alerts' ? ' · 仅供统计分析，请以官方预警为准。' : ''}
            </p>
          )}
        </div>
        <div className="space-y-1 text-sm leading-6">
          <p className="font-semibold text-teal-900">
            {p.unavailable
              ? p.slug
                ? '已暂停'
                : '暂未开放调用'
              : '成功扣 ' + amount(p.price, p.currency)}
          </p>
          {sponsored(p) && (
            <p>
              {trial.summary} · 全站剩余 {trial.shared} 次
            </p>
          )}
          <p className="text-xs text-slate-500">{p.attribution}</p>
        </div>
      </header>
      <div className="grid min-w-0 gap-5 lg:grid-cols-12">
        {related && (
          <aside className="hidden min-w-0 self-start rounded-xl border bg-white p-4 xl:col-span-3 xl:block">
            <h2 className="mb-4 border-b pb-3 font-semibold wrap-anywhere">{site.name} 接口</h2>
            <OperationList site={site} active={op} />
          </aside>
        )}
        {related && (
          <details className="min-w-0 rounded-xl border bg-white p-4 lg:col-span-12 xl:hidden">
            <summary className="cursor-pointer text-sm font-medium">
              切换接口 · {site.items.length} 个操作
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
          <section className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">请求参数</h2>
              <div className="inline-flex rounded-lg bg-slate-100 p-1">
                {(['GET', 'POST'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={method === m}
                    onClick={() => choose(m)}
                    className="rounded-md px-3 py-1.5 font-mono text-xs font-semibold text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm"
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {p.parameter ? (
              <>
                <p className="text-sm leading-6 text-slate-600">
                  {spec.scrape
                    ? '传入一条记录，页面会将参数编码为 value 字符串。'
                    : method === 'POST'
                      ? '用 JSON 字段 value 提交。'
                      : '用查询参数 value 提交。'}
                  {op.method === '文件网址'
                    ? ' 文件链接应含 /blob/，查询仓库请切换到「仓库网址」。'
                    : ''}
                </p>
                {spec.scrape && !spec.sample && Object.keys(spec.initial).length > 0 && (
                  <p className="text-xs leading-5 text-slate-500">
                    预填内容为格式示例，请换成需要查询的目标。
                  </p>
                )}
                {json === null ? (
                  <>
                    {required.map(field)}
                    {optional.length > 0 && (
                      <details open={!required.length}>
                        <summary className="cursor-pointer text-sm font-medium text-teal-800">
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
                        ? '只填写一条记录，页面会自动处理转义。'
                        : '该操作没有公开字段定义。请按已知输入格式填写单个对象。'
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
                  <button className="text-sm text-teal-800 underline" onClick={flip}>
                    {json === null ? '编辑 JSON' : '返回表单'}
                  </button>
                )}
                {Object.keys(spec.initial).length > 0 && (
                  <button
                    className="ml-3 text-sm text-teal-800 underline"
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
                  <p role="alert" className="text-sm text-amber-900">
                    {notice}
                  </p>
                )}
                {issue && (
                  <p
                    role="alert"
                    className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950"
                  >
                    {issueText(op, spec, issue)} 未提交，不占额度。
                  </p>
                )}
              </>
            ) : (
              <p className="guide">
                无需参数。GET 直接请求接口地址，POST 发送 <code>{'{}'}</code>。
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
            <details className="rounded-xl border bg-white p-4 text-sm">
              <summary className="cursor-pointer font-medium">接口标识与输入格式</summary>
              <p className="mt-3 text-xs leading-6 wrap-anywhere">
                <code>{op.id}</code>
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-600">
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
