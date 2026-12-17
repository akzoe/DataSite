import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
export function migrations(through = Infinity) {
  return readdirSync('migrations')
    .sort()
    .filter((name) => Number(name.slice(0, 4)) <= through)
}
const source = (name) => readFileSync('migrations/' + name, 'utf8')
export function migrate(db, files) {
  for (const name of files) db.exec(source(name))
}
export function openMigratedFixture(files = migrations()) {
  const db = new DatabaseSync(':memory:')
  migrate(db, files)
  return db
}
export async function migrateD1(db) {
  for (const name of migrations()) {
    const statements = source(name)
      .trim()
      .split(/;\s*\n(?=ALTER TABLE |CREATE |INSERT INTO )/)
    await db.batch(statements.map((s) => db.prepare(s)))
  }
}
