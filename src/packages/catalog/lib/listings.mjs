import { parseOperation } from '../../operation/index.ts'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
export function listings(directory) {
  assert.ok(Array.isArray(directory) && directory.length)
  const items = directory.map(({ id, name, parameter }) => {
    assert.ok(
      typeof id === 'string' &&
        typeof name === 'string' &&
        name.trim() &&
        (parameter === null || typeof parameter === 'string') &&
        id !== 'web' &&
        /^(?:[a-z]+|scrape:gd_\w+:(?:collect_by_url|discover_by_\w+):[a-z0-9.-]+)$/i.test(id),
    )
    const slug = parseOperation(id).scraper
      ? 'try-' +
        parseOperation(id)
          .domain.toLowerCase()
          .replace(/[^a-z0-9]/g, '-')
          .slice(0, 26) +
        '-' +
        createHash('sha256').update(id).digest('hex').slice(0, 12)
      : 'try-' + id

    return { id, name, parameter, slug }
  })
  for (const key of ['id', 'slug']) assert.equal(new Set(items.map((i) => i[key])).size, items.length)
  return items
}
