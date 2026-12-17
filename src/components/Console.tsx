import { quotaInfo } from '@/packages/trials/client'
import { callSession } from '@/packages/calls/client'
import { interpretReceipt, type ResponseInfo } from '@/packages/calls/receipt'
import { useState } from 'react'
import { ArrowRight, Check, KeyRound } from 'lucide-react'
import { api, str } from '@/packages/http/client'
import { amount } from '@/packages/money/index'
import { orderUrl } from '@/packages/navigation/index'
import { sponsored, type Actions, type Operation } from '@/packages/store/client'
import type { Method } from '@/packages/requests/examples'
import { CopyValue, Field, Form, Secret } from './shared'

function Receipt({ info, op }: { info: ResponseInfo; op: Operation }) {
  const { result, failure, nonce, message, code } = info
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
  const [calls] = useState(() => callSession(profile?.member.id, p.slug))
  const [pending, remember] = useState(calls.pending)
  const [info, show] = useState<ResponseInfo>()
  const [secret, save] = useState('')
  const [key, fill] = useState('')
  const trial = quotaInfo(actions)
  const limited = sponsored(p) && trial.exhausted
  const hasKey = profile?.keys.some((k) => !k.revoked_at && k.currency === p.currency)
  const funds = profile?.wallets.find((w) => w.currency === p.currency)?.available ?? 0
  const needsPoints = profile && p.currency === 'TST' && !profile.trialClaimed && funds < p.price
  async function submit() {
    show(undefined)
    const outcome = await calls.submitCall(method, key, value)
    remember(outcome.pending)
    show(outcome.info)
    if (outcome.refresh) void refresh()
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
                  calls.discard(pending)
                  remember(null)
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
