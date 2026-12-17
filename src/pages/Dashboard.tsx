import { Statement } from '@/components/Statement'
import { Account, Rotate } from '@/components/Account'
import { Ledger, OrderSearch, Paged } from './Orders'
import { quotaInfo, type Actions } from '@/lib/market'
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
  quota,
}: {
  quota: Actions['quota']
  path: string
  profile: Profile
  refresh: () => Promise<void>
}) {
  const [modal, set] = useState<'key' | 'deposit' | 'test-credit' | Credential | null>(null)
  const [rotation, rotate] = useState<Credential>()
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
        : '测试点申请已提交，等待审核。',
    )
  }
  const canClaim = !profile.trialClaimed
  const trial = quotaInfo({ profile, quota })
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
      {profile.restricted && (
        <p role="alert" className="text-sm text-amber-900">
          账号已暂停新调用。已有订单仍可查询。
          <a className="underline" href="/#contact">
            联系支持
          </a>
        </p>
      )}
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
                <p className="text-sm text-teal-100">冻结 {amount(w?.held ?? 0, cur)}</p>
                {testing && (
                  <div className="mt-3 space-y-1 text-sm">
                    <p>
                      搜索与采集器 · 个人剩余 {trial.personal} / {quota.perAccount} 次
                    </p>
                    <p className="text-teal-100">
                      全站剩余 {trial.shared} / {quota.total} 次
                    </p>
                    {trial.exhausted && <p>{trial.exhausted}。仍可查看历史订单或使用公开数据。</p>}
                  </div>
                )}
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
                <a href={trial.exhausted ? '#catalog/public' : '#catalog'} className="btn btn-secondary">
                  {trial.exhausted ? '查看公开数据' : '浏览接口'}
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
          {trial.exhausted ? '申请测试点只增加余额，不增加试用次数。' : '需要更多测试点？'}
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
          <Paged
            first={{ items: keys, next: profile.next.keys }}
            key={keys[0].id + keys.filter((k) => !k.revoked_at).length}
            load={(after) => api('/api/me/history', { kind: 'keys', after })}
          >
            {(rows) => (
              <Table
                head={['名称', '密钥前缀', '币种', '调用次数', '最近使用', '创建时间', '状态', '操作']}
              >
                {rows.map((k) => (
                  <tr key={k.id}>
                    <td>{k.label}</td>
                    <td>
                      <code>{k.prefix}…</code>
                    </td>
                    <td>{currencyName(k.currency)}</td>
                    <td>{k.calls}</td>
                    <td>{k.last_used ? when(k.last_used) : '—'}</td>
                    <td>{when(k.created_at)}</td>
                    <td>{k.revoked_at ? '已撤销' : '有效'}</td>
                    <td>
                      {!k.revoked_at && (
                        <>
                          <button className="btn btn-link btn-sm" onClick={() => rotate(k)}>
                            轮换
                          </button>
                          <button className="btn btn-ghost btn-sm text-red-700" onClick={() => set(k)}>
                            撤销
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Paged>
        ) : (
          <Empty>还没有密钥。创建一把密钥后，即可从目录试用接口。</Empty>
        )}
      </Panel>
      {profile.directoryFeedback && (
        <TrialFeedback directory key={'directory-' + member.id} account={member.id} />
      )}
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
        </div>
        {tab === '用量与账单' && (
          <Statement
            key={ledger[0]?.seq}
            units={[...new Set([...currencies, ...wallets.map((w) => w.currency)])]}
          />
        )}
        {tab === '账号与安全' && <Account member={member} refresh={refresh} />}
        {tab === '调用记录' && <OrderSearch first={{ items: calls, next: profile.next.calls }} />}
        {tab === '账本流水' &&
          (ledger.length ? (
            <Paged
              first={{ items: ledger, next: profile.next.ledger }}
              key={ledger[0].seq}
              load={(after) => api('/api/me/history', { kind: 'ledger', after })}
            >
              {(entries) => <Ledger entries={entries} />}
            </Paged>
          ) : (
            <Empty>领取测试点或完成充值后，可在这里核对余额变化。</Empty>
          ))}
        {tab === '充值申请' &&
          (payments.length ? (
            <Paged
              first={{ items: payments, next: profile.next.payments }}
              key={payments[0].id + payments[0].state}
              load={(after) => api('/api/me/history', { kind: 'payments', after })}
            >
              {(rows) => (
                <Table head={['申请时间', '金额', '状态', '说明', '转账附言 / 申请编号']}>
                  {rows.map((row) => (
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
              )}
            </Paged>
          ) : (
            <Empty>暂无充值申请</Empty>
          ))}
      </section>

      {rotation && (
        <Rotate
          credential={rotation}
          close={() => rotate(undefined)}
          done={async () => {
            rotate(undefined)
            await done('新 API 密钥已生效。')
          }}
        />
      )}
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
            tell('密钥已创建。可在接口页调试，或在自己的服务端调用。')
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
              : '提交后由运营人员审核。'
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
