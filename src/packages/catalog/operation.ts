export function parseOperation(id: string) {
  const [kind, code, mode, domain] = id.split(':')
  return { kind, code, mode, domain, scraper: kind === 'scrape' && id.startsWith('scrape:') }
}
