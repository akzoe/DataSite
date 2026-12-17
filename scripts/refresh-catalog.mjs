import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { withOperator } from './remote.mjs'

const entries = new Map()
await withOperator(async (operator) => {
  for (const group of ['tools', 'scrapers']) {
    const items = await operator.get('/api/ops/directory/' + group)
    assert.ok(items.length)
    for (const { id, name, parameter } of items) {
      if (id === 'web') continue
      assert.ok(!entries.has(id) && name.trim())
      entries.set(id, JSON.stringify({ id, name, parameter }))
    }
    console.log(group, items.length)
  }
})
mkdirSync('tmp', { recursive: true })
writeFileSync('tmp/directory.json', '[\n' + [...entries.values()].join(',\n') + '\n]\n')
