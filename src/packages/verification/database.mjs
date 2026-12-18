import { readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
export function migrations(through = Infinity) {
  return readdirSync('migrations')
    .sort()
    .filter((name) => Number(name.slice(0, 4)) <= through)
}
import { source } from './lib/schema.mjs'
export function migrate(db, files) {
  for (const name of files) db.exec(source(name))
}
export function openMigratedFixture(files = migrations()) {
  const db = new DatabaseSync(':memory:')
  migrate(db, files)
  return db
}
