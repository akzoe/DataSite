import { useState } from 'react'
import { Download, CreditCard, Landmark } from 'lucide-react'
import { amount, membershipPlans, pointsLabel, type MembershipPlan } from '@/packages/money/index'
import { beginMembership } from '@/packages/deposits/client'
import { str } from '@/packages/presentation/index'
import {
  billingPath,
  receipts,
  receiptDownload,
  saveBilling,
  type BillingProfile,
} from '@/packages/profile/billing'
import type { Profile } from '@/packages/profile/model'
import { Paged } from '@/pages/Orders'
import { Empty, Field, Form, Modal, Panel } from './shared'
import { useRecords } from './useRecords'

type Props = { path: string; profile: Profile; startDeposit: () => void }

export default function CustomerBilling({ path, profile, startDeposit }: Props) {
  if (path === 'dashboard/billing') return <Contact key={profile.member.id} member={profile.member} />
  if (path === 'dashboard/invoices') return <Invoices key={profile.member.id} />
  return (
    <div className="space-y-5">
      <Membership profile={profile} />
      <Panel title="Payment methods">
        <div className="divide-y px-5 text-sm">
          <div className="flex items-start gap-3 pb-5">
            <CreditCard className="size-5 shrink-0 text-muted" />
            <div className="space-y-1">
              <h3 className="font-medium">Credit card</h3>
              <p className="guide">Card checkout is unavailable. Never send card details to support.</p>
            </div>
          </div>
          <div className="flex items-start gap-3 py-5">
            <Landmark className="size-5 shrink-0 text-muted" />
            <div className="min-w-0 space-y-3">
              <h3 className="font-medium">Account top-ups</h3>
              {profile.settings ? (
                <>
                  <p className="guide">
                    Submit a request in {profile.settings.currency} before paying. Include your request
                    ID so we can match the transfer to your account.
                  </p>
                  <p className="rounded-md bg-subtle p-3 wrap-anywhere whitespace-pre-line">
                    {profile.settings.instructions}
                  </p>
                  {profile.canRequestTransfer ? (
                    <button className="btn btn-primary" onClick={startDeposit}>
                      Request a top-up
                    </button>
                  ) : (
                    <p>No other operator is available to review top-ups.</p>
                  )}
                </>
              ) : (
                <p className="guide">
                  Paid top-ups are closed. You can use test credits for eligible APIs.
                </p>
              )}
              <a className="block font-medium underline" href="/#dashboard/payments">
                View top-up requests
              </a>
            </div>
          </div>
        </div>
      </Panel>
      <a className="btn btn-outline" href="/#dashboard/billing">
        Edit billing information
      </a>
    </div>
  )
}

function Membership({ profile }: { profile: Profile }) {
  const [message, tell] = useState('')
  const [busy, setBusy] = useState('')
  const current = profile.membership
  const planName = current ? membershipPlans.find((p) => p.id === current.plan)?.name : null
  async function buy(plan: MembershipPlan) {
    if (!profile.settings || busy) return
    setBusy(plan.id)
    tell('')
    try {
      tell(await beginMembership(profile.settings, plan)())
    } catch (e) {
      tell(e instanceof Error ? e.message : 'Request failed. Try again.')
    } finally {
      setBusy('')
    }
  }
  return (
    <Panel title="Membership">
      <div className="space-y-4 px-5 pb-5 text-sm">
        {current && planName ? (
          <p>
            <span className="font-medium">{planName}</span> · {pointsLabel(current.points)} left ·
            expires{' '}
            {new Date(current.expiresAt * 1000).toISOString().slice(0, 10)} UTC. Unused points reset
            at expiry. Calls beyond your points cost $0.005 each from your USD balance.
          </p>
        ) : (
          <p className="guide">
            No active membership. Calls use your USD balance at $0.005 each. A membership gives you
            monthly points — 1 point pays for 1 call — and unused points reset 30 days after purchase.
          </p>
        )}
        {message && (
          <p className="rounded-md bg-subtle p-3 wrap-anywhere" role="status">
            {message}
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          {membershipPlans.map((plan) => (
            <div key={plan.id} className="rounded-md border p-3 space-y-2">
              <p className="font-medium">{plan.name}</p>
              <p className="text-muted">
                {amount(plan.price, 'USD')} / month · {pointsLabel(plan.points)}
              </p>
              <button
                className="btn btn-outline btn-sm"
                disabled={!profile.settings || profile.settings.currency !== 'USD' || !!busy}
                onClick={() => buy(plan)}
              >
                {busy === plan.id ? 'Submitting…' : 'Buy membership'}
              </button>
            </div>
          ))}
        </div>
        {!profile.settings ? (
          <p className="guide">Membership purchase opens when USD top-ups open.</p>
        ) : profile.settings.currency !== 'USD' ? (
          <p className="guide">Membership is priced in USD. Top-ups are currently collected in {profile.settings.currency}.</p>
        ) : (
          <p className="guide">
            Buying sends a purchase request. Pay with the transfer instructions below, then your
            points activate after review. Renewing early resets unused points and adds 30 days.
          </p>
        )}
      </div>
    </Panel>
  )
}

function Contact({ member }: { member: Profile['member'] }) {
  const { data, status, reload } = useRecords<BillingProfile>(billingPath)
  const [confirm, setConfirm] = useState(false)
  const [message, tell] = useState('')
  async function save(details: BillingProfile['details']) {
    if (!data) return
    tell('')
    await saveBilling(data.revision, details)
    setConfirm(false)
    tell(details ? 'Billing information saved.' : 'Billing information removed.')
    reload()
  }
  const info = data?.details
  return (
    <Panel title="Billing information">
      <div className="space-y-5 px-5 pb-5">
        <p className="guide">
          Save a separate billing contact for this account. Changes leave your sign-in email and existing
          receipts intact.
        </p>
        {status}
        {message && (
          <p className="text-sm text-success" role="status">
            {message}
          </p>
        )}
        {data && (
          <Form
            key={data.revision}
            caption="Save billing information"
            secondary={
              info && (
                <button className="btn btn-outline" type="button" onClick={() => setConfirm(true)}>
                  Remove billing information
                </button>
              )
            }
            submit={async (f) =>
              save({
                name: str(f, 'name'),
                email: str(f, 'email'),
                address: str(f, 'address'),
                city: str(f, 'city'),
                region: str(f, 'region') || undefined,
                postalCode: str(f, 'postalCode') || undefined,
                country: str(f, 'country'),
                taxId: str(f, 'taxId') || undefined,
              })
            }
          >
            <div className="grid gap-5 md:grid-cols-2" onChange={() => tell('')}>
              <Field
                name="name"
                title="Full name or company"
                autoComplete="billing organization"
                maxLength={160}
                defaultValue={info?.name ?? member.name}
              />
              <Field
                name="email"
                title="Billing email"
                type="email"
                autoComplete="billing email"
                maxLength={200}
                defaultValue={info?.email ?? member.email}
              />
              <div className="md:col-span-2">
                <Field
                  name="address"
                  title="Street address"
                  autoComplete="billing address-line1"
                  maxLength={300}
                  defaultValue={info?.address}
                />
              </div>
              <Field
                name="city"
                title="City"
                autoComplete="billing address-level2"
                maxLength={100}
                defaultValue={info?.city}
              />
              <Field
                name="region"
                title="State or province (optional)"
                required={false}
                autoComplete="billing address-level1"
                maxLength={100}
                defaultValue={info?.region}
              />
              <Field
                name="postalCode"
                title="Postal code (optional)"
                required={false}
                autoComplete="billing postal-code"
                maxLength={32}
                defaultValue={info?.postalCode}
              />
              <Field
                name="country"
                title="Country or region"
                autoComplete="billing country-name"
                maxLength={100}
                defaultValue={info?.country}
              />
              <Field
                name="taxId"
                title="VAT or tax ID (optional)"
                hint="Enter a business tax ID only."
                required={false}
                autoComplete="off"
                maxLength={64}
                defaultValue={info?.taxId}
              />
            </div>
          </Form>
        )}
        {confirm && (
          <Modal
            title="Remove billing information?"
            confirm
            onClose={() => setConfirm(false)}
            description="This clears your saved billing contact, address and tax ID. Payment history stays available."
          >
            <Form
              caption="Confirm removal"
              destructive
              submit={() => save(null)}
              secondary={
                <button type="button" className="btn btn-outline" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
              }
            />
          </Modal>
        )}
      </div>
    </Panel>
  )
}

function Invoices() {
  const { data, status, reload } = useRecords(receipts)
  return (
    <div className="space-y-5">
      <Panel
        title="Top-up receipts"
        action={
          <button className="btn btn-outline btn-sm" onClick={reload}>
            Refresh receipts
          </button>
        }
      >
        <p className="guide px-5 pb-4">
          Download a receipt for each approved payment. Test credits are excluded. Receipts confirm
          balance credits and do not serve as tax invoices.
        </p>
        {status}
        {data &&
          (data.items.length ? (
            <Paged first={data} load={receipts}>
              {(rows) => (
                <ul className="divide-y">
                  {rows.map((row) => (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-4 border-t px-5 py-4 text-sm"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium">{amount(row.amount, row.currency)}</p>
                        <p className="text-muted">
                          {new Date(row.reviewed_at * 1000).toISOString().slice(0, 19).replace('T', ' ')}{' '}
                          UTC
                        </p>
                        <code className="text-xs wrap-anywhere">{row.id}</code>
                      </div>
                      <a {...receiptDownload(row)} className="btn btn-outline btn-sm">
                        <Download />
                        Download receipt
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </Paged>
          ) : (
            <Empty>
              No approved payments yet.
              <a className="underline" href="/#dashboard/payments">
                View top-up requests
              </a>
            </Empty>
          ))}
      </Panel>
      <Panel title="Monthly statements">
        <div className="space-y-4 px-5 pb-5">
          <p className="guide">
            Choose a month and billing currency to review charges, holds and credits or download the
            monthly summary as a CSV file.
          </p>
          <a href="/#dashboard/usage" className="btn btn-outline">
            View monthly statements
          </a>
        </div>
      </Panel>
    </div>
  )
}
