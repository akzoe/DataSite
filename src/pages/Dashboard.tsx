import { accountTabs } from '@/lib/navigation'
import { useRef, useState } from 'react'
import { ArrowRight, Gift, Plus, RefreshCw, Wallet } from 'lucide-react'
import { TrialFeedback } from '@/components/TrialFeedback'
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
  type Deposit,
  type Profile,
} from '@/lib/api'

export function Dashboard({
  profile,
  refresh,
  path,
}: {
  path: string
  profile: Profile
  refresh: () => Promise<void>
}) {
  const [modal, set] = useState<'key' | 'deposit' | 'test-credit' | Credential | null>(null)
  const [secret, setSecret] = useState('')
  const [notice, tell] = useState('')
  const tab = accountTabs.find((t) => t.path === path)?.label ?? accountTabs[0].label
  const paymentsTab = () => {
    location.hash = 'dashboard/payments'
  }
  const id = useRef('')
  const { member, wallets, keys, payments, calls, ledger, settings } = profile
  const currencies = units(settings?.currency)
  for (const wallet of wallets)
    if (!currencies.includes(wallet.currency)) currencies.push(wallet.currency)
  async function done(message: string) {
    set(null)
    tell(message)
    await refresh()
  }
  function startDeposit() {
    id.current = crypto.randomUUID()
    set(settings ? 'deposit' : 'test-credit')
  }
  async function apply(form: FormData) {
    const result = await api<Pick<Deposit, 'id' | 'state'>>('/api/me/payments', {
      currency: settings?.currency ?? 'TST',
      amount: minor(str(form, 'amount'), settings?.currency ?? 'TST', 'payment'),
      nonce: id.current,
      instructions: settings?.instructions,
    })
    paymentsTab()
    if (result.state === 'approved') return done('这笔申请已入账，请勿重复转账。')
    if (result.state === 'rejected') return done('这笔申请已驳回，请勿转账。请在下方核对原因。')
    await done(
      settings
        ? '申请已提交。请核对当前转账说明和申请编号，已转账请勿重复操作。编号 ' + result.id
        : '测试点申请已提交，等待审核。无需转账。',
    )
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
          <button className="btn btn-outline" onClick={() => void refresh()}>
            <RefreshCw />
            刷新
          </button>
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
      <div className={currencies.length > 1 ? 'grid gap-4 md:grid-cols-2' : 'grid gap-4'}>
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
              ) : !testing && settings && !profile.canRequestTransfer ? (
                <span>暂无其他运营人员可审核充值</span>
              ) : !testing && settings ? (
                <button className="btn btn-secondary" onClick={startDeposit}>
                  <Plus />
                  申请充值
                </button>
              ) : testing ? (
                <a href="#catalog/available" className="btn btn-secondary">
                  试用接口
                  <ArrowRight />
                </a>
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
            <button className="btn btn-link" onClick={paymentsTab}>
              查看待审测试申请
            </button>
          ) : (
            <button className="btn btn-link" onClick={startDeposit}>
              申请测试点
            </button>
          )}
        </div>
      )}
      {settings && payments.some((p) => p.state === 'pending' && p.currency === settings.currency) && (
        <section className="rounded-xl border bg-white p-5">
          <h2 className="font-medium">转账说明 · {settings.currency}</h2>
          <p className="mt-2 text-sm leading-6 break-words whitespace-pre-line text-slate-600">
            {settings.instructions}
          </p>
          <button className="btn btn-link px-0" onClick={paymentsTab}>
            查看充值申请和转账附言
          </button>
        </section>
      )}
      <Panel
        title="API 密钥"
        action={
          <button className="btn btn-primary" onClick={() => set('key')}>
            <Plus />
            创建密钥
          </button>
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
                    <button className="btn btn-ghost btn-sm text-red-700" onClick={() => set(k)}>
                      撤销
                    </button>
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
          {accountTabs.map(({ path, label: name }) => (
            <button
              key={name}
              className={tab === name ? 'btn btn-sm btn-secondary' : 'btn btn-sm btn-ghost'}
              aria-pressed={tab === name}
              onClick={() => {
                location.hash = path
              }}
            >
              {name}
            </button>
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
              <a href="#catalog/available" className="text-teal-700 underline">
                浏览可调用 API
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
            tell('密钥已创建。打开「可调用 API」，选择接口即可试用。')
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
              <button className="btn btn-outline" type="button" onClick={() => set(null)}>
                取消
              </button>
            }
          />
        </Modal>
      )}
      {((modal === 'test-credit' && !settings) || (modal === 'deposit' && settings)) && (
        <Modal
          title={settings ? '申请充值' : '申请测试点'}
          description={
            settings
              ? '提交后会获得申请编号。请按下方说明转账并备注编号，运营人员核实到账后入账。'
              : '由运营人员审核发放。测试点不可提现或兑换，请勿转账。'
          }
          onClose={() => set(null)}
        >
          {settings && (
            <p className="mb-4 rounded-lg bg-slate-50 p-4 text-sm leading-6 break-words whitespace-pre-line">
              {settings.instructions}
            </p>
          )}
          <Form caption={settings ? '提交充值申请' : '提交测试申请'} submit={apply}>
            <Money title={settings ? '金额 · ' + settings.currency : '申请数量 · 测试点'} />
          </Form>
        </Modal>
      )}
    </div>
  )
}
