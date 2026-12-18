import { useRecords } from '@/components/useRecords'
import type { LegalSettings } from '@/packages/operations/legal'
import { sections } from '@/packages/presentation/legal-content'
import { submitTicket } from '@/packages/support/client'
import { useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { topicLabels, topics } from '../packages/support/topics'
import { Field, Form } from '@/components/shared'
import { str } from '@/packages/presentation/index'

import { groups, documentFor, hub, type legalPage } from '@/packages/presentation/legal'

const requests = {
  privacy: { topic: topics[2], label: 'Send a privacy request' },
  copyright: { topic: topics[3], label: 'Report a copyright issue' },
  abuse: { topic: topics[0], label: 'Report abuse' },
  security: { topic: topics[0], label: 'Report a security concern' },
}
function requestFor(id: string) {
  switch (id) {
    case 'privacy':
    case 'data-requests':
    case 'processing':
    case 'export':
      return 'privacy'
    case 'copyright':
      return 'copyright'
    case 'report':
    case 'acceptable-use':
      return 'abuse'
    case 'security':
      return 'security'
  }
}

function Contact() {
  const params = new URLSearchParams(location.hash.split('?')[1] ?? location.search)
  const reason = params.get('reason')
  const preset =
    reason && Object.hasOwn(requests, reason) ? requests[reason as keyof typeof requests] : null
  const given = params.get('order')
  const order = given && /^[0-9a-f-]{36}$/.test(given) ? given : undefined
  const plan = params.get('plan')
  const monthly = plan === 'monthly' || plan === '月付'
  const volume = Number(params.get('volume'))
  const intro = order
    ? 'Order ID: ' + order + '\n'
    : (monthly || plan === 'enterprise' || plan === '企业') &&
        Number.isSafeInteger(volume) &&
        volume >= 0 &&
        volume <= 1000000
      ? `I am interested in the ${monthly ? 'monthly' : 'enterprise'} plan. I expect ${volume.toLocaleString('en-US')} successful API calls per month.\n`
      : ''
  const [receipt, setReceipt] = useState('')
  if (receipt)
    return (
      <div role="status" className="space-y-3 rounded-lg bg-subtle p-5 text-ink">
        <p className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="size-5" />
          Message sent to DataSite
        </p>
        <p className="text-sm">Include this message ID when you follow up.</p>
        <code className="block break-all text-sm">{receipt}</code>
        <button className="btn btn-outline" onClick={() => setReceipt('')}>
          Send another message
        </button>
      </div>
    )
  return (
    <Form
      caption="Send message"
      submit={async (form) => {
        const { id } = await submitTicket({
          orderId: order,
          email: str(form, 'email'),
          topic: str(form, 'topic'),
          message: str(form, 'message'),
        })
        setReceipt(id)
      }}
    >
      <Field title="Topic">
        <select name="topic" defaultValue={intro ? topics[1] : (preset?.topic ?? topics[0])}>
          {topics.map((t) => (
            <option key={t} value={t}>
              {topicLabels[t]}
            </option>
          ))}
        </select>
      </Field>
      <Field title="Reply email" type="email" autoComplete="email" name="email" maxLength={200} />
      <Field title="Message" hint="Do not include sign-in keys, API keys, card details, or ID numbers.">
        <textarea
          name="message"
          defaultValue={intro}
          rows={5}
          required
          maxLength={1500}
          placeholder="Describe the issue and include the API name or page URL. For billing questions, include the order ID."
        />
      </Field>
      <p className="guide">
        DataSite uses this information to review and respond to your message. See our{' '}
        <a href="/legal/privacy" className="underline">
          Privacy policy
        </a>
        .
      </p>
    </Form>
  )
}

export default function Trust({ page }: { page: NonNullable<ReturnType<typeof legalPage>> }) {
  const index = page.id === hub.id
  const reason = requestFor(page.id)
  const navigation = (
    <nav
      aria-label="Legal documents"
      className={index ? 'grid gap-x-12 gap-y-10 md:grid-cols-2' : 'grid gap-5'}
    >
      {groups.map((group) => (
        <section key={group.name}>
          <h2 className={index ? 'mb-2 text-xl font-medium' : 'mb-1 text-xs font-medium text-muted'}>
            {group.name}
          </h2>
          {group.ids.map((id) => {
            const doc = documentFor(id)
            return (
              <a
                key={id}
                href={doc.href}
                aria-current={page.id === id ? 'page' : undefined}
                className={
                  index
                    ? 'group block border-t py-4'
                    : 'block rounded-md px-2 py-1.5 text-sm text-muted hover:bg-subtle aria-[current=page]:bg-subtle aria-[current=page]:font-medium aria-[current=page]:text-ink'
                }
              >
                <span
                  className={
                    index
                      ? 'flex items-center justify-between gap-2 font-medium group-hover:underline'
                      : ''
                  }
                >
                  {doc.title}
                  {index && <ArrowRight aria-hidden className="size-4 shrink-0" />}
                </span>
                {index && <span className="mt-1 block text-sm leading-6 text-muted">{doc.summary}</span>}
              </a>
            )
          })}
        </section>
      ))}
    </nav>
  )
  const heading = (
    <header className="space-y-3">
      <h1 className="vbg-custom-title">{page.title}</h1>
      {!index && page.id !== 'contact' && (
        <p className="text-sm text-muted">
          DataSite · Updated <time dateTime="2026-12-18">December 18, 2026</time>
        </p>
      )}
      <p className="max-w-2xl leading-7">{page.summary}</p>
    </header>
  )
  if (index)
    return (
      <div className="mx-auto max-w-5xl space-y-10">
        {heading}
        {navigation}
      </div>
    )
  return (
    <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[14rem_minmax(0,1fr)] lg:gap-14">
      <aside className="hidden self-start md:sticky md:top-6 md:block md:max-h-[calc(100dvh-3rem)] md:overflow-y-auto">
        {navigation}
      </aside>
      <article className="min-w-0 space-y-7 wrap-anywhere">
        {heading}
        {['about', 'privacy', 'contact', 'terms', 'security', 'processing'].includes(page.id) && (
          <PublishedDetails id={page.id} />
        )}
        {page.id === 'contact' ? (
          <>
            <Contact />
            <p className="guide">
              Keep your message ID for follow-up. Messages stay in the support inbox for up to 90 days.
              For help with a request, read{' '}
              <a className="underline" href="/legal/data-requests">
                Data requests
              </a>{' '}
              or the{' '}
              <a className="underline" href="/legal/copyright">
                Copyright notice
              </a>
              .
            </p>
          </>
        ) : (
          <div className="flex flex-wrap gap-4 border-b pb-5 text-sm font-medium">
            <a
              className="inline-flex items-center gap-2 hover:underline"
              href={'/legal/contact' + (reason ? '?reason=' + reason : '')}
            >
              {reason ? requests[reason].label : 'Contact DataSite'}
              <ArrowRight className="size-4" />
            </a>
            {page.id === 'about' && (
              <a className="hover:underline" href="/#catalog">
                Browse all APIs
              </a>
            )}
            {page.id === 'report' && (
              <>
                <a className="underline" href="/legal/data-requests">
                  Data requests
                </a>
                <a className="underline" href="/legal/copyright">
                  Copyright notice
                </a>
              </>
            )}
          </div>
        )}
        {sections[page.id].map(({ heading, paragraphs }) => (
          <section className="space-y-3" key={heading}>
            <h2 className="text-xl font-medium">{heading}</h2>
            {paragraphs.map((text) => (
              <p key={text} className="leading-7">
                {text}
              </p>
            ))}
          </section>
        ))}
        <a href="/legal/" className="block border-t pt-5 text-sm font-medium hover:underline">
          All legal documents
        </a>
      </article>
    </div>
  )
}

function PublishedDetails({ id }: { id: string }) {
  const { data, status, reload } =
    useRecords<Pick<LegalSettings, 'published' | 'publishedAt'>>('/api/legal')
  if (!data)
    return (
      <div>
        {status}
        <button className="btn btn-link" onClick={reload}>
          Reload legal details
        </button>
      </div>
    )
  const info = data.published
  if (!info) return null
  const link = (href: string, text: string) => (
    <a className="underline" href={href} rel="noopener noreferrer" target="_blank">
      {text}
    </a>
  )
  const detail =
    id === 'terms'
      ? info.jurisdiction && (
          <>
            <h2>Governing law and jurisdiction</h2>
            <p>{info.jurisdiction}</p>
          </>
        )
      : id === 'security'
        ? info.certifications &&
          info.evidenceUrl && (
            <>
              <h2>Compliance certifications</h2>
              <p>{info.certifications}</p>
              {link(info.evidenceUrl, 'Verify certification')}
            </>
          )
        : id === 'processing'
          ? info.dpaVersion &&
            info.dpaUrl && (
              <>
                <h2>Data processing agreement</h2>
                {link(info.dpaUrl, 'View DPA · ' + info.dpaVersion)}
              </>
            )
          : info.company && (
              <>
                <h2>Registered company</h2>
                <p>{info.company}</p>
                <p>Registered address · {info.address}</p>
              </>
            )
  return detail ? (
    <section className="space-y-2 rounded-lg border p-5 leading-7 [&_h2]:font-medium">{detail}</section>
  ) : null
}
