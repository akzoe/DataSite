import { scale } from '../shared/billing.ts'
import assert from 'node:assert/strict'
import { query } from './remote.mjs'

function midnight(day) {
  const time = Date.parse(day + 'T00:00:00Z')
  assert.ok(
    Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day,
    'Use YYYY-MM-DD UTC',
  )
  return time / 1000
}

// Closed UTC days only. The immutable credit sequence breaks ties across pages.
export function* settlements(read, from, until) {
  const start = midnight(from),
    end = midnight(until)
  assert.ok(
    start < end && end <= read('SELECT unixepoch() AS now')[0].now,
    'Choose a completed interval',
  )
  let cursor = 0
  for (;;) {
    const page = read(
      `SELECT l.seq,p.id,p.user_id,p.reviewed_at,p.currency,p.amount,p.reference,p.reviewer
      FROM ledger l JOIN payments p ON p.id=l.event_id
      WHERE l.kind='credit' AND l.seq>? AND p.currency<>'TST' AND p.state='approved'
        AND p.reviewed_at>=? AND p.reviewed_at<? ORDER BY l.seq LIMIT 100`,
      [cursor, start, end],
    )
    yield* page
    if (page.length < 100) return
    cursor = page.at(-1).seq
  }
}

if (process.argv[1] === import.meta.filename) {
  for (const row of settlements(query, process.argv[2], process.argv[3]))
    console.log(JSON.stringify({ ...row, unitsPerCurrency: scale(row.currency) }))
}
