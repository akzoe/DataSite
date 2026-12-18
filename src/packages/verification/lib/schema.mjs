import { readFileSync } from 'node:fs'
export const source = (name) => readFileSync('migrations/' + name, 'utf8')
