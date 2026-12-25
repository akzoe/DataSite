import { sponsored, accessFor, pauseMessage } from '@/packages/trials/client'
import { issueKey } from '@/packages/keys/client'
import { callSession } from '@/packages/calls/client'
import { interpretReceipt, type ResponseInfo } from '@/packages/calls/receipt'
import { useMemo, useState } from 'react'
import { ArrowRight, Check, KeyRound } from 'lucide-react'
import { str } from '@/packages/presentation/index'
import { messages } from '@/packages/presentation/messages'
import { api } from '@/packages/http/client'
import { amount } from '@/packages/money/index'
import { orderUrl } from '@/packages/navigation/index'
import { type Actions, type Operation } from '@/packages/store/client'
import type { Method } from '@/packages/requests/wire'
import { CopyValue, Field, Form, Secret } from './shared'

const storageNotice =
  'Browser storage could not be cleared. This tab will use a new request ID. If the old ID returns after a reload, check its order before retrying.'

function Receipt({ info, op }: { info: ResponseInfo; op: Operation }) {
  const { result, failure, nonce, message, code } = info
  const response = useMemo(() => (result ? JSON.stringify(result, null, 2) : ''), [result])
  const reason = failure?.reason ?? code
  const order = result?.requestId ?? failure?.requestId
  const billing = interpretReceipt(info, sponsored(op.product))
  return (
    <div
      className="mt-4 space-y-3 rounded-lg border bg-canvas p-4 text-sm wrap-anywhere"
      role={result ? 'status' : 'alert'}
    >
      {result ? (
        <div className="flex gap-2 font-medium text-ink">
          <Check className="size-5" />
          Request succeeded
        </div>
      ) : (
        <div className="space-y-1">
          <p className="font-medium text-error">{message}</p>
          {code && (
            <>
              <code className="text-xs text-muted">
                HTTP {info.status} · {reason}
              </code>
              {reason && !messages[reason] && (
                <p className="text-xs text-muted">
                  Contact support and include the error details{order ? ' and order ID' : ''}.
                </p>
              )}
            </>
          )}
        </div>
      )}
      <p className="font-medium">{billing}</p>
      <div className="flex flex-wrap items-center gap-2 text-muted">
        Request ID <code className="text-xs">{nonce}</code>
        <CopyValue value={nonce} label="Copy request ID" />
      </div>
      {order ? (
        <a className="block text-ink underline" href={orderUrl(order)}>
          View order <code className="text-xs">{order}</code>
        </a>
      ) : (
        !result && (
          <a href="/#dashboard/calls" className="inline-block text-ink underline">
            View request history
          </a>
        )
      )}
      {result && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">Response</span>
            <CopyValue label="Copy response" value={response} />
          </div>
          <pre data-testid="result" className="max-h-96 rounded-lg bg-subtle p-3">
            {response}
          </pre>
        </>
      )}
    </div>
  )
}

export function Console({
  op,
  method,
  value,
  invalid,
  ...actions
}: Actions & { op: Operation; method: Method; value?: string; invalid: boolean }) {
  const { profile, refresh, start } = actions
  const p = op.product
  const [calls] = useState(() => callSession(profile?.member.id, p.slug))
  const [pending, remember] = useState(calls.pending)
  const [info, show] = useState<ResponseInfo>()
  const [secret, save] = useState('')
  const [key, fill] = useState('')
  const [notice, warnStorage] = useState('')
  const { step, limited, funds, held } = accessFor(actions, p, pending, key)
  async function submit() {
    show(undefined)
    warnStorage('')
    const outcome = await calls.submitCall(method, key, value)
    remember(outcome.pending)
    show(outcome.info)
    if (outcome.cleanupFailed) warnStorage(storageNotice)
    if (outcome.refresh) void refresh()
  }
  return (
    <section className="min-w-0" aria-label="Try this API">
      <h2 className="mb-3 text-xl font-medium">Try this API</h2>
      {profile && !p.unavailable && (
        <p className="mb-3 text-xs leading-5 text-muted">
          Available {amount(funds, p.currency)} · On hold {amount(held, p.currency)}
        </p>
      )}
      {step === 'paused' ? (
        <p className="guide">{pauseMessage(p)}</p>
      ) : step === 'restricted' ? (
        <p className="guide">
          New requests are suspended for this account.{' '}
          <a className="underline" href="/#dashboard/calls">
            View order history
          </a>
        </p>
      ) : step === 'limited' ? (
        <div className="space-y-2 text-sm">
          <p>{limited}. You can retrieve successful results for 24 hours.</p>
          <a className="text-ink underline" href="/#catalog/public">
            Browse public data without using trial calls
          </a>
        </div>
      ) : step === 'login' ? (
        <div className="space-y-3">
          <p className="guide">Sign in to create an API key and send a request here.</p>
          <button className="btn btn-primary" onClick={start}>
            <KeyRound />
            Sign up to try
          </button>
        </div>
      ) : step === 'claim' ? (
        <Form
          caption="Claim 1.00 test credit"
          submit={async () => {
            await api('/api/me/trial', {})
            await refresh()
          }}
        />
      ) : step === 'fund' ? (
        <div className="guide">
          Your available balance of {amount(funds, p.currency)} is too low for this request.{' '}
          <a href="/#dashboard" className="text-ink underline">
            View balance
          </a>
        </div>
      ) : step === 'key' ? (
        <Form
          caption="Create API key"
          submit={async (f) => {
            const result = await issueKey(str(f, 'label'), p.currency)
            save(result.key)
            await refresh()
          }}
        >
          <Field
            name="label"
            title="Key name"
            maxLength={40}
            defaultValue={(op.brand || op.title).slice(0, 30) + ' test'}
          />
        </Form>
      ) : (
        <Form
          submit={submit}
          caption={pending ? 'Retry original request' : 'Send request · ' + amount(p.price, p.currency)}
          disabled={invalid}
        >
          <Field
            title="API key"
            name="key"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(e) => fill(e.target.value)}
            placeholder={p.currency === 'TST' ? 'ds_test_…' : 'ds_live_…'}
          />
          {pending ? (
            <div className="space-y-2 rounded-lg bg-warning p-3 text-sm leading-6 wrap-anywhere text-warning">
              <p>
                The last request is still unconfirmed. Check the order before you retry with the same API
                key and parameters. Request ID <code>{pending}</code>
              </p>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  const cleared = calls.discard(pending)
                  remember(null)
                  show(undefined)
                  warnStorage(cleared ? '' : storageNotice)
                }}
              >
                I checked the order. Use a new ID and charge me again on success.
              </button>
            </div>
          ) : (
            <p className="text-xs leading-5 text-muted">
              {sponsored(p)
                ? 'Each new order uses 1 trial call. If it fails, you get your test credits back, but the request still counts.'
                : p.currency === 'TST'
                  ? 'Successful requests use test credits and do not count toward your search and scraping trial limit.'
                  : 'You pay only for successful requests.'}
              {method === 'GET' && p.parameter ? ' GET parameters appear in the URL.' : ''}
            </p>
          )}
        </Form>
      )}
      {notice && (
        <p role="status" className="mt-3 text-xs leading-5 text-muted">
          {notice}
        </p>
      )}
      {secret && (
        <Secret
          value={secret}
          onDone={() => {
            fill(secret)
            save('')
          }}
        />
      )}
      {info && <Receipt op={op} info={info} />}
      {info?.result && profile?.trialFeedback && (
        <a href="/#dashboard" className="btn btn-link">
          Optional pricing survey
          <ArrowRight />
        </a>
      )}
    </section>
  )
}
