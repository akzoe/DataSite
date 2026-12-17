import assert from 'node:assert/strict'
import { readRelease, applyRelease } from '../src/packages/catalog/release.mjs'
import { query, withOperator } from './remote.mjs'
const [mode, review, reason] = process.argv.slice(2)
assert.ok(['plan', 'publish', 'rollback', 'pause'].includes(mode))
await withOperator(async (operator) => {
  if (mode === 'pause') {
    const { pauses } = await operator.get('/api/ops/trials')
    if (!pauses.some((p) => p.scope === 'all'))
      await operator.post('/api/ops/trials', {
        scope: 'all',
        target: '*',
        paused: true,
        reason: '运营脚本暂停全站试用',
      })
    console.log('Trials paused. Existing receipts are retained.')
  } else {
    const plan = readRelease(query, mode === 'rollback' ? review : undefined)
    console.log(JSON.stringify({ approval: plan.approval, ...plan.changes }, null, 2))
    if (mode !== 'plan')
      console.log('Active release', await applyRelease(query, operator, plan, review, reason))
  }
})
