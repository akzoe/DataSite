import { sponsored, offerStatus, quotaInfo } from '@/packages/trials/client'
import { siteUrl } from '@/packages/navigation/index'
import { prepareInput, toggleDraft } from '@/packages/inputs/draft'
import { useState } from 'react'
import { messages } from '@/packages/presentation/messages'
import { ChevronRight, FileCode2, Terminal } from 'lucide-react'
import { CopyValue, Field } from '@/components/shared'
import { Console } from '@/components/Console'
import { amount } from '@/packages/money/index'
import { customerSource, type Actions, type Market, type Operation } from '@/packages/store/client'
import type { Method } from '@/packages/requests/wire'
import { requestExample, type Language } from '@/packages/requests/examples'
import {
  useContract,
  outputLabel,
  inputHelp,
  inputLabel,
  issueText,
  kinds,
  type Contract,
  type Values,
} from '@/packages/inputs/client'
import { type InputField } from '../packages/inputs/index'
import { OperationList, ReturnLink } from './Catalog'

type Props = Actions & { op: Operation; market: Market }

export default function Workspace(props: Props) {
  const { spec, error, retry } = useContract(props.op)
  if (error)
    return (
      <div className="space-y-3">
        <p role="alert">Could not load parameters and response fields. {error}</p>
        <button className="btn btn-outline" onClick={retry}>
          Retry
        </button>
        <button className="btn btn-link" onClick={() => location.reload()}>
          Reload page
        </button>
      </div>
    )
  if (!spec)
    return (
      <div role="status" className="space-y-4">
        <h1 className="text-2xl font-medium">{props.op.title}</h1>
        <div className="h-80 rounded-lg bg-subtle" />
      </div>
    )
  return <Workbench {...props} spec={spec} />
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
    required ? 'Required' : 'Optional',
    type === 'url'
      ? op.site + ' or a subdomain'
      : name === 'value'
        ? op.id
          ? 'Up to 512 characters'
          : 'Up to 80 characters'
        : '',
    inputHelp(op, field),
  ]
    .filter(Boolean)
    .join(' · ')
  if (type === 'boolean')
    return (
      <Field title={title} hint={hint}>
        <select value={value} onChange={(e) => set(e.target.value)} aria-invalid={invalid}>
          <option value="">Unspecified</option>
          <option value="true">true · Yes</option>
          <option value="false">false · No</option>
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
      placeholder={type === 'url' ? 'Enter an HTTPS URL for ' + op.site : title}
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
    <section aria-label="Code example" className="min-w-0">
      <div className="vbg-custom-code min-w-0 rounded-lg border">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="flex items-center gap-2 font-medium">
            <Terminal className="size-4" />
            Code example
          </h2>
          {!invalid && <CopyValue value={command} label="Copy code" />}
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
            Fix the parameters to copy the {method} request.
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
            ? 'Run in Python 3. No extra packages required.'
            : language === 'JavaScript'
              ? 'Run in Node.js 22 or later.'
              : 'Run in Bash or zsh.'}{' '}
          Set the <code>DATASITE_KEY</code> environment variable first.{' '}
          <a href="/#docs" className="text-ink underline">
            Set up your API key
          </a>
        </p>
        <p>
          Each example generates a request ID. To retry, set <code>DATASITE_REQUEST_ID</code> to the
          original ID and use the same key, endpoint, and parameters. Unset the variable before a new
          request.
        </p>
      </div>
    </section>
  )
}

function ResponseGuide({ spec, op }: { spec: Contract; op: Operation }) {
  const [all, set] = useState(false)
  const { sample, output, row, path, type } = spec
  const fields = all ? output : output.slice(0, 8)
  const reason = spec.scrape ? 'no_results' : 'invalid_payload'
  return (
    <section className="min-w-0 space-y-3 border-t pt-5">
      <h2 className="text-xl font-medium">Response</h2>
      <p className="text-sm leading-6 wrap-anywhere text-muted">
        <code className="text-ink">{path}</code> · {type}
      </p>
      {!sample && spec.scrape && (
        <p className="guide">These fields depend on the content of the target page.</p>
      )}
      {sample && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Sample response · Dec 17, 2026</h3>
          <p className="text-xs leading-5 wrap-anywhere text-muted">
            Input · <code>{Object.values(sample.input).join(' ')}</code>. Only selected fields are shown.
          </p>
          <pre className="rounded-lg bg-subtle p-4 whitespace-pre">
            {JSON.stringify({ data: sample.data }, null, 2)}
          </pre>
        </div>
      )}
      {fields.length > 0 && (
        <>
          <p className="text-sm leading-6 wrap-anywhere text-muted">
            Fields in <code>{row}</code> may be missing or null.
          </p>
          <dl className="divide-y text-sm">
            {fields.map(([name, kind], i) => (
              <div
                className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2"
                key={name + i}
              >
                <dt className="min-w-0 wrap-anywhere">
                  <code className="text-xs">{name}</code>
                  <span className="ml-2 text-xs text-muted">{outputLabel(op, name)}</span>
                </dt>
                <dd className="text-xs text-muted">{kinds[kind] ?? kind}</dd>
              </div>
            ))}
          </dl>
          {output.length > 8 && (
            <button className="btn btn-link px-0" aria-expanded={all} onClick={() => set(!all)}>
              {all ? 'Show fewer fields' : 'Show all ' + output.length + ' fields'}
            </button>
          )}
        </>
      )}
      <details className="border-t pt-3 text-sm leading-6 text-ink">
        <summary className="cursor-pointer font-medium text-ink">Response and billing fields</summary>
        <div className="mt-2 space-y-2">
          <p>
            The <code>requestId</code> in the response is your order ID. To retry, reuse the original{' '}
            <code>Idempotency-Key</code> header. <code>product</code> is the last part of the endpoint
            path. <code>source</code> identifies the data source.
          </p>
          <p>
            Calculate the charge with <code>charged / unitsPerCurrency</code> in the currency shown in{' '}
            <code>currency</code>. A replay shows the original amount. The{' '}
            <code>Idempotency-Replayed: true</code> header confirms there was no additional charge.
          </p>
          <p>
            Successful results are available for 24 hours.{' '}
            {op.id
              ? 'Source requests time out after 95 seconds. Responses are limited to 512 KiB.'
              : 'Source requests time out after 8 seconds. Responses are limited to 64 KiB.'}
          </p>
        </div>
      </details>
      <details className="border-t pt-3 text-sm leading-6 text-ink">
        <summary className="cursor-pointer font-medium text-ink">Errors, charges, and retries</summary>
        <p className="mt-2">
          For a 400 error, check <code>field</code> and <code>reason</code>. The code{' '}
          <code>required</code> indicates a missing value. For 401, check your API key. For 402, check
          your balance. For 403, check your account status and trial limit. Rejected requests cost
          nothing and do not count toward your limit.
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
          A 502 error means the order failed and the hold was released.{' '}
          {sponsored(op.product) && 'The order still counts as 1 trial call. '}
          The original ID retrieves the same error. Use a new ID to run the query again.
        </p>
        <pre className="my-2 rounded-lg bg-subtle p-3 whitespace-pre">
          {JSON.stringify(
            {
              error: 'upstream_failed',
              reason,
              charged: 0,
              released: op.product.price,
              currency: op.product.currency,
              attempts: sponsored(op.product) ? 1 : 0,
            },
            null,
            2,
          )}
        </pre>
        <p className="mb-2">
          <code>{reason}</code> · {messages[reason]} <code>released</code> is the amount released in the
          smallest billing unit. <code>attempts</code> is the number of trial calls used.
        </p>
        <p>
          After a network error, 429, or 503, check the original order in the Dashboard before retrying
          with the same ID. For 409 <code>in_progress</code>, wait 2 seconds and retry. A 410 response
          means the result expired. The billing record remains available.
        </p>
        <a className="btn btn-link px-0" href="/#docs">
          Error codes and retries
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
  const site = market.offersForSite(op.site)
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
    const next = toggleDraft(spec.fields, values, json)
    if (!next) {
      warn(
        'Switching to the form would change your input. Stay in JSON mode or check the fields, types, and order.',
      )
      return
    }
    warn('')
    change(next.values)
    raw(next.json)
  }
  const related = site && site.items.length > 1
  const target = op.site && site ? site.name : 'Public data'
  return (
    <div className="min-w-0 space-y-5">
      <nav aria-label="API path" className="flex flex-wrap items-center gap-2 text-sm text-muted">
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
            <nav aria-label="Choose a plan" className="flex flex-wrap gap-2">
              {op.offers.map((offer) => (
                <a
                  href={'/apis/' + offer.slug}
                  key={offer.slug}
                  aria-current={offer === p ? 'page' : undefined}
                  className={offer === p ? 'btn btn-sm btn-secondary' : 'btn btn-sm btn-outline'}
                >
                  {offer.currency === 'TST' ? 'Trial' : 'Pay as you go'} ·{' '}
                  {offer.unavailable ? 'Paused' : amount(offer.price, offer.currency)}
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
              {p.contract && <span className="text-xs text-muted">Version {p.contract}</span>}
              <CopyValue value={location.origin + '/v1/' + p.slug} label="Copy URL" />
            </div>
          )}
          {p.official && (
            <p className="guide">
              <a href={p.official} target="_blank" rel="noreferrer" className="text-ink underline">
                View official JSON for free (opens in a new window) ↗
              </a>
              {p.slug === 'weather-alerts'
                ? ' · For statistical analysis only. Refer to official alerts for safety information.'
                : ''}
            </p>
          )}
        </div>
        <div className="space-y-1 text-sm leading-6">
          <p className="font-medium text-ink">
            {offerStatus(p, 'detail') || 'Charged on success · ' + amount(p.price, p.currency)}
          </p>
          {sponsored(p) && (
            <p>
              {trial.summary}
              {!trial.exhausted &&
                (actions.profile || trial.shared >= actions.quota.perAccount) &&
                ' · Calls left sitewide · ' + trial.shared}
            </p>
          )}
          <p className="text-xs text-muted">{customerSource(p.attribution)}</p>
        </div>
      </header>
      <div className="grid min-w-0 gap-6 lg:grid-cols-12">
        {related && (
          <aside className="hidden min-w-0 self-start border-r pr-6 xl:col-span-3 xl:block">
            <h2 className="mb-4 border-b pb-3 font-medium wrap-anywhere">{site.name} APIs</h2>
            <OperationList site={site} active={op} />
          </aside>
        )}
        {related && (
          <details className="min-w-0 rounded-lg border bg-canvas p-4 lg:col-span-12 xl:hidden">
            <summary className="cursor-pointer text-sm font-medium">
              Switch API ({site.items.length})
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
              <h2 className="text-xl font-medium">Request parameters</h2>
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
                    ? 'Send one record at a time. The form converts the JSON object to a string in the value field.'
                    : method === 'POST'
                      ? 'Use the value field in the JSON body.'
                      : 'Use the value query parameter.'}
                  {op.method === 'File URL'
                    ? ' File URLs must include /blob/. To query a repository, select Repository URL.'
                    : ''}
                </p>
                {spec.scrape && !spec.sample && Object.keys(spec.initial).length > 0 && (
                  <p className="text-xs leading-5 text-muted">
                    Replace the example with your own input.
                  </p>
                )}
                {json === null ? (
                  <>
                    {required.map(field)}
                    {optional.length > 0 && (
                      <details open={!required.length}>
                        <summary className="cursor-pointer text-sm font-medium text-ink">
                          {required.length ? 'Optional parameters' : 'Filters (enter at least one)'} (
                          {optional.length})
                        </summary>
                        <div className="mt-4 space-y-4">{optional.map(field)}</div>
                      </details>
                    )}
                  </>
                ) : (
                  <Field
                    title="JSON input"
                    hint={
                      spec.fields.length
                        ? 'Enter one JSON object. No manual escaping is needed.'
                        : 'Field definitions are unavailable. Enter one JSON object in the format the source requires.'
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
                    {json === null ? 'Edit JSON' : 'Back to form'}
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
                    Restore example
                  </button>
                )}
                {notice && (
                  <p role="alert" className="text-sm text-warning">
                    {notice}
                  </p>
                )}
                {issue && (
                  <p role="alert" className="rounded-lg bg-warning p-3 text-sm leading-6 text-warning">
                    {issueText(op, spec, issue)} Request not sent. No charge. No trial calls used.
                  </p>
                )}
              </>
            ) : (
              <p className="guide">
                No parameters required. Send GET to the endpoint URL or POST with an empty object{' '}
                <code>{'{}'}</code>.
              </p>
            )}
            <div className="border-t pt-4">
              <Console
                {...actions}
                key={JSON.stringify([actions.profile?.member.id, op.product.slug])}
                op={op}
                method={method}
                value={value}
                invalid={!!issue}
              />
            </div>
          </section>
          {op.id && (
            <details className="border-t pt-4 text-sm">
              <summary className="cursor-pointer font-medium">API ID and input format</summary>
              <p className="mt-3 text-xs leading-6 wrap-anywhere">
                <code>{op.id}</code>
              </p>
              <p className="mt-2 text-sm leading-6 text-muted">
                {spec.scrape
                  ? 'The value field accepts up to 4,096 characters. Use HTTPS URLs on ' +
                    op.site +
                    ' or its subdomains.'
                  : 'The value field accepts up to 512 characters.'}{' '}
                POST bodies are limited to 8 KiB. URL-encode GET parameters.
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
          View all {site.items.length} {target} APIs
        </a>
      )}
    </div>
  )
}
