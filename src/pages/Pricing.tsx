import { quotaInfo } from '@/packages/trials/client'
import { useState } from 'react'
import { ArrowRight, Check, Calculator } from 'lucide-react'
import { directoryOffer, amount, membershipPlans, pointsLabel } from '../packages/money/index'
import { sponsorship } from '../packages/trials/index'
import { type Actions } from '@/packages/store/client'

const usd = (n: number) =>
  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const overageUsd = (requests: number) =>
  (requests * directoryOffer.price) / directoryOffer.unitsPerCurrency
const planUsd = (price: number) => price / directoryOffer.unitsPerCurrency

export function Pricing({
  quota,
  profile,
  start,
  paymentsOpen,
  embedded = false,
}: Actions & { paymentsOpen: boolean; embedded?: boolean }) {
  const [requests, setRequests] = useState(10000)
  const trial = quotaInfo({ profile, quota })
  const plans = [
    {
      name: 'Free trial',
      price: '$0',
      unit: 'No credit card required',
      badge: trial.exhausted ? 'Limit reached' : 'Available',
      details: [
        trial.summary,
        `${amount(sponsorship.points, 'TST')} per successful call`,
        'Each order uses one trial call. Failed orders only restore test credits.',
      ],
      action: trial.exhausted ? 'Browse public data' : profile ? 'Browse trial APIs' : 'Sign up',
      href: trial.exhausted ? '#catalog/public' : profile ? '#catalog' : null,
      primary: true,
    },
    ...membershipPlans.map((plan) => ({
      name: plan.name,
      price: '$' + usd(planUsd(plan.price)),
      unit: 'per month · ' + pointsLabel(plan.points),
      badge: paymentsOpen ? 'Available' : 'Not open yet',
      details: [
        '1 point pays for 1 successful call',
        'Points expire 30 days after purchase and then reset',
        'Renewing early resets unused points and adds 30 days',
        'Calls beyond your points: $0.005 each from your USD balance',
      ],
      action: paymentsOpen ? 'Buy membership' : 'Coming soon',
      href: paymentsOpen ? '#dashboard/billing' : null,
      primary: false,
    })),
  ]
  const covering = membershipPlans.find((p) => requests > 0 && requests <= p.points)
  const top = membershipPlans[membershipPlans.length - 1]
  const estimate = covering
    ? `${covering.name} covers ${requests.toLocaleString('en-US')} calls — $${usd(planUsd(covering.price))} / month`
    : requests === 0
      ? 'The free trial covers you. No membership needed.'
      : `${top.name} $${usd(planUsd(top.price))} + ${(requests - top.points).toLocaleString('en-US')} overage calls $${usd(overageUsd(requests - top.points))} = $${usd(planUsd(top.price) + overageUsd(requests - top.points))} / month`
  return (
    <section className="space-y-8">
      <div>
        {!embedded && <h1 className="vbg-custom-title">Pricing and plans</h1>}
        <p className="mt-3 text-base text-muted">
          {!paymentsOpen && 'Only the free trial is available right now. '}Membership is monthly
          points: buy points each month, spend 1 point per call, and pay $0.005 for each call beyond
          your points.
        </p>
      </div>
      <div className="vbg-custom-plans grid sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => (
          <article key={plan.name} className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium">{plan.name}</h2>
              <span className="text-xs text-muted">{plan.badge}</span>
            </div>
            <p className="mt-8 text-[2rem] leading-10 font-medium tracking-tight">{plan.price}</p>
            <p className="mt-1 text-sm text-muted">{plan.unit}</p>
            <ul className="my-6 grow space-y-3 text-sm leading-5">
              {plan.details.map((detail) => (
                <li key={detail} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-muted" />
                  {detail}
                </li>
              ))}
            </ul>
            {plan.href ? (
              <a className={plan.primary ? 'btn btn-primary' : 'btn btn-outline'} href={plan.href}>
                {plan.action}
                <ArrowRight />
              </a>
            ) : plan.primary ? (
              <button className="btn btn-primary" onClick={start}>
                {plan.action}
                <ArrowRight />
              </button>
            ) : (
              <button className="btn btn-outline" disabled>
                {plan.action}
              </button>
            )}
          </article>
        ))}
      </div>
      <section className="py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-medium">Monthly cost estimate</h2>
          <output
            htmlFor="volume"
            className="text-[2rem] leading-10 font-medium tracking-tight tabular-nums"
          >
            ${usd(covering ? planUsd(covering.price) : requests === 0 ? 0 : planUsd(top.price) + overageUsd(requests - top.points))}{' '}
            <span className="text-sm font-normal">/ month</span>
          </output>
        </div>
        <label className="mt-5 block text-sm" htmlFor="volume">
          Successful calls per month · {requests.toLocaleString('en-US')}
        </label>
        <input
          id="volume"
          className="mt-2 h-6 w-full cursor-pointer accent-current"
          type="range"
          min="0"
          max="1000000"
          step="1000"
          value={requests}
          onChange={(e) => setRequests(Number(e.target.value))}
        />
        <div className="flex justify-between text-xs text-muted">
          <span>0</span>
          <span>1,000,000 calls</span>
        </div>
        <p className="mt-4 flex items-start gap-2 text-sm text-muted">
          <Calculator className="mt-0.5 size-4 shrink-0" />
          {estimate}
        </p>
      </section>
      <p className="guide">
        Search and scraping share a sitewide pool of {quota.total.toLocaleString('en-US')} trial calls.{' '}
        {trial.shared.toLocaleString('en-US')} remain. The limit does not reset each month. Earthquake,
        population, and weather alert APIs use test credits without counting toward the trial limit.
        Need more than 50,000 calls a month or a team contract?{' '}
        <a className="underline" href={'/legal/contact?plan=enterprise&volume=' + requests}>
          Ask about enterprise plans
        </a>
        .
      </p>
    </section>
  )
}
