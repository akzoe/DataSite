import { issueKey, revokeKey } from '@/packages/keys/client'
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
import { amount, currencyName, units } from '@/packages/money/index'
import { str, when } from '@/packages/presentation/index'
import { api } from '@/packages/http/client'
import { type Credential } from '@/packages/keys/model'
import { beginDeposit } from '@/packages/deposits/client'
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
  const tab = accountTabs.find((t) => t.path === path)?.path ?? accountTabs[0].path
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
  return (
    <div className="space-y-6">
      <Title
        title="Dashboard"
        text={
          <span className="break-all">
            {member.name} · {member.email}
          </span>
        }
        action={
          <button className="btn btn-outline" onClick={() => void refresh()}>
            <RefreshCw />
            Refresh
          </button>
        }
      />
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
                  <Wallet className="size-4" /> {testing ? 'Test credit balance' : 'Available balance'}
                </h2>
                <div className="my-2 text-[2rem] leading-10 font-medium tracking-tight">
                  {amount(w?.available ?? 0, cur)}
                </div>
                <p className="text-sm text-muted">On hold · {amount(w?.held ?? 0, cur)}</p>
                {testing && (
                  <div className="mt-3 space-y-1 text-sm">
                    <p>
                      Search and scraping · Your remaining calls: {trial.personal} / {quota.perAccount}
                    </p>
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
                <a href={trial.exhausted ? '#catalog/public' : '#catalog'} className="btn btn-secondary">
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
      {settings && payments.some((p) => p.state === 'pending' && p.currency === settings.currency) && (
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
                          <button className="btn btn-ghost btn-sm text-error" onClick={() => set(k)}>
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
          <Empty>No API keys yet. Create a key to try an API here or call it from your server.</Empty>
        )}
      </Panel>
      {profile.directoryFeedback && (
        <TrialFeedback directory key={'directory-' + member.id} account={member.id} />
      )}
      {profile.trialFeedback && <TrialFeedback key={member.id} account={member.id} />}
      <section className="min-w-0 border-b">
        <h2 className="sr-only">Transaction details</h2>
        <nav aria-label="Dashboard sections" className="mb-4 flex flex-wrap gap-x-5 border-b">
          {accountTabs.map(({ path, label: name }) => (
            <button
              key={path}
              className="vbg-custom-tab"
              aria-pressed={tab === path}
              onClick={() => {
                location.hash = path
              }}
            >
              {name}
            </button>
          ))}
        </nav>
        {tab === 'dashboard/usage' && (
          <Statement
            key={ledger[0]?.seq}
            units={[...new Set([...currencies, ...wallets.map((w) => w.currency)])]}
          />
        )}
        {tab === 'dashboard/account' && <Account member={member} refresh={refresh} />}
        {tab === 'dashboard' && <OrderSearch first={{ items: calls, next: profile.next.calls }} />}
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
      </section>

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
    </div>
  )
}
