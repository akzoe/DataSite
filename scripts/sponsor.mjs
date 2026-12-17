import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describeItem, sponsorship } from '../shared/sponsorship.ts'
import { login, query } from './remote.mjs'

import { scraperFields } from '../shared/parameters.ts'
import outputs from '../src/lib/output-fields.json' with { type: 'json' }
const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const directory = JSON.parse(readFileSync('public/directory.json'))
export const offers = directory.map(({ id, name, parameter }) => {
  assert.ok(
    id !== 'web' &&
      /^(?:[a-z]+|scrape:gd_\w+:(?:collect_by_url|discover_by_\w+):[a-z0-9.-]+)$/i.test(id),
  )
  const slug = id.startsWith('scrape:')
    ? 'try-' +
      id
        .split(':')[3]
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '-')
        .slice(0, 26) +
      '-' +
      createHash('sha256').update(id).digest('hex').slice(0, 12)
    : 'try-' + id
  const fields = id.startsWith('scrape:')
    ? [scraperFields(id), outputs.groups[outputs.routes[id][0]]]
    : [parameter]
  const contract = 'v1-' + hash(fields).slice(0, 12)
  return { slug, id, parameter, ...describeItem(id, name, parameter), contract }
})
assert.equal(new Set(offers.map((o) => o.slug)).size, directory.length)
assert.equal(new Set(offers.map((o) => o.id)).size, directory.length)

const sort = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)
export const manifestId = (items) =>
  hash(
    items
      .toSorted(sort)
      .map((o) => [o.slug, o.id, o.title, o.parameter, o.description, o.contract, sponsorship.points]),
  )
export const approved = manifestId(offers)
const manifestSql = `SELECT e.slug,e.operation AS id,e.title,e.description,e.parameter,e.contract,s.name AS source
  FROM catalog_entries e JOIN sources s ON s.id=e.slug WHERE e.version=? ORDER BY e.slug`
export function diff(before, items) {
  const old = new Map(before.map((o) => [o.slug, o]))
  const added = [],
    changed = []
  for (const o of items) {
    const prev = old.get(o.slug)
    if (!prev) added.push(o.slug)
    else if (manifestId([prev]) !== manifestId([o]))
      changed.push({
        slug: o.slug,
        from: prev.title,
        to: o.title,
        contract: [prev.contract, o.contract],
      })
    old.delete(o.slug)
  }
  return { added, changed, removed: [...old.keys()] }
}

// A draft is resumable. Compare every entry against the reviewed manifest before switching.
export async function stage(run, items = offers) {
  const version = manifestId(items)
  assert.ok(items.length && new Set(items.map((i) => i.slug)).size === items.length)
  assert.equal(new Set(items.map((i) => i.id)).size, items.length)
  const sealed = (await run('SELECT 1 FROM catalog_switches WHERE version=? LIMIT 1', [version])).length
  for (let i = 0; !sealed && i < items.length; i += 100) {
    const batch = JSON.stringify(items.slice(i, i + 100))
    await run(
      `INSERT INTO sources(id,name,url,hostname,parameter,field,attribution,currency,method,sponsored_id)
      SELECT value->>'slug',value->>'source','','',value->>'parameter','result',value->>'source','TST','POST',value->>'id'
      FROM json_each(?) WHERE true ON CONFLICT(id) DO NOTHING`,
      [batch],
    )
    await run(
      `INSERT INTO products(slug,source_id,title,description,price,currency)
      SELECT s.id,s.id,j.value->>'title',j.value->>'description',?,'TST'
      FROM json_each(?) j JOIN sources s ON s.id=j.value->>'slug' AND s.sponsored_id=j.value->>'id'
      WHERE true ON CONFLICT(slug) DO NOTHING`,
      [sponsorship.points, batch],
    )

    await run(
      `INSERT INTO catalog_entries(version,slug,operation,parameter,title,description,contract)
      SELECT ?,j.value->>'slug',j.value->>'id',j.value->>'parameter',j.value->>'title',j.value->>'description',j.value->>'contract'
      FROM json_each(?) j JOIN sources s ON s.id=j.value->>'slug' AND s.sponsored_id=j.value->>'id'
        AND s.parameter=j.value->>'parameter'
      JOIN products p ON p.slug=s.id AND p.source_id=s.id AND p.price=? AND p.currency='TST'
      WHERE true ON CONFLICT(version,slug) DO NOTHING`,
      [version, batch, sponsorship.points],
    )
  }
  const rows = await run(manifestSql, [version])
  assert.deepEqual(rows, items.toSorted(sort))
  return version
}

export async function activate(
  run,
  { items = offers, actor, previous, reason, rollback, requestId = randomUUID() },
) {
  const version = rollback ?? manifestId(items)
  assert.ok(reason?.trim() && reason.length <= 160)
  const recorded = async () =>
    (await run('SELECT seq,version FROM catalog_switches WHERE request_id=?', [requestId]))[0]
  const applied = await recorded()
  if (applied) {
    assert.equal(applied.version, version)
    return applied
  }
  const [current] = await run('SELECT seq,version FROM active_catalog', [])
  if (current?.version === version) return current
  const log = (action) =>
    run('INSERT INTO audit(user_id,action,subject,details) VALUES(?,?,?,?)', [
      actor,
      action,
      requestId,
      JSON.stringify({ version, reason }),
    ])
  await log('sponsorship_publish_requested')
  try {
    assert.equal(current?.seq ?? 0, previous, 'Active release changed. Review the new diff.')
    if (rollback) {
      const [prior] = await run('SELECT expected FROM catalog_switches WHERE version=? LIMIT 1', [
        rollback,
      ])
      assert.equal(prior?.expected, items.length)
      assert.deepEqual(await run(manifestSql, [rollback]), items.toSorted(sort))
    } else await stage(run, items)
    const [saved] = await run(
      `INSERT INTO catalog_switches(version,previous,expected,actor,reason,request_id)
      VALUES(?,?,?,?,?,?) RETURNING seq,version`,
      [version, previous, items.length, actor, reason, requestId],
    )
    return saved
  } catch (err) {
    // The connection may have failed after committing. Never mark a committed switch as failed.
    const saved = await recorded()
    if (saved) return saved
    await log('sponsorship_publish_failed')
    throw err
  }
}

if (process.argv[1] === import.meta.filename) {
  const [mode, review, reason] = process.argv.slice(2)
  assert.ok(['plan', 'publish', 'rollback', 'pause'].includes(mode))
  const operator = await login('operator')
  try {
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
      const [current] = query('SELECT seq,version FROM active_catalog')
      const previous = current?.seq ?? 0
      const old = current ? query(manifestSql, [current.version]) : []
      const rollback = mode === 'rollback' ? review : undefined
      const items = rollback ? query(manifestSql, [rollback]) : offers
      const version = rollback ?? approved
      const changes = diff(old, items)
      const approval = previous + '-' + version
      console.log(JSON.stringify({ approval, ...changes }, null, 2))
      if (mode !== 'plan') {
        if (!rollback) {
          assert.equal(review, approval, 'Run plan and pass the reviewed approval value')
          const source = (
            await Promise.all(['tools', 'scrapers'].map((g) => operator.get('/api/ops/directory/' + g)))
          )
            .flat()
            .filter((i) => i.id !== 'web')
          const byId = (a, b) => a.id.localeCompare(b.id)
          assert.deepEqual(source.sort(byId), directory.toSorted(byId))
        }
        const result = await activate(query, {
          actor: operator.profile.member.id,
          items,
          previous,
          reason,
          rollback,
        })
        console.log('Active release', result)
      }
    }
  } finally {
    await operator.logout()
  }
}

export function verifyTrials(rows, pauses) {
  rows = rows.filter((r) => r.published === 1)
  const byId = new Map(offers.map((o) => [o.slug, o.id]))
  assert.equal(rows.length, byId.size)
  assert.equal(new Set(rows.map((r) => r.slug)).size, byId.size)
  const paused = new Set(pauses.map((p) => p.scope + ':' + p.target))
  for (const r of rows) {
    assert.ok(byId.has(r.slug))
    assert.equal(r.directoryId, byId.get(r.slug))
    assert.equal(r.published, 1)
    assert.equal(r.price, sponsorship.points)
    assert.equal(r.currency, 'TST')
    const off = paused.has('all:*') || paused.has('site:' + r.target) || paused.has('product:' + r.slug)
    assert.equal(r.enabled, Number(!off), r.slug)
  }
  return rows.filter((r) => r.enabled)
}
