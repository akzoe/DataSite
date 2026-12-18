const documents = {
  terms: {
    title: 'Terms of service',
    summary:
      'These terms govern your use of the DataSite marketplace, Dashboard and APIs. They explain what happens when you place an order and what rights you have in the results.',
  },
  'acceptable-use': {
    title: 'Acceptable use policy',
    summary:
      'These rules apply to the requests you send to DataSite, the targets you choose and how you use the results. They also apply when your software makes calls automatically.',
  },
  copyright: {
    title: 'Copyright notice',
    summary:
      'DataSite reserves its rights in the original text and documentation it creates. Third-party materials remain subject to the rights and licenses of their respective owners.',
  },
  privacy: {
    title: 'Privacy policy',
    summary:
      'DataSite is responsible for the personal information we process to run our marketplace, Dashboard and APIs. You can browse the catalog and read the documentation without an account.',
  },
  cookies: {
    title: 'Browser storage policy',
    summary:
      'DataSite uses a cookie to recognize your signed-in session and tab storage to keep track of interrupted API calls. You can browse the public catalog without signing in.',
  },
  'data-requests': {
    title: 'Data requests',
    summary:
      'Use Contact us and select “Privacy and data requests” to ask DataSite about your personal information. You can send a message without a DataSite account.',
  },
  security: {
    title: 'Security',
    summary:
      'DataSite separates account access from API access. If a key is exposed, take action on that key first, then check your sessions and orders for unfamiliar activity.',
  },
  about: {
    title: 'About us',
    summary:
      'DataSite is a marketplace for developers who need data from the web. Start with a website or a question, then choose the API that returns the fields your application needs.',
  },
  processing: {
    title: 'Data processing and providers',
    summary:
      'See where a request goes, who receives information and what to check before connecting a business application.',
  },
  export: {
    title: 'Data export and account closure',
    summary:
      'Save results, download monthly summaries and prepare to move your application away from DataSite.',
  },
  report: {
    title: 'Report abuse',
    summary:
      'Report misuse of an API, a suspicious charge, a privacy concern or content that may infringe someone’s rights.',
  },
  contact: {
    title: 'Contact us',
    summary:
      'Send a message to DataSite without signing in. For help with a specific order, sign in and open the contact form from that order so we can verify it belongs to you.',
  },
}
export type DocumentId = keyof typeof documents
export const groups = [
  { name: 'Using DataSite', ids: ['terms', 'acceptable-use', 'copyright'] },
  { name: 'Privacy and data', ids: ['privacy', 'cookies', 'processing'] },
  { name: 'Account controls', ids: ['security', 'data-requests', 'export'] },
  { name: 'Company and support', ids: ['about', 'report', 'contact'] },
] as const satisfies readonly { name: string; ids: readonly DocumentId[] }[]
export const hub = {
  id: 'legal' as const,
  href: '/legal/',
  title: 'Legal center',
  summary: 'Find the rules for using DataSite, learn how we handle data or send a request to our team.',
}
export function documentFor(id: DocumentId) {
  return { id, href: '/legal/' + id, ...documents[id] }
}
export const footerPages = [
  { ...hub, zhTitle: '法务中心' },
  { ...documentFor('about'), zhTitle: '关于我们' },
  { ...documentFor('privacy'), zhTitle: '隐私政策' },
  { ...documentFor('terms'), zhTitle: '服务条款' },
  { ...documentFor('cookies'), zhTitle: '浏览器存储政策' },
  { ...documentFor('copyright'), zhTitle: '版权声明' },
  { ...documentFor('contact'), zhTitle: '联系我们' },
]
export function legalPage(path: string) {
  if (path === 'legal') return hub
  if (!path.startsWith('legal/')) return footerPages.find((p) => p.id === path)
  const id = path.slice(6)
  return Object.hasOwn(documents, id) ? documentFor(id as DocumentId) : undefined
}
