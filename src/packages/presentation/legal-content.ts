import type { DocumentId } from './legal'

export const sections: Record<DocumentId, { heading: string; paragraphs: string[] }[]> = {
  terms: [
    {
      heading: 'Using DataSite',
      paragraphs: [
        'By using DataSite, you agree to these terms and the Acceptable use policy. If you use DataSite on behalf of an organization, you must have authority to act for it. If you disagree with these terms, stop using the service.',
        'You can browse the catalog, read the documentation and copy code examples without placing an order. Running an example with a valid key can place an order. An API marked “Preview only” cannot accept calls.',
      ],
    },
    {
      heading: 'Your account and keys',
      paragraphs: [
        'Provide accurate account information. Keep your sign-in key private and store your recovery key separately. Email verification confirms access to a mailbox. It cannot replace a recovery key.',
        'Keep API keys on your server, outside public repositories and browser code. If a key leaks, revoke it in the Dashboard, review recent orders and report unfamiliar activity through Contact us.',
      ],
    },
    {
      heading: 'Prices, holds and charges',
      paragraphs: [
        'Check the offer, price per call and billing unit before sending a request. DataSite places a hold on the quoted amount when it accepts an order. A successful order incurs a charge when DataSite saves the result, even if your connection drops before the response arrives.',
        'If an order fails, DataSite releases the hold. A pending order may still complete. Check its status in the Dashboard before you submit a new request. For a disputed charge, open the order and contact us under “Billing and charges”. Include the amount you expected and the amount shown.',
      ],
    },
    {
      heading: 'Trial allowances',
      paragraphs: [
        'Test credits have no cash value and cannot be withdrawn. Search and scraping trials share an allowance. Each accepted trial order uses one attempt, even when a failed call returns the credits on hold. Calls to the public data examples do not use that allowance.',
      ],
    },
    {
      heading: 'Retries and access to results',
      paragraphs: [
        'Use a unique request ID for each new order. To retry an interrupted call, keep the same API key, API path, input and request ID. A new ID can create a second order and a second charge.',
        'Save any result you need within 24 hours of success. After that, the order record remains, but the result expires. Replaying the original request after expiry does not run it again or create another charge.',
      ],
    },
    {
      heading: 'Your inputs and third-party data',
      paragraphs: [
        'You retain your rights in the material you submit. You authorize DataSite to process the input and share the parameters needed to fulfill your request with the relevant data provider. The Privacy policy explains how we handle personal information.',
        'You are responsible for your right to collect, store and use the results. A successful call gives you no automatic license to republish third-party content. Review the Copyright notice and the terms of the source before sharing results.',
      ],
    },
    {
      heading: 'Availability and restrictions',
      paragraphs: [
        'Changes at a source, maintenance or usage limits can interrupt delivery. DataSite may pause an API or restrict new calls from an account to address abuse, unauthorized use or service disruption. You can ask for a review through “APIs and accounts” on the contact form.',
        'To stop using DataSite, stop scheduled requests in your applications, revoke your API keys and sign out. For an account deletion request, select “Privacy and data requests”.',
      ],
    },
    {
      heading: 'Accuracy and responsibility',
      paragraphs: [
        'DataSite checks response formats. A source may still supply incomplete, outdated or incorrect information. Verify important facts with the original source. For emergency alerts, follow the instructions of the responsible public authority.',
        'Applicable law determines each party’s liability. These terms preserve all rights and remedies that the law does not allow either party to waive.',
      ],
    },
  ],
  'acceptable-use': [
    {
      heading: 'Check the source and your purpose',
      paragraphs: [
        'Before collecting data, check the source’s access rules, applicable licenses and the laws that govern your use. A public page may contain material you need permission to copy. A listing in the catalog does not grant that permission.',
        'Use only inputs you are entitled to submit. Do not direct an API to private systems or restricted pages, bypass a paywall or sign-in requirement, or submit someone else’s credentials or session cookies.',
      ],
    },
    {
      heading: 'Protect people’s privacy',
      paragraphs: [
        'Collect only the personal information you have a lawful basis to process and need for your stated purpose. Limit who can see it, protect stored copies and remove them when you no longer need them, subject to applicable retention requirements.',
        'Do not use results to stalk, harass, impersonate or discriminate against people, expose private details or build lists for unsolicited bulk messages.',
      ],
    },
    {
      heading: 'Respect capacity and account limits',
      paragraphs: [
        'Keep request volume within the limits of DataSite and the target service. Slow down when you receive a rate-limit response. Check the original order before retrying a timeout.',
        'Do not spread work across accounts or keys to evade limits, claim extra trial allowances, disrupt another customer’s service or overload a source.',
      ],
    },
    {
      heading: 'Keep activity genuine',
      paragraphs: [
        'Do not use DataSite for fraud, deceptive advertising, fake traffic, manipulated ratings or fabricated reviews. Do not distribute malicious software, steal account information or interfere with billing and order records.',
      ],
    },
    {
      heading: 'Report misuse or request a review',
      paragraphs: [
        'Use Contact us and select “APIs and accounts”. Give the affected API or page, the approximate time and what you observed. Remove private data and credentials from examples. Keep the message ID for follow-up.',
        'DataSite may restrict new calls or pause the affected API. If you believe a restriction is a mistake, explain your use case and the permissions you have. Include the earlier message ID if available.',
      ],
    },
  ],
  copyright: [
    {
      heading: 'Documentation and code examples',
      paragraphs: [
        'You may copy and adapt DataSite’s API examples to connect your applications to the service. Keep any required license notices with third-party code. Contact us about reproducing other material from the site if you need permission.',
      ],
    },
    {
      heading: 'Source material and attribution',
      paragraphs: [
        'Names and trademarks identify the sources covered by the catalog. Their appearance does not imply sponsorship or endorsement. DataSite claims no ownership of those marks.',
        'Check the source and license before you publish, sell or redistribute results. Respect restrictions on reuse and retain required credits. Permission to retrieve a record may exclude rights to reproduce text, images or an entire database.',
      ],
    },
    {
      heading: 'Report a rights issue',
      paragraphs: [
        'Open Contact us and choose “Copyright and corrections”. Give a reply email, identify the work you own or represent and explain your authority to act. If possible, link to the original work.',
        'Identify the DataSite page or API and the specific material at issue. Explain why you believe the use is unauthorized, state what action you seek and confirm that the information is accurate to the best of your knowledge.',
        'Keep the report within 1,500 characters. Use public links or short, redacted excerpts. Leave out identity documents, API keys, private URLs and full customer records.',
      ],
    },
    {
      heading: 'Correct an error or follow up',
      paragraphs: [
        'For a factual correction, use the same topic. Identify the inaccurate field or passage, suggest the correction and cite a source. DataSite can address its own pages. A change to the original record may require contacting its publisher.',
        'Save the message ID shown after submission. To amend or withdraw a report, or explain why you believe a restriction was mistaken, send a follow-up with that ID if available and the relevant permission or source reference.',
      ],
    },
  ],
  privacy: [
    {
      heading: 'Your account and visits',
      paragraphs: [
        'When you register, we collect your display name and email address. We use these details to identify your account, handle verification requests and help you manage access. We store a verifier for your sign-in key and a hash of any recovery key you set up.',
        'We process session identifiers, expiration times, IP addresses and browser information to keep you signed in, limit repeated requests and investigate errors. The Browser storage policy explains what stays on your device.',
      ],
    },
    {
      heading: 'API requests, results and charges',
      paragraphs: [
        'When you create an API key, we keep its label, prefix, hash, billing unit and status. When you call an API, we process the inputs you supply and the data returned by the source. A search term, page address or result may contain information about you or someone else.',
        'We use the API and key identifiers, request ID, input fingerprint, timestamps, order status and charges to process calls, recognize retries and explain account activity. A fingerprint lets us check whether the same request ID was used with different inputs.',
        'If you request a balance adjustment or submit a payment for review, we use the amount, billing unit, transaction reference where applicable and review history to check the request and reconcile the account.',
      ],
    },
    {
      heading: 'Billing details, teams and alerts',
      paragraphs: [
        'If you save billing information, we encrypt the contact name, billing email, address and optional tax ID. You can remove these details in Billing information. Removing the billing contact leaves transaction records intact.',
        'Team invitations use verified account emails. An invitee can see the team name and the sender’s email. Pending invitations show the recipient email to the owner and expire after seven days. Members see display names and the combined number of calls during shared membership in the last 30 days. Joining does not share API keys, order contents or balances.',
        'Your dashboard can show an alert based on how much of your trial allowance you have used. We save your threshold on your account. You can turn it off under Your plan.',
      ],
    },
    {
      heading: 'Support and optional surveys',
      paragraphs: [
        'When you contact us, we collect your reply email, topic and message. We record a message ID, submission time and handling history. If you contact us from an order, we check that the order belongs to you before linking it to your message.',
        'During a 30-day product survey, we may record when an eligible signed-in account first searches the catalog or first views each of two categories, public data and search or scraping APIs. These events exclude the search text. We also count trial key creation and calls by category to understand demand.',
        'If you open an available survey, we record the account, offer and any answer you submit. You can change or withdraw your answer in the Dashboard while the survey is open. Withdrawing an answer clears your choice but leaves a record that you opened the survey.',
      ],
    },
    {
      heading: 'Who receives information',
      paragraphs: [
        'DataSite uses Cloudflare for networking, application hosting and database services. To fulfill an API call, we may send relevant inputs, such as a search query or target URL, to a data provider. Processing may take place outside your region.',
        'Only submit information you have permission to use. If you follow a link to another website, its operator decides how it handles your visit. If an organization uses DataSite to obtain data about you, ask that organization how it uses its own copies.',
      ],
    },
    {
      heading: 'How long records remain',
      paragraphs: [
        'We encrypt stored API results. You can retrieve a result for 24 hours after the call succeeds. Once that window closes, the result is unavailable even if cleanup is still pending. We remove expired results and sessions in batches.',
        'Contact messages leave the support inbox 90 days after submission and are then eligible for batch deletion. The message retention period runs from submission, even if the conversation closes earlier.',
        'The result window does not apply to accounts, orders, billing entries, audit history or survey records. These records have no single automatic deletion deadline. Survey details are subject to separate cleanup after the survey closes.',
      ],
    },
    {
      heading: 'Your choices',
      paragraphs: [
        'You can end sessions, revoke API keys and review orders in the Dashboard. To ask about personal information, including data in an API result, see Data requests or choose “Privacy and data requests” on the Contact us form.',
      ],
    },
  ],
  cookies: [
    {
      heading: 'Sign-in cookie',
      paragraphs: [
        'When you register or sign in on the production site, DataSite sets __Secure-datasite.session_token. Your browser sends this cookie with eligible requests so we can match them to your session.',
        'The cookie uses Secure, HttpOnly and SameSite=Lax. It travels over HTTPS and page scripts cannot read it directly. Sessions last 24 hours unless ended earlier. Continuing to browse does not extend that period.',
      ],
    },
    {
      heading: 'Pending requests in this tab',
      paragraphs: [
        'Before sending a call from the online console, we save its request ID in sessionStorage under a name that identifies your account and the API. This entry contains neither your API key nor your query parameters.',
        'The ID survives a page refresh. The console tries to remove it when it can confirm the outcome. If the connection breaks, the saved ID lets you retry the same request. Closing the tab or clearing site data may remove it.',
      ],
    },
    {
      heading: 'How to manage storage',
      paragraphs: [
        'Use your browser’s site settings to block cookies or clear stored data. Blocking cookies can prevent sign-in and access to the Dashboard. If the console cannot save a request ID, it stops before submitting the call. You can still use the code examples on your server.',
        'Clearing site data does not cancel an order or reverse a charge. If you lose a pending ID, check your orders before making a new request. On a shared device, sign out before leaving.',
      ],
    },
    {
      heading: 'Analytics and advertising',
      paragraphs: [
        'DataSite pages currently load no third-party analytics or advertising scripts. Our infrastructure provider may process operational logs. The Privacy policy describes the limited activity we record on the server during product surveys.',
      ],
    },
  ],
  'data-requests': [
    {
      heading: 'What you can ask for',
      paragraphs: [
        'You can ask whether we hold information about you, how we use it and who receives it. You can request a copy, a correction, deletion, a restriction on use or a portable copy. You can also object to processing. The rights available to you depend on the law that applies and the circumstances of your request.',
      ],
    },
    {
      heading: 'Information that helps us find the record',
      paragraphs: [
        'For an account request, give a reply email, identify the account and tell us which records and dates are relevant. For an order, sign in and open the contact form from that order to link it to your message.',
        'If your information appeared in a result, give the API name, the source page if known, the approximate date and the field in question. Remove private query strings from URLs. Avoid sending a full dataset, identity documents, payment details or keys.',
      ],
    },
    {
      heading: 'What happens next',
      paragraphs: [
        'Save the message ID shown after submission and include it in follow-ups. We may need more information to confirm your identity or authority to act for another person before disclosing or changing records.',
        'We may need to retain specific records to resolve a charge, protect another person’s information or meet legal obligations. Removing data from DataSite cannot change the original website or recall copies someone else downloaded. Contact the publisher directly to correct the source.',
        'If you have concerns about how your information is handled, you can contact the data protection authority responsible for your jurisdiction.',
      ],
    },
  ],
  security: [
    {
      heading: 'Account access and recovery',
      paragraphs: [
        'Store your sign-in key and recovery key separately. If you see an unfamiliar session, end it from the Dashboard. If you lose your sign-in key, use your saved recovery key and account email to replace it.',
        'Completing recovery ends existing sessions and consumes the recovery key. Set up a new recovery key afterward. Review API keys separately because account recovery does not revoke them.',
      ],
    },
    {
      heading: 'Protecting API calls',
      paragraphs: [
        'Keep API keys on your server and out of client-side code, URLs and support messages. Rotate or revoke an exposed API key in the Dashboard. After rotation, update applications that used the old key.',
        'GET parameters appear in the URL and may end up in logs. Use POST to keep inputs out of the URL. Both methods still send the inputs to DataSite, and fulfilling a request may require sharing them with a data provider.',
      ],
    },
    {
      heading: 'Stored data and operator access',
      paragraphs: [
        'DataSite encrypts stored API results and contact message contents using AES-GCM. Each encrypted value is tied to its purpose and record ID. Order status, timestamps and billing records remain available separately for account history and reconciliation.',
        'Operator permissions depend on role. DataSite checks access to administrative actions on the server and records actions such as handling a support message or reviewing a payment.',
      ],
    },
    {
      heading: 'Reporting a security concern',
      paragraphs: [
        'Use Contact us, choose “APIs and accounts” and include the affected page or API, the approximate time and what you observed. For unexpected charges, include the order ID. Keep your message ID for follow-up.',
        'Remove secrets and other people’s information from examples. If you encounter another person’s records, stop and report the issue without downloading or sharing those records.',
      ],
    },
  ],
  about: [
    {
      heading: 'What you can build',
      paragraphs: [
        'Track product listings, compare search results or follow public earthquake and weather feeds. Search by domain to see the different ways to collect data from one site. Each API page explains its inputs and shows how to call it from your application.',
        'Try a request in the browser or copy a cURL, Python or JavaScript example. Check the order in your Dashboard to see what was delivered and what it cost.',
      ],
    },
    {
      heading: 'Who runs the marketplace',
      paragraphs: [
        'DataSite operates this website, manages accounts and handles API orders, billing questions and reports about content. We work with external data providers and public sources. A website appearing in the catalog does not imply that its publisher endorses DataSite.',
        'The publisher controls the original material. DataSite handles how an API is described, how a call is processed and how the result is delivered. Tell us if an API description or a result appears incorrect.',
      ],
    },
  ],
  processing: [
    {
      heading: 'Hosting and storage',
      paragraphs: [
        'Cloudflare delivers the website, runs the API on Workers and hosts our D1 database. These services handle network requests, account and session records, orders, support messages and saved results. Processing may occur outside your country.',
      ],
    },
    {
      heading: 'Data sources',
      paragraphs: [
        'The provider depends on the API you choose. A search request can send search terms and a location to a search provider. A scraping request can send a page URL or a product identifier to a collection service. Public data APIs retrieve information from the sources described on their product pages.',
        'Remove credentials, private links and unnecessary personal details from your inputs. Use a sample without personal information when testing an integration.',
      ],
    },
    {
      heading: 'Business and procurement requests',
      paragraphs: [
        'If you need a data processing agreement, a named provider list or details about where processing takes place, contact us before sending the data. Identify the APIs, countries and categories of data involved. Do not include actual customer records.',
        'This overview describes the service. It does not create a separate processing agreement or guarantee storage in a particular region.',
      ],
    },
  ],
  export: [
    {
      heading: 'Save the results you need',
      paragraphs: [
        'Under Dashboard → API calls, open a successful order and retrieve the saved JSON within 24 hours of success. Save a copy in storage you control, subject to the source’s license and any privacy obligations. Expired results cannot be recovered by replaying the request.',
        'For billing records, open Usage and billing, choose the month in UTC and the billing currency, then select “Download monthly summary (CSV)”. This file summarizes usage. It does not contain the underlying API results.',
      ],
    },
    {
      heading: 'Disconnect your application',
      paragraphs: [
        'Stop scheduled calls and check pending orders. Move any integrations to your new service, revoke DataSite API keys, then sign out of sessions on your devices. Clearing your browser alone leaves server records in place.',
      ],
    },
    {
      heading: 'Request closure',
      paragraphs: [
        'Choose “Privacy and data requests” on the contact form and identify the account you want closed. Ask for any records you still need before requesting deletion. We may need to verify your authority and keep records needed for billing, dispute resolution or legal obligations.',
      ],
    },
  ],
  report: [
    {
      heading: 'Choose the right channel',
      paragraphs: [
        'For misuse or exposed keys, choose “APIs and accounts”. For personal data or a copyright claim, use the dedicated request links above. If you are disputing a charge, open the order in your Dashboard and use its contact link.',
      ],
    },
    {
      heading: 'Send a useful report',
      paragraphs: [
        'Include the affected API or public URL, when you noticed the problem, what you observed and the action you are requesting. Remove private query parameters. Never send passwords, keys, identity documents or copies of other people’s records.',
      ],
    },
    {
      heading: 'Follow up or challenge a decision',
      paragraphs: [
        'Reports go to the DataSite support inbox and require a reply email. Keep the message ID. To add context or ask us to review a restriction, submit a follow-up with that ID and explain what changed or why you disagree.',
      ],
    },
  ],
  contact: [],
}
