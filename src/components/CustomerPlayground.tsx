import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { amount } from '@/packages/money/index'
import { orderUrl, shopLink } from '@/packages/navigation/index'
import { when } from '@/packages/presentation/index'
import type { Profile } from '@/packages/profile/model'
import type { Market, Operation } from '@/packages/store/client'
import { matches } from '@/packages/store/search'
import { offerStatus } from '@/packages/trials/client'
import { Empty, Field, Panel } from './shared'

function Target({ op }: { op: Operation }) {
  const p = op.product
  return (
    <a
      href={op.href}
      className="group flex min-w-0 grow items-center justify-between gap-3 py-4 text-sm"
    >
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <p className="font-medium group-hover:underline">{op.title}</p>
        <p className="text-muted">{op.description}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {p.slug && <code>/v1/{p.slug}</code>}
          <span>
            {p.unavailable
              ? offerStatus(p, 'card')
              : amount(p.price, p.currency) + ' per successful call'}
          </span>
        </div>
      </div>
      <ArrowRight className="size-4 shrink-0" aria-hidden />
    </a>
  )
}

export default function CustomerPlayground({ profile, market }: { profile: Profile; market: Market }) {
  const [input, setInput] = useState('')
  const query = input.trim()
  const direct = query && market.directMatch(query)
  const results = query && !direct ? matches(market.items, query) : []
  // A recent paid call and a trial on the same target have different terms.
  const recent = new Map<string, { op: Operation; call: Profile['calls'][number] }>()
  for (const call of profile.calls) {
    const op = market.resolveOffer('api:' + call.slug)
    if (op && !recent.has(call.slug)) recent.set(call.slug, { op, call })
    if (recent.size === 4) break
  }
  const suggestions = query
    ? []
    : [
        ...new Set([
          ...market.quick,
          ...market.items.filter((op) => op.category === 'public'),
          ...market.items,
        ]),
      ]
        .filter((op) => !op.product.unavailable && !recent.has(op.product.slug))
        .slice(0, 6)
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Field
          title="Find an API to try"
          type="search"
          required={false}
          maxLength={400}
          placeholder="Website, data type, or /v1/ path"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <p className="guide">
          Open an API to edit parameters, compare GET and POST, and copy sample code. You choose when to
          run the request.
        </p>
      </div>
      {query ? (
        <Panel title="Matching APIs">
          <div className="divide-y border-t px-5">
            {direct ? (
              <Target op={direct} />
            ) : (
              results.slice(0, 8).map((op) => <Target op={op} key={op.href} />)
            )}
            {!direct && !results.length && (
              <Empty>No matching APIs. Try a domain or a shorter phrase.</Empty>
            )}
          </div>
        </Panel>
      ) : (
        <>
          {!!recent.size && (
            <Panel title="Recently used">
              <div className="divide-y border-t px-5">
                {[...recent.values()].map(({ op, call }) => (
                  <div key={op.href}>
                    <Target op={op} />
                    <a
                      className="mb-4 inline-block text-xs text-muted underline hover:text-ink"
                      href={orderUrl(call.id)}
                    >
                      Last order · {when(call.created_at)}
                    </a>
                  </div>
                ))}
              </div>
            </Panel>
          )}
          {!!suggestions.length && (
            <Panel title="Try an example">
              <div className="divide-y border-t px-5">
                {suggestions.map((op) => (
                  <Target op={op} key={op.href} />
                ))}
              </div>
            </Panel>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-4 text-sm">
        <a className="underline" href={shopLink('catalog', query)}>
          {query ? 'View all results' : 'Browse all APIs'}
        </a>
        <a className="underline" href="/#docs">
          Developer docs
        </a>
      </div>
    </div>
  )
}
