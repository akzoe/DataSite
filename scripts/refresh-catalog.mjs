import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { login } from './remote.mjs'

const operator = await login('operator')
const entries = new Map()
try {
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
} finally {
  await operator.logout()
}
writeFileSync('public/directory.json', '[\n' + [...entries.values()].join(',\n') + '\n]\n')
