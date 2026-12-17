import { useState } from 'react'
import { ArrowRight, Check, KeyRound } from 'lucide-react'
import { api, amount, describe, ServerError, str, type Failure } from '@/lib/api'
import { orderUrl } from '@/lib/navigation'
import { quotaInfo, sponsored, type Actions, type Operation } from '@/lib/market'
import type { Method } from '@/lib/examples'
import { CopyValue, Field, Form, Secret } from './shared'

type ResponseInfo = {
  nonce: string
  replayed: boolean
  result?: { requestId: string; charged: number; currency: string; data: unknown }
  failure?: Failure
  message?: string
  code?: string
  status?: number
}
function Receipt({ info, op }: { info: ResponseInfo; op: Operation }) {
  const { result, failure, nonce, message, code, replayed } = info
  const order = result?.requestId ?? failure?.requestId
  const cost = result ? amount(result.charged, result.currency) : null
  const released = failure?.released
  const attempts = failure?.attempts ?? (sponsored(op.product) ? 1 : 0)
  let billing = '尚未确认扣费状态。请先按请求编号查单，重试时沿用原编号。'
  if (result)
    billing = replayed
      ? '原订单已扣 ' + cost + '，本次未重复扣费。'
      : '已扣 ' + cost + (attempts ? ' · 占用 1 次试用' : '')
  else if (released !== undefined)
    billing =
      '已退回 ' +
      amount(released, failure!.currency!) +
      (replayed ? '，本次重取未另占次数。' : attempts ? '，本次占用 1 次试用。' : '。')
  else if (code === 'result_expired')
    billing = '原订单已扣 ' + amount(failure!.charged!, failure!.currency!) + '，本次未重复扣费。'
  else if (code === 'in_progress') billing = '订单处理中，费用尚未结算。请用原编号查询。'
  else if (failure?.attempts === 0) billing = '本次请求未受理，未扣费，未占用次数。'
  else if (code === 'idempotency_conflict')
    billing = '本次未创建新订单，请核对原编号对应的接口、密钥与参数。'
  return (
    <div
      className="mt-4 space-y-3 rounded-lg border bg-canvas p-4 text-sm wrap-anywhere"
      role={result ? 'status' : 'alert'}
    >
      {result ? (
        <div className="flex gap-2 font-medium text-ink">
          <Check className="size-5" />
          请求成功
        </div>
      ) : (
        <div className="space-y-1">
          <p className="font-medium text-error">{message}</p>
          {code && (
            <code className="text-xs text-muted">
              HTTP {info.status} · {failure?.reason ?? code}
            </code>
          )}
        </div>
      )}
      <p className="font-medium">{billing}</p>
      <div className="flex flex-wrap items-center gap-2 text-muted">
        请求编号 <code className="text-xs">{nonce}</code>
        <CopyValue value={nonce} label="复制编号" />
      </div>
      {order ? (
        <a className="block text-ink underline" href={orderUrl(order)}>
          查看订单 <code className="text-xs">{order}</code>
        </a>
      ) : (
        !result && (
          <a href="/#dashboard" className="inline-block text-ink underline">
            查询调用记录
          </a>
        )
      )}
      {result && (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">返回结果</span>
            <CopyValue label="复制结果" value={JSON.stringify(result, null, 2)} />
          </div>
          <pre data-testid="result" className="max-h-96 rounded-lg bg-subtle p-3">
            {JSON.stringify(result, null, 2)}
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
  const marker = 'datasite:pending:' + profile?.member.id + ':' + p.slug
  const [pending, remember] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(marker)
    } catch {
      return null
    }
  })
  const [info, show] = useState<ResponseInfo>()
  const [secret, save] = useState('')
  const [key, fill] = useState('')
  const trial = quotaInfo(actions)
  const limited = sponsored(p) && trial.exhausted
  const hasKey = profile?.keys.some((k) => !k.revoked_at && k.currency === p.currency)
  const funds = profile?.wallets.find((w) => w.currency === p.currency)?.available ?? 0
  const needsPoints = profile && p.currency === 'TST' && !profile.trialClaimed && funds < p.price
  function clear(nonce: string) {
    try {
      if (sessionStorage.getItem(marker) === nonce) sessionStorage.removeItem(marker)
    } catch {
      /* already unavailable */
    }
    remember(null)
  }
  async function submit() {
    const nonce = pending ?? crypto.randomUUID()
    show(undefined)
    try {
      sessionStorage.setItem(marker, nonce)
    } catch {
      throw new Error('浏览器无法保留请求编号。请启用会话存储，或使用示例代码。')
    }
    let replayed = false
    try {
      const query = method === 'GET' && value !== undefined ? '?' + new URLSearchParams({ value }) : ''
      const result = await api<NonNullable<ResponseInfo['result']>>(
        '/v1/' + p.slug + query,
        method === 'GET' ? undefined : { value },
        method,
        {
          Authorization: 'Bearer ' + key.trim(),
          'Idempotency-Key': nonce,
        },
        (headers) => {
          replayed = headers.get('Idempotency-Replayed') === 'true'
        },
      )
      clear(nonce)
      show({ result, nonce, replayed })
      void refresh()
    } catch (error) {
      const server = error instanceof ServerError ? error : undefined
      const final =
        server &&
        ['upstream_failed', 'upstream_timeout', 'expired_hold', 'result_expired'].includes(server.code)
      if (final || (!pending && server?.detail.attempts === 0)) clear(nonce)
      else remember(nonce)
      show({
        nonce,
        replayed,
        message: describe(error),
        failure: server?.detail,
        code: server?.code,
        status: server?.status,
      })
      if (server?.status !== 429) void refresh()
    }
  }

  return (
    <section className="min-w-0" aria-label="在线调试">
      <h2 className="mb-3 text-xl font-medium">在线调试</h2>
      {profile && !p.unavailable && (
        <p className="mb-3 text-xs leading-5 text-muted">
          可用 {amount(funds, p.currency)} · 冻结{' '}
          {amount(profile.wallets.find((w) => w.currency === p.currency)?.held ?? 0, p.currency)}
        </p>
      )}
      {p.unavailable ? (
        <p className="guide">
          {p.slug ? '此接口已暂停。成功后 24 小时内仍可在控制台取回结果。' : '此接口暂未开放调用。'}
        </p>
      ) : profile?.restricted && !pending ? (
        <p className="guide">
          账号已暂停新调用。
          <a className="underline" href="/#dashboard">
            查看历史订单
          </a>
        </p>
      ) : limited && !pending ? (
        <div className="space-y-2 text-sm">
          <p>{limited}。原订单的成功结果可在 24 小时内取回。</p>
          <a className="text-ink underline" href="/#catalog/public">
            查看公开数据（不占试用次数）
          </a>
        </div>
      ) : !profile ? (
        <div className="space-y-3">
          <p className="guide">登录后即可在这里创建 API 密钥并发送请求。</p>
          <button className="btn btn-primary" onClick={start}>
            <KeyRound />
            注册并试用
          </button>
        </div>
      ) : needsPoints && !pending ? (
        <Form
          caption="领取 1.00 测试点"
          submit={async () => {
            await api('/api/me/trial', {})
            await refresh()
          }}
        />
      ) : funds < p.price && !pending ? (
        <div className="guide">
          可用余额 {amount(funds, p.currency)}，不足以发起这次调用。
          <a href="/#dashboard" className="text-ink underline">
            查看余额
          </a>
        </div>
      ) : !hasKey && !key ? (
        <Form
          caption="创建 API 密钥"
          submit={async (f) => {
            const result = await api<{ key: string }>('/api/me/keys', {
              label: str(f, 'label'),
              currency: p.currency,
            })
            save(result.key)
            await refresh()
          }}
        >
          <Field
            name="label"
            title="密钥名称"
            maxLength={40}
            defaultValue={(op.brand || op.title).slice(0, 30) + ' 调试'}
          />
        </Form>
      ) : (
        <Form
          submit={submit}
          caption={pending ? '重试原请求' : '发送请求 · ' + amount(p.price, p.currency)}
          disabled={invalid}
        >
          <Field
            title="API 密钥"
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
                上次请求的结果尚未确认。请先查单，再用原密钥和参数重试。请求编号 <code>{pending}</code>
              </p>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  clear(pending)
                  show(undefined)
                }}
              >
                已核对订单，改用新编号（成功后另计费）
              </button>
            </div>
          ) : (
            <p className="text-xs leading-5 text-muted">
              {sponsored(p)
                ? '每笔新订单占 1 次试用。成功扣点，失败退点，次数不退。'
                : p.currency === 'TST'
                  ? '成功后扣测试点，不占搜索与采集的试用次数。'
                  : '按成功调用次数计费。'}
              {method === 'GET' && p.parameter ? ' GET 参数会出现在网址中。' : ''}
            </p>
          )}
        </Form>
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
          自愿价格调查
          <ArrowRight />
        </a>
      )}
    </section>
  )
}
