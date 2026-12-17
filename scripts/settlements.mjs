import { scale } from '../src/packages/money/index.ts'
import { settlements } from '../src/packages/ledger/credits.mjs'
import { query } from './remote.mjs'
for (const row of settlements(query, process.argv[2], process.argv[3]))
  console.log(JSON.stringify({ ...row, unitsPerCurrency: scale(row.currency) }))
