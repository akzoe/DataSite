import { readFileSync } from 'node:fs'
import { writeCatalog } from '../src/packages/catalog/compile.mjs'
const records = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const directory = JSON.parse(readFileSync(process.argv[3] ?? 'public/directory.json', 'utf8'))
console.log(writeCatalog(directory, records))
