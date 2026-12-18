import { submitTicket } from '@/packages/support/client'
import { useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { topicLabels, topics } from '../packages/support/topics'
import { Field, Form } from '@/components/shared'
import { str } from '@/packages/presentation/index'

export const pages = [
  {
    id: 'about',
    title: 'About us',
    zhTitle: '关于我们',
    intro:
      'DataSite is a data marketplace for developers. Find APIs by website, try them in your browser, and add the code to your app.',
    sections: [
      [
        'Find data by website',
        'Enter a website name, domain, or API path. Choose the data you need and how to collect it. Each API page lists the required parameters, data source, and price per call. APIs marked “Preview only” cannot accept requests yet.',
      ],
      [
        'Try an API and connect your app',
        'Enter the parameters, choose GET or POST, and copy a cURL, Python, or JavaScript example. You can use one API key for multiple APIs that use the same billing unit.',
      ],
      [
        'Check each call',
        'Open the Dashboard to check the order status, amount on hold, and actual charge. If you lose your connection, check the order first. Retry with the same key, API, parameters, and request ID. You can retrieve results for 24 hours after a successful call.',
      ],
      [
        'Where the data comes from',
        'DataSite queries the relevant data source and checks the response format before delivering results. We offer search and web scraping, along with public data on earthquakes, population, and weather alerts. Check each source for its methods and update schedule.',
      ],
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy policy',
    zhTitle: '隐私政策',
    intro:
      'DataSite is responsible for processing personal information on this website and through its APIs. You can browse the public catalog and read the documentation without an account.',
    sections: [
      [
        'Accounts and sign-in',
        'To sign up, provide a display name and email address. DataSite checks your identity using a verifier for your sign-in key and records your session ID and expiration time. We may process your IP address and browser information to manage sessions, limit request rates, and troubleshoot issues. After you sign up, you can request email verification. An administrator sends a code to your registered email address. Account recovery uses a separate recovery key. We store only its hash.',
      ],
      [
        'API calls and billing',
        'DataSite stores each API key’s name, prefix, hash, and status. We also record request IDs, request fingerprints, APIs, timestamps, order status, and charges. We use these records to authorize requests, prevent duplicate charges, and reconcile accounts. Requests to add funds also involve the amount, currency, review history, and transaction reference. Do not include personal information in request IDs.',
      ],
      [
        'Processing and sharing',
        'DataSite uses Cloudflare for networking, computing, and database services. When you call an API, we may send relevant query parameters to the third-party data provider. Processing may take place outside your region. GET parameters appear in the URL. Submit only data that you have permission to use and that the query requires.',
      ],
      [
        'Messages and voluntary feedback',
        'To review and answer messages, DataSite stores your reply email, topic, message, message ID, and submission time. We also link messages sent from an order page to the order ID. During a 30-day demand survey, we record when each signed-in account first searches the catalog and first views public data or search and scraping APIs. These survey records exclude search terms. We compile counts of test key creation and API calls by product category. We clear account-level browsing records after the survey ends. For the trial survey, we record your account, whether you opened the survey, and the choices you submit. You can change or withdraw your choices in the Dashboard while the survey is open.',
      ],
      [
        'How long we keep your data',
        'We encrypt results from successful calls. You can retrieve them for 24 hours after a successful call. We delete expired results and sessions in batches. We queue contact messages for deletion 90 days after submission. Account, API call, billing, review, and survey records remain after results expire. We currently have no single automatic deletion period for these records.',
      ],
      [
        'Your choices',
        'You can sign out, revoke API keys, or use the contact form to request access, corrections, deletion, or restrictions on processing. Identify the account and specify what your request covers. DataSite may need to verify your identity and keep some records to meet applicable requirements or reconcile accounts. You may also file a complaint with the data protection authority in your jurisdiction.',
      ],
    ],
  },
  {
    id: 'terms',
    title: 'Terms of service',
    zhTitle: '服务条款',
    intro:
      'These terms apply to your use of the DataSite website, Dashboard, and APIs. DataSite provides these services. Read the terms before you sign up or send a request.',
    sections: [
      [
        'Scope of service',
        'The catalog shows the availability of each API. Viewing API details and copying sample code do not incur API charges. Prices for APIs marked “Preview only” are estimates. Changes to data sources, maintenance, and request limits may affect calls.',
      ],
      [
        'Accounts and keys',
        'Keep your sign-in key and API keys secure. Do not publish them or embed them in client-side code. Generate a single-use recovery key in the Dashboard in advance and store it separately. Email verification codes only verify ownership of an email address. If an API key is exposed, revoke it immediately in the Dashboard and review your call history.',
      ],
      [
        'Acceptable use',
        'You must have permission to submit your inputs and use the results. Follow applicable laws and the terms of each data source. Do not bypass access controls, disrupt the service, steal credentials, or use APIs to violate privacy or intellectual property rights.',
      ],
      [
        'Pricing and billing',
        'Check the unit price, currency, and available balance before each call. DataSite places a hold when it accepts a request. We charge you after we successfully save the result and release the hold if the call fails. Test credits have no cash value and cannot be withdrawn. Search and scraping share a trial allowance. Each accepted trial order uses one trial call, even if it fails. Include the order ID in any questions about your statement.',
      ],
      [
        'Retries and results',
        'Use a new request ID for each new query. When you retry, use the same API, key, parameters, and request ID. You can retrieve the original result for 24 hours after a successful call. After the result expires, a retry with the original ID returns no data and incurs no additional charge.',
      ],
      [
        'Data and liability',
        'Format checks cannot guarantee that third-party content is accurate, complete, or current. Verify important information independently. For safety alerts, rely on the responsible authorities. Each party is liable as provided by applicable law. These terms do not limit rights that the law protects from exclusion.',
      ],
    ],
  },
  {
    id: 'cookies',
    title: 'Browser storage policy',
    zhTitle: '浏览器存储政策',
    intro:
      'DataSite uses a cookie to keep you signed in. We temporarily store pending request IDs in the current tab so you can retry interrupted requests. You can browse the public catalog without signing in.',
    sections: [
      [
        'Sign-in cookie',
        'When you sign up or sign in, the production site sets the __Secure-datasite.session_token cookie over HTTPS to identify your session. It uses the Secure, HttpOnly, and SameSite=Lax attributes. Sessions last 24 hours. Continued use does not automatically extend them. Signing out ends the current session.',
      ],
      [
        'Request IDs in your browser tab',
        'When you try an API online, DataSite temporarily stores pending request IDs in sessionStorage by account and API. This lets you retry after refreshing the page. We do not store API keys or query parameters there. Closing the tab or clearing site data may remove these IDs. Check your orders before you retry.',
      ],
      [
        'Managing and clearing storage',
        'You can delete or block site cookies in your browser’s privacy settings. Blocking cookies affects sign-in and the Dashboard. If you disable session storage, see the developer documentation to call APIs from your server. Clearing browser data leaves orders on the server intact.',
      ],
      [
        'Analytics and advertising',
        'DataSite currently uses no advertising trackers or third-party analytics scripts on its pages. Infrastructure providers may still process operational logs and access data.',
      ],
    ],
  },
  {
    id: 'copyright',
    title: 'Copyright notice',
    zhTitle: '版权声明',
    intro:
      'DataSite reserves its rights in the original page content and API documentation it creates for this site.',
    sections: [
      [
        'Third-party content',
        'Rights to data, trademarks, software, and quoted material belong to their respective owners. Product and website names in the catalog describe the available data. Their use does not imply that these organizations endorse or recommend DataSite.',
      ],
      [
        'Attribution and reuse',
        'Before using data, review the source credits, original materials, and license terms on the API page. Keep the attribution and notices that the applicable license requires. API access does not grant ownership of third-party content or unrestricted rights to redistribute it.',
      ],
      [
        'Copyright claims and corrections',
        'Select “Copyright and corrections” on the contact form. Include the page URL or product ID, the content in question, the basis for your claim or an explanation of the error, and the action you want us to take. If you represent someone else, explain your authority to act for them. Do not submit identity documents or unredacted sensitive materials.',
      ],
    ],
  },
  {
    id: 'contact',
    title: 'Contact us',
    zhTitle: '联系我们',
    intro:
      'For API questions, billing inquiries, privacy requests, or copyright claims, enter an email address where we can reach you. You can send a general message without signing in. To link an order, sign in to the account that placed it.',
    sections: [],
  },
]

function Contact() {
  const params = new URLSearchParams(location.hash.split('?')[1])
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
        <select name="topic" defaultValue={intro ? topics[1] : topics[0]}>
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
        <a href="#privacy" className="underline">
          Privacy policy
        </a>
        .
      </p>
    </Form>
  )
}

export function Trust({ page }: { page: (typeof pages)[number] }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[13rem_1fr] lg:gap-14">
      <nav aria-label="Trust center" className="hidden self-start md:sticky md:top-6 md:grid md:gap-1">
        <p className="mb-3 px-3 text-xs font-medium text-muted">DataSite · Trust center</p>
        {pages.map((p) => (
          <a
            key={p.id}
            href={'#' + p.id}
            aria-current={page === p ? 'page' : undefined}
            className="rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-subtle aria-[current=page]:bg-subtle aria-[current=page]:font-medium aria-[current=page]:text-ink"
          >
            {p.title}
          </a>
        ))}
      </nav>
      <article className="min-w-0 space-y-8 wrap-anywhere">
        <header className="space-y-3 border-b pb-6">
          <h1 className="vbg-custom-title">{page.title}</h1>
          {page.sections.length > 0 && (
            <p className="text-xs text-muted">DataSite · Updated December 18, 2026</p>
          )}
          <p className="pt-2 leading-7 text-ink">{page.intro}</p>
        </header>
        {page.sections.map(([title, content]) => (
          <section key={title}>
            <h2 className="mb-2 text-xl font-medium">{title}</h2>
            <p className="text-base leading-7 text-ink">{content}</p>
          </section>
        ))}
        {page.id === 'contact' ? (
          <Contact />
        ) : (
          <div className="flex flex-wrap gap-5 border-t pt-5 text-sm font-medium text-ink">
            <a href="#contact" className="inline-flex items-center gap-1 hover:underline">
              Contact DataSite <ArrowRight className="size-4" />
            </a>
            <a href={page.id === 'cookies' ? '#privacy' : '#catalog'} className="hover:underline">
              {page.id === 'cookies' ? 'Privacy policy' : 'Browse all products'}
            </a>
          </div>
        )}
      </article>
    </div>
  )
}
