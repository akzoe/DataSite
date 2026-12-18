import CustomerBilling from '@/components/CustomerBilling'
import CustomerTeam from '@/components/CustomerTeam'
import CustomerProfile from '@/components/CustomerProfile'
import CustomerPlayground from '@/components/CustomerPlayground'
import CustomerMetrics, { CustomerActivity } from '@/components/CustomerMetrics'
import { CustomerNav } from '@/components/CustomerNav'
import { Pricing } from './Pricing'
import type { Market } from '@/packages/store/client'
import { issueKey, revokeKey } from '@/packages/keys/client'
import { quotaInfo } from '@/packages/trials/client'
import { Statement } from '@/components/Statement'
import { Account, Rotate } from '@/components/Account'
import { Ledger, OrderDetails, OrderSearch, OrderRows, Paged } from './Orders'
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
import { amount, currencyName, units } from '@/packages/money/index'
import { str, when } from '@/packages/presentation/index'
import { api } from '@/packages/http/client'
import { type Credential } from '@/packages/keys/model'
import { beginDeposit } from '@/packages/deposits/client'
import { type Profile } from '@/packages/profile/model'

type DashboardProps = {
  order: string | null
  market?: Market
  start: () => void
  quota: Actions['quota']
  path: string
  profile: Profile
  refresh: () => Promise<void>
}

export default function Dashboard(props: DashboardProps) {
  const current = accountTabs.find((t) => t.path === props.path) ?? accountTabs[0]
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-9">
      <CustomerNav path={props.order ? 'dashboard/calls' : current.path} />
      {props.order ? (
        <OrderDetails key={props.order} id={props.order} operator={false} />
      ) : (
        <CustomerPage {...props} current={current} />
      )}
    </div>
  )
}

function CustomerPage({
  market,
  start,
  profile,
  refresh,
  current,
  quota,
}: DashboardProps & { current: (typeof accountTabs)[number] }) {
  const [modal, set] = useState<'key' | 'deposit' | 'test-credit' | Credential | null>(null)
  const [rotation, rotate] = useState<Credential>()
  const [secret, setSecret] = useState('')
  const [notice, tell] = useState('')
  const tab = current.path
  const overview = tab === 'dashboard'
  const [revision, bump] = useState(0)
  const query = new URLSearchParams(location.hash.split('?')[1]).get('slug') ?? ''
  const selectedApi = /^[a-z][a-z0-9-]{1,47}$/.test(query) ? query : ''
  const paymentsTab = () => {
    location.hash = 'dashboard/payments'
  }
  const deposit = useRef<ReturnType<typeof beginDeposit> | null>(null)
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
    deposit.current = beginDeposit(settings)
    set(settings ? 'deposit' : 'test-credit')
  }
  async function apply(form: FormData) {
    if (!deposit.current) throw new Error('Reopen the request form and try again.')
    const message = await deposit.current(str(form, 'amount'))
    paymentsTab()
    await done(message)
  }
  const canClaim = !profile.trialClaimed
  const trial = quotaInfo({ profile, quota })
  const showBalance =
    overview ||
    ['dashboard/credits', 'dashboard/plan', 'dashboard/payments', 'dashboard/ledger'].includes(tab)
  const threshold = profile.alertThreshold
  return (
    <>
      <div className="min-w-0 space-y-6">
        <Title
          title={current.label}
          text={
            <span className="break-all">
              {member.name} · {member.email}
            </span>
          }
          action={
            <button
              className="btn btn-outline"
              onClick={async () => {
                await refresh()
                bump((n) => n + 1)
              }}
            >
              <RefreshCw />
              Refresh
            </button>
          }
        />
        {threshold > 0 && profile.sponsoredUsed * 100 >= threshold * quota.perAccount && (
          <p className="rounded-lg border p-4 text-sm text-warning">
            You’ve used {profile.sponsoredUsed} of {quota.perAccount} search and scraping trial calls.{' '}
            <a className="underline" href="/#dashboard/plan">
              Review your allowance
            </a>
          </p>
        )}
        {profile.restricted && (
          <p role="alert" className="text-sm text-warning">
            New API calls are paused for your account. You can still view past orders.{' '}
            <a className="underline" href="/legal/contact">
              Contact support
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
              Dismiss
            </button>
          </div>
        )}

        {showBalance && (
          <>
            {' '}
            <div className={currencies.length > 1 ? 'grid gap-4 md:grid-cols-2' : 'grid gap-4'}>
              {currencies.map((cur) => {
                const w = wallets.find((w) => w.currency === cur)
                const testing = cur === 'TST'
                return (
                  <section
                    key={cur}
                    className="flex flex-wrap items-center justify-between gap-5 rounded-lg border p-5"
                  >
                    <div>
                      <h2 className="flex items-center gap-2 text-sm text-muted">
                        <Wallet className="size-4" />{' '}
                        {testing ? 'Test credit balance' : 'Available balance'}
                      </h2>
                      <div className="my-2 text-[2rem] leading-10 font-medium tracking-tight">
                        {amount(w?.available ?? 0, cur)}
                      </div>
                      <p className="text-sm text-muted">On hold · {amount(w?.held ?? 0, cur)}</p>
                      {testing && (
                        <div className="mt-3 space-y-1 text-sm">
                          <p>
                            Search and scraping · Your remaining calls: {trial.personal} /{' '}
                            {quota.perAccount}
                          </p>
                          <progress
                            className="mt-1 block h-1.5 w-full accent-current"
                            aria-label="Remaining trial calls"
                            max={quota.perAccount}
                            value={trial.personal}
                          />
                          <p className="text-muted">
                            Calls left across all accounts: {trial.shared} / {quota.total}
                          </p>
                          {trial.exhausted && (
                            <p>{trial.exhausted}. You can still view past orders or use public data.</p>
                          )}
                        </div>
                      )}
                    </div>
                    {testing && canClaim ? (
                      <Form
                        submit={async () => {
                          await api('/api/me/trial', {})
                          await done(
                            'You claimed 1.00 test credit. Use an API key linked to your test credit balance.',
                          )
                        }}
                        caption="Claim 1.00 test credit"
                      />
                    ) : !testing && settings && !profile.canRequestTransfer ? (
                      <span>No other operator is available to review top-ups.</span>
                    ) : !testing && settings ? (
                      <button className="btn btn-secondary" onClick={startDeposit}>
                        <Plus />
                        Request a top-up
                      </button>
                    ) : testing ? (
                      <a
                        href={trial.exhausted ? '#catalog/public' : '#catalog'}
                        className="btn btn-secondary"
                      >
                        {trial.exhausted ? 'View public data' : 'Browse APIs'}
                        <ArrowRight />
                      </a>
                    ) : (
                      <span>Payments paused</span>
                    )}
                  </section>
                )
              })}
            </div>
            {!settings && (
              <div className="flex flex-wrap items-center gap-x-2 text-sm leading-6 text-muted">
                <Gift className="size-4 shrink-0" />
                Extra test credits increase your balance but do not give you more trial calls.
                {payments.some((p) => p.state === 'pending' && p.currency === 'TST') ? (
                  <button className="btn btn-link" onClick={paymentsTab}>
                    View pending test credit request
                  </button>
                ) : (
                  <button className="btn btn-link" onClick={startDeposit}>
                    Request test credits
                  </button>
                )}
              </div>
            )}
            {settings &&
              payments.some((p) => p.state === 'pending' && p.currency === settings.currency) && (
                <section className="rounded-lg border bg-canvas p-5">
                  <h2 className="font-medium">Transfer instructions · {settings.currency}</h2>
                  <p className="mt-2 text-sm leading-6 break-words whitespace-pre-line text-muted">
                    {settings.instructions}
                  </p>
                  <button className="btn btn-link px-0" onClick={paymentsTab}>
                    View top-up requests and transfer references
                  </button>
                </section>
              )}
          </>
        )}
        <div className="min-w-0 space-y-6" key={tab + ':' + revision}>
          {overview && (
            <>
              <Panel
                title="API keys"
                action={
                  <button className="btn btn-primary btn-sm" onClick={() => set('key')}>
                    <Plus />
                    Create key
                  </button>
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-5 text-sm">
                  <p className="min-w-0 wrap-anywhere">
                    {keys.length ? (
                      <>
                        Latest key · {keys[0].label} · <code>{keys[0].prefix}…</code> ·{' '}
                        {keys[0].revoked_at ? 'Revoked' : 'Active'}
                      </>
                    ) : (
                      'Create a key for your first project. Save it when it appears.'
                    )}
                  </p>
                  <a
                    className="inline-flex items-center gap-2 font-medium underline"
                    href="/#dashboard/keys"
                  >
                    View all keys <ArrowRight className="size-4" />
                  </a>
                </div>
              </Panel>
              <CustomerActivity />
              <Panel
                title="Recent API calls"
                action={
                  <a href="/#dashboard/calls" className="btn btn-link">
                    View history
                  </a>
                }
              >
                {calls.length ? (
                  <OrderRows rows={calls.slice(0, 3)} operator={false} />
                ) : (
                  <Empty>
                    Open the{' '}
                    <a className="underline" href="/#dashboard/playground">
                      Playground
                    </a>{' '}
                    to try your first API.
                  </Empty>
                )}
              </Panel>
            </>
          )}
          {tab === 'dashboard/keys' && (
            <>
              {' '}
              <Panel
                title="API keys"
                action={
                  <button className="btn btn-primary" onClick={() => set('key')}>
                    <Plus />
                    Create key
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
                        head={[
                          'Name',
                          'Key prefix',
                          'Currency',
                          'Calls',
                          'Last used',
                          'Created',
                          'Status',
                          'Actions',
                        ]}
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
                            <td>{k.revoked_at ? 'Revoked' : 'Active'}</td>
                            <td>
                              {!k.revoked_at && (
                                <>
                                  <button className="btn btn-link btn-sm" onClick={() => rotate(k)}>
                                    Rotate
                                  </button>
                                  <button
                                    className="btn btn-ghost btn-sm text-error"
                                    onClick={() => set(k)}
                                  >
                                    Revoke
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
                  <Empty>
                    No API keys yet. Create a key to try an API here or call it from your server.
                  </Empty>
                )}
              </Panel>
            </>
          )}
          {(overview || tab === 'dashboard/usage') && (
            <>
              {' '}
              {profile.directoryFeedback && (
                <TrialFeedback directory key={'directory-' + member.id} account={member.id} />
              )}
              {profile.trialFeedback && <TrialFeedback key={member.id} account={member.id} />}
            </>
          )}
          {tab === 'dashboard/plan' && (
            <>
              <Panel title={settings ? 'Pay as you go' : 'Free trial'}>
                <div className="space-y-3 px-5 pb-5 text-sm">
                  <p>
                    Search and scraping share one trial allowance. Each accepted trial order counts,
                    including failures. Public data examples use a separate balance.
                  </p>
                  <div className="flex flex-wrap gap-4">
                    <a className="underline" href="/#dashboard/change-plan">
                      Compare plans
                    </a>
                    <a className="underline" href="/#dashboard/credits">
                      Get extra credits
                    </a>
                    <a className="underline" href="/#dashboard/usage">
                      View monthly usage
                    </a>
                  </div>
                </div>
              </Panel>
              <Panel title="Usage alerts">
                <Form
                  className="max-w-lg px-5 pb-5"
                  caption="Save alert"
                  submit={async (form) => {
                    await api('/api/me/alerts', { threshold: Number(str(form, 'threshold')) })
                    await done('Usage alert saved.')
                  }}
                >
                  <Field
                    title="Show a dashboard alert"
                    hint="Applies to your personal search and scraping trial allowance."
                  >
                    <select name="threshold" defaultValue={threshold}>
                      {[75, 90, 100, 0].map((n) => (
                        <option key={n} value={n}>
                          {n ? 'At ' + n + '% used' : 'Off'}
                        </option>
                      ))}
                    </select>
                  </Field>
                </Form>
              </Panel>
            </>
          )}
          {tab === 'dashboard/change-plan' && (
            <Pricing
              start={start}
              profile={profile}
              refresh={refresh}
              quota={quota}
              paymentsOpen={!!settings}
              embedded
            />
          )}
          {tab === 'dashboard/credits' && (
            <a className="btn btn-outline" href="/#dashboard/payments">
              Review top-up requests
            </a>
          )}
          {tab === 'dashboard/profile' && <CustomerProfile profile={profile} refresh={refresh} />}
          {tab === 'dashboard/team' && <CustomerTeam profile={profile} refresh={refresh} />}
          {tab === 'dashboard/playground' && market && (
            <CustomerPlayground market={market} profile={profile} />
          )}
          {['dashboard/billing', 'dashboard/methods', 'dashboard/invoices'].includes(tab) && (
            <CustomerBilling path={tab} profile={profile} startDeposit={startDeposit} />
          )}
          {[
            'dashboard/metrics',
            'dashboard/engines',
            'dashboard/timing',
            'dashboard/success',
            'dashboard/users',
          ].includes(tab) && <CustomerMetrics path={tab} />}
          {tab === 'dashboard/usage' && (
            <Statement
              key={ledger[0]?.seq}
              units={[...new Set([...currencies, ...wallets.map((w) => w.currency)])]}
            />
          )}
          {tab === 'dashboard/account' && <Account member={member} refresh={refresh} />}
          {tab === 'dashboard/calls' && (
            <Panel title="Order history">
              <OrderSearch
                key={selectedApi}
                initialQuery={selectedApi}
                first={{ items: calls, next: profile.next.calls }}
              />
            </Panel>
          )}
          {tab === 'dashboard/ledger' &&
            (ledger.length ? (
              <Paged
                first={{ items: ledger, next: profile.next.ledger }}
                key={ledger[0].seq}
                load={(after) => api('/api/me/history', { kind: 'ledger', after })}
              >
                {(entries) => <Ledger entries={entries} />}
              </Paged>
            ) : (
              <Empty>Claim test credits or complete a top-up to see balance changes here.</Empty>
            ))}
          {tab === 'dashboard/payments' &&
            (payments.length ? (
              <Paged
                first={{ items: payments, next: profile.next.payments }}
                key={payments[0].id + payments[0].state}
                load={(after) => api('/api/me/history', { kind: 'payments', after })}
              >
                {(rows) => (
                  <Table
                    head={['Requested', 'Amount', 'Status', 'Note', 'Transfer reference / request ID']}
                  >
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td>{when(row.created_at)}</td>
                        <td>{amount(row.amount, row.currency)}</td>
                        <td>
                          <State state={row.state} />
                        </td>
                        <td>{row.trial ? 'Initial test credits' : row.note || '—'}</td>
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
              <Empty>No top-up requests yet.</Empty>
            ))}
        </div>
      </div>

      {rotation && (
        <Rotate
          credential={rotation}
          close={() => rotate(undefined)}
          done={async () => {
            rotate(undefined)
            await done('Your new API key is active.')
          }}
        />
      )}
      {modal === 'key' && (
        <Modal
          title="Create API key"
          description="Create a separate key for each project. Choose a balance that matches the API’s billing currency."
          onClose={() => set(null)}
        >
          <Form
            caption="Generate key"
            submit={async (form) => {
              const result = await issueKey(str(form, 'label'), str(form, 'currency'))
              setSecret(result.key)
              set(null)
              await refresh()
            }}
          >
            <Field title="Name" name="label" maxLength={40} placeholder="e.g., Analytics dashboard" />
            <Field title="Balance">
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
            tell('API key created. Try it on the API page or use it from your server.')
          }}
        />
      )}
      {modal && typeof modal === 'object' && (
        <Modal
          confirm
          title="Revoke this API key?"
          description={
            modal.label +
            ' · ' +
            modal.prefix +
            '… This key will stop working immediately. You cannot undo this action.'
          }
          onClose={() => set(null)}
        >
          <Form
            caption="Confirm revocation"
            destructive
            submit={async () => {
              await revokeKey(modal.id)
              await done('API key revoked.')
            }}
            secondary={
              <button className="btn btn-outline" type="button" onClick={() => set(null)}>
                Cancel
              </button>
            }
          />
        </Modal>
      )}
      {((modal === 'test-credit' && !settings) || (modal === 'deposit' && settings)) && (
        <Modal
          title={settings ? 'Request a top-up' : 'Request test credits'}
          description={
            settings
              ? 'Submit your request first. Follow the transfer instructions and include the request ID as the reference. We will update your balance after we verify the payment.'
              : 'Once approved, the credits will appear in your balance. Your trial limit for search and scraping will stay the same.'
          }
          onClose={() => set(null)}
        >
          {settings && (
            <p className="mb-4 rounded-lg bg-subtle p-4 text-sm leading-6 break-words whitespace-pre-line">
              {settings.instructions}
            </p>
          )}
          <Form
            caption={settings ? 'Submit top-up request' : 'Submit test credit request'}
            submit={apply}
          >
            <Money title={settings ? 'Amount · ' + settings.currency : 'Amount · test credits'} />
          </Form>
        </Modal>
      )}
    </>
  )
}
