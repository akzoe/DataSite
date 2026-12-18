import { quotaInfo } from '@/packages/trials/client'
import { useState } from 'react'
import { ArrowRight, Check, Calculator } from 'lucide-react'
import { directoryOffer, amount } from '../packages/money/index'
import { sponsorship } from '../packages/trials/index'
import { type Actions } from '@/packages/store/client'

const usd = (requests: number) =>
  ((requests * directoryOffer.price) / directoryOffer.unitsPerCurrency).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  })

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
      details: [
        trial.summary,
        `${amount(sponsorship.points, 'TST')} per successful call`,
        'Each order uses one trial call. Failed orders only restore test credits.',
      ],
      action: trial.exhausted ? 'Browse public data' : profile ? 'Browse trial APIs' : 'Sign up',
      href: trial.exhausted ? '#catalog/public' : profile ? '#catalog' : null,
    },
    {
      name: 'Pay as you go',
      price: '$' + usd(1000),
      unit: 'per 1,000 successful calls',
      details: [
        '$' + usd(1) + ' per call',
        'Pay for actual usage, even below 1,000 calls',
        'Retrieve the same result at no extra charge',
      ],
      action: 'Estimate costs',
      href: null,
    },
    {
      name: 'Monthly plan',
      price: 'Custom',
      unit: 'Based on expected monthly usage',
      details: [
        'List the APIs you need and your expected call volume',
        'Include peak hours and request rates',
      ],
      action: 'Ask about monthly plans',
      href: '/legal/contact?plan=monthly&volume=' + requests,
    },
    {
      name: 'Enterprise',
      price: 'Custom',
      unit: 'Based on your data needs',
      details: [
        'Describe the APIs and data you need',
        'Estimate your monthly call volume',
        'Include an email address for replies',
      ],
      action: 'Contact us',
      href: '/legal/contact?plan=enterprise&volume=' + requests,
    },
  ]
  return (
    <section className="space-y-8">
      <div>
        {!embedded && <h1 className="vbg-custom-title">Pricing and plans</h1>}
        <p className="mt-3 text-base text-muted">
          {!paymentsOpen && 'Only the free trial is available right now. '}Use these prices to estimate
          search and scraping costs.
        </p>
      </div>
      <div className="vbg-custom-plans grid sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan, i) => (
          <article key={plan.name} className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium">{plan.name}</h2>
              <span className="text-xs text-muted">
                {i === 0
                  ? trial.exhausted
                    ? 'Limit reached'
                    : 'Available'
                  : i === 1
                    ? 'Estimate'
                    : 'Request a quote'}
              </span>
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
            {i === 1 ? (
              <button
                className="btn btn-outline"
                onClick={() => document.getElementById('volume')?.focus()}
              >
                {plan.action}
                <Calculator />
              </button>
            ) : plan.href ? (
              <a className={i === 0 ? 'btn btn-primary' : 'btn btn-outline'} href={plan.href}>
                {plan.action}
                <ArrowRight />
              </a>
            ) : (
              <button className="btn btn-primary" onClick={start}>
                {plan.action}
                <ArrowRight />
              </button>
            )}
          </article>
        ))}
      </div>
      <section className="py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-medium">Pay-as-you-go estimate</h2>
          <output
            htmlFor="volume"
            className="text-[2rem] leading-10 font-medium tracking-tight tabular-nums"
          >
            ${usd(requests)} <span className="text-sm font-normal">/ month</span>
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
      </section>
      <p className="guide">
        Search and scraping share a sitewide pool of {quota.total.toLocaleString('en-US')} trial calls.{' '}
        {trial.shared.toLocaleString('en-US')} remain. The limit does not reset each month. Earthquake,
        population, and weather alert APIs use test credits without counting toward the trial limit.
      </p>
    </section>
  )
}
