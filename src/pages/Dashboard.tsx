import { useRef, useState } from 'react'
import { ArrowRight, Gift, Plus, RefreshCw, Wallet } from 'lucide-react'
import { TrialFeedback } from '@/components/TrialFeedback'
import { Button } from '@/components/ui/button'
import {
  CopyValue,
  Empty,
  Field,
  Form,
  Modal,
  Money,
  Panel,
  Secret,
  State,
  Table,
  Title,
} from '@/components/shared'
import {
  amount,
  api,
  currencyName,
  minor,
  str,
  units,
  when,
  type Credential,
  type Profile,
} from '@/lib/api'
import { cn } from '@/lib/utils'

export function Dashboard({ profile, refresh }: { profile: Profile; refresh: () => Promise<void> }) {
  const [modal, set] = useState<'key' | 'deposit' | 'test-credit' | Credential | null>(null)
  const [secret, setSecret] = useState('')
  const [notice, tell] = useState('')
  const [tab, show] = useState('调用记录')
  const id = useRef(crypto.randomUUID())
  const { member, wallets, keys, payments, calls, ledger, settings } = profile
  const currencies = units(settings?.currency)
  for (const wallet of wallets)
    if (!currencies.includes(wallet.currency)) currencies.push(wallet.currency)
  async function done(message: string) {
    set(null)
    tell(message)
    await refresh()
  }
  const canClaim = !profile.trialClaimed
  return (
    <div className="space-y-6">
      <Title
        title="控制台"
        text={
          <span className="break-all">
            {member.name} · {member.email}
          </span>
        }
        action={
          <Button variant="outline" onClick={() => void refresh()}>
            <RefreshCw />
            刷新
          </Button>
        }
      />
      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm break-all text-teal-900"
        >
          {notice}
          <button className="ml-auto underline" onClick={() => tell('')}>
            知道了
          </button>
        </div>
      )}
      <div className={cn('grid gap-4', currencies.length > 1 && 'md:grid-cols-2')}>
        {currencies.map((cur) => {
          const w = wallets.find((w) => w.currency === cur)
          const testing = cur === 'TST'
          return (
            <section
              key={cur}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-teal-950 p-6 text-white"
            >
              <div>
                <h2 className="flex items-center gap-2 text-sm text-teal-100">
                  <Wallet className="size-4" /> {testing ? '测试余额' : '可用余额'}
                </h2>
                <div className="my-2 text-2xl font-semibold">{amount(w?.available ?? 0, cur)}</div>
                <p className="text-sm text-teal-100">
                  冻结 {amount(w?.held ?? 0, cur)}
                  {testing ? ' · 测试点没有现金价值' : ''}
                </p>
              </div>
              {testing && canClaim ? (
                <Form
                  submit={async () => {
                    await api('/api/me/trial', {})
                    await done('已领取 1.00 测试点。创建密钥后即可调用。')
                  }}
                  caption="领取 1.00 测试点"
                  className="[&_button]:bg-teal-200 [&_button]:text-teal-950"
                />
              ) : !testing && settings ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    id.current = crypto.randomUUID()
                    set('deposit')
                  }}
                >
                  <Plus />
                  申请充值
                </Button>
              ) : testing ? (
                <Button variant="secondary" asChild>
                  <a href="#catalog">
                    试用接口
                    <ArrowRight />
                  </a>
                </Button>
              ) : (
                <span>收款暂停</span>
              )}
            </section>
          )
        })}
      </div>
      {!settings && (
        <div className="flex flex-wrap items-center gap-x-2 text-sm leading-6 text-slate-600">
          <Gift className="size-4 shrink-0" />
          当前开放测试。正式收款尚未启用，请勿转账。
          {payments.some((p) => p.state === 'pending' && p.currency === 'TST') ? (
            <Button variant="link" onClick={() => show('充值申请')}>
              查看待审测试申请
            </Button>
          ) : (
            <Button
              variant="link"
              onClick={() => {
                id.current = crypto.randomUUID()
                set('test-credit')
              }}
            >
              申请测试点
            </Button>
          )}
        </div>
      )}
      {settings && payments.some((p) => p.state === 'pending' && p.currency === settings.currency) && (
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-medium">转账说明 · {settings.currency}</h2>
          <p className="mt-2 text-sm leading-6 break-words whitespace-pre-line text-slate-600">
            {settings.instructions}
          </p>
          <Button variant="link" className="px-0" onClick={() => show('充值申请')}>
            查看充值申请和转账附言
          </Button>
        </section>
      )}
      <Panel
        title="API 密钥"
        action={
          <Button onClick={() => set('key')}>
            <Plus />
            创建密钥
          </Button>
        }
      >
        {keys.length ? (
          <Table head={['名称', '密钥前缀', '币种', '创建时间', '状态', '操作']}>
            {keys.map((k) => (
              <tr key={k.id}>
                <td>{k.label}</td>
                <td>
                  <code>{k.prefix}…</code>
                </td>
                <td>{currencyName(k.currency)}</td>
                <td>{when(k.created_at)}</td>
                <td>{k.revoked_at ? '已撤销' : '有效'}</td>
                <td>
                  {!k.revoked_at && (
                    <Button variant="ghost" size="sm" className="text-red-700" onClick={() => set(k)}>
                      撤销
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>还没有密钥。创建一把密钥后，即可从目录试用接口。</Empty>
        )}
      </Panel>
      {profile.trialFeedback && <TrialFeedback key={member.id} account={member.id} />}
      <section className="overflow-hidden rounded-xl border bg-white">
        <h2 className="sr-only">交易明细</h2>
        <div className="flex flex-wrap items-center gap-1 px-4 py-3">
          {['调用记录', '账本流水', '充值申请'].map((name) => (
            <Button
              key={name}
              size="sm"
              variant={tab === name ? 'secondary' : 'ghost'}
              aria-pressed={tab === name}
              onClick={() => show(name)}
            >
              {name}
            </Button>
          ))}
          <span className="ml-auto text-xs text-slate-500">最近 50 笔</span>
        </div>
        {tab === '调用记录' &&
          (calls.length ? (
            <Table
              head={['时间', '接口', '状态', '实际扣款', '订单编号', '请求编号（Idempotency-Key）']}
            >
              {calls.map((item) => (
                <tr key={item.id}>
                  <td>{when(item.created_at)}</td>
                  <td>
                    <code>{item.slug}</code>
                  </td>
                  <td>
                    <State state={item.state} />
                    {item.failure && <span className="ml-2 text-xs">{item.failure}</span>}
                  </td>
                  <td>{amount(item.charged, item.currency)}</td>
                  <td>
                    <code>{item.id}</code>
                  </td>
                  <td>
                    <code>{item.nonce}</code>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>
              还没有调用记录
              <a href="#catalog" className="text-teal-700 underline">
                浏览 API 目录
              </a>
            </Empty>
          ))}
        {tab === '账本流水' &&
          (ledger.length ? (
            <Table head={['时间', '类型', '可用余额变化', '冻结额变化', '关联编号']}>
              {ledger.map((row) => (
                <tr key={row.seq}>
                  <td>{when(row.created_at)}</td>
                  <td>
                    <State state={row.kind} />
                  </td>
                  {[row.available_delta, row.held_delta].map((n, i) => (
                    <td key={i}>
                      {n > 0 ? '+' : ''}
                      {amount(n, row.currency)}
                    </td>
                  ))}
                  <td>
                    <code>{row.event_id}</code>
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>领取测试点或完成充值后，可在这里核对余额变化。</Empty>
          ))}
        {tab === '充值申请' &&
          (payments.length ? (
            <Table head={['申请时间', '金额', '状态', '说明', '转账附言 / 申请编号']}>
              {payments.map((row) => (
                <tr key={row.id}>
                  <td>{when(row.created_at)}</td>
                  <td>{amount(row.amount, row.currency)}</td>
                  <td>
                    <State state={row.state} />
                  </td>
                  <td>{row.trial ? '试用额度' : row.note || '—'}</td>
                  <td>
                    <code>{row.id}</code>
                    {row.state === 'pending' && <CopyValue value={row.id} />}
                  </td>
                </tr>
              ))}
            </Table>
          ) : (
            <Empty>暂无充值申请</Empty>
          ))}
      </section>

      {modal === 'key' && (
        <Modal
          title="创建 API 密钥"
          description="为每个项目单独创建密钥。密钥只能使用所选币种的余额。"
          onClose={() => set(null)}
        >
          <Form
            caption="生成密钥"
            submit={async (form) => {
              const result = await api<{ key: string }>('/api/me/keys', {
                label: str(form, 'label'),
                currency: str(form, 'currency'),
              })
              setSecret(result.key)
              set(null)
              await refresh()
            }}
          >
            <Field title="名称" name="label" maxLength={40} placeholder="例如，数据看板" />
            <Field title="使用余额">
              <select name="currency">
                {units(settings?.currency).map((v) => (
                  <option value={v} key={v}>
                    {currencyName(v)}
                  </option>
                ))}
              </select>
            </Field>
          </Form>
        </Modal>
      )}
      {secret && (
        <Secret
          value={secret}
          onDone={() => {
            setSecret('')
            tell('密钥已创建。打开 API 目录，选择接口即可试用。')
          }}
        />
      )}
      {modal && typeof modal === 'object' && (
        <Modal
          confirm
          title="撤销这把密钥？"
          description={
            modal.label + ' · ' + modal.prefix + '… 撤销后将立即停止接受新请求，操作无法撤回。'
          }
          onClose={() => set(null)}
        >
          <Form
            caption="确认撤销"
            destructive
            submit={async () => {
              await api('/api/me/keys/' + modal.id, undefined, 'DELETE')
              await done('密钥已撤销。')
            }}
            secondary={
              <Button variant="outline" type="button" onClick={() => set(null)}>
                取消
              </Button>
            }
          />
        </Modal>
      )}
      {modal === 'test-credit' && !settings && (
        <Modal
          title="申请测试点"
          description="由运营人员审核发放。测试点不可提现或兑换，请勿转账。"
          onClose={() => set(null)}
        >
          <Form
            caption="提交测试申请"
            submit={async (form) => {
              await api('/api/me/payments', {
                currency: 'TST',
                amount: minor(str(form, 'amount')),
                nonce: id.current,
              })
              show('充值申请')
              await done('测试点申请已提交，等待审核。无需转账。')
            }}
          >
            <Money title="申请数量 · 测试点" />
          </Form>
        </Modal>
      )}
      {modal === 'deposit' && settings && (
        <Modal
          title="申请充值"
          description="提交后会获得申请编号。请按下方说明转账并备注编号，运营人员核实到账后入账。"
          onClose={() => set(null)}
        >
          <p className="mb-4 rounded-lg bg-slate-50 p-4 text-sm leading-6 break-words whitespace-pre-line">
            {settings.instructions}
          </p>
          <Form
            caption="提交充值申请"
            submit={async (form) => {
              const result = await api<{ id: string }>('/api/me/payments', {
                currency: settings.currency,
                amount: minor(str(form, 'amount')),
                nonce: id.current,
                instructions: settings.instructions,
              })
              show('充值申请')
              await done('申请已提交。请在转账时备注 ' + result.id)
            }}
          >
            <Money title={'金额 · ' + settings.currency} />
          </Form>
        </Modal>
      )}
    </div>
  )
}
