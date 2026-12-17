import { quotaInfo } from '@/packages/trials/client'
import { Statement } from '@/components/Statement'
import { Account, Rotate } from '@/components/Account'
import { Ledger, OrderSearch, Paged } from './Orders'
import { type Actions } from '@/packages/store/client'
import { accountTabs } from '@/packages/navigation/index'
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
import { amount, currencyName, minor, units } from '@/packages/money/index'
import { api, str, when } from '@/packages/http/client'
import { type Credential } from '@/packages/keys/model'
import { type Deposit } from '@/packages/deposits/model'
import { type Profile } from '@/packages/profile/model'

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
        <p role="alert" className="text-sm text-warning">
          账号已暂停新调用。已有订单仍可查询。
          <a className="underline" href="/#contact">
            联系支持
          </a>
        </p>
      )}
      {notice && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-lg border bg-subtle px-4 py-3 text-sm break-all text-ink"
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
              className="flex flex-wrap items-center justify-between gap-6 border-y py-6"
            >
              <div>
                <h2 className="flex items-center gap-2 text-sm text-muted">
                  <Wallet className="size-4" /> {testing ? '测试点余额' : '可用余额'}
                </h2>
                <div className="my-2 text-[2rem] leading-10 font-medium tracking-tight">
                  {amount(w?.available ?? 0, cur)}
                </div>
                <p className="text-sm text-muted">冻结 {amount(w?.held ?? 0, cur)}</p>
                {testing && (
                  <div className="mt-3 space-y-1 text-sm">
                    <p>
                      搜索与采集器 · 个人剩余 {trial.personal} / {quota.perAccount} 次
                    </p>
                    <p className="text-muted">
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
                    await done('已领取 1.00 测试点。请使用测试点对应的 API 密钥调用接口。')
                  }}
                  caption="领取 1.00 测试点"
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
        <div className="flex flex-wrap items-center gap-x-2 text-sm leading-6 text-muted">
          <Gift className="size-4 shrink-0" />
          申请测试点只增加余额，不增加试用次数。
          {payments.some((p) => p.state === 'pending' && p.currency === 'TST') ? (
            <button className="btn btn-link" onClick={paymentsTab}>
              查看待审核的测试点申请
            </button>
          ) : (
            <button className="btn btn-link" onClick={startDeposit}>
              申请测试点
            </button>
          )}
        </div>
      )}
      {settings && payments.some((p) => p.state === 'pending' && p.currency === settings.currency) && (
        <section className="rounded-lg border bg-canvas p-5">
          <h2 className="font-medium">转账说明 · {settings.currency}</h2>
          <p className="mt-2 text-sm leading-6 break-words whitespace-pre-line text-muted">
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
                          <button className="btn btn-ghost btn-sm text-error" onClick={() => set(k)}>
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
          <Empty>还没有 API 密钥。创建后可在接口页调试，或在服务端使用。</Empty>
        )}
      </Panel>
      {profile.directoryFeedback && (
        <TrialFeedback directory key={'directory-' + member.id} account={member.id} />
      )}
      {profile.trialFeedback && <TrialFeedback key={member.id} account={member.id} />}
      <section className="min-w-0 border-b">
        <h2 className="sr-only">交易明细</h2>
        <nav aria-label="控制台栏目" className="mb-4 flex flex-wrap gap-x-5 border-b">
          {accountTabs.map(({ path, label: name }) => (
            <button
              key={name}
              className="vbg-custom-tab"
              aria-pressed={tab === name}
              onClick={() => {
                location.hash = path
              }}
            >
              {name}
            </button>
          ))}
        </nav>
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
                      <td>{row.trial ? '首次领取测试点' : row.note || '—'}</td>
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
          description="为每个项目单独创建密钥。请选用与接口计价单位一致的余额。"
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
          description={modal.label + ' · ' + modal.prefix + '… 撤销后，这把密钥将立即失效，无法恢复。'}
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
              ? '请先提交申请，再按收款说明转账，备注申请编号。运营人员核实到账后会更新余额。'
              : '审核通过后，测试点将计入余额。搜索与采集的试用次数保持不变。'
          }
          onClose={() => set(null)}
        >
          {settings && (
            <p className="mb-4 rounded-lg bg-subtle p-4 text-sm leading-6 break-words whitespace-pre-line">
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
