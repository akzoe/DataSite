import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describeItem, sponsorship } from '../shared/sponsorship.ts'
import { login, query } from './remote.mjs'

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
  return { slug, id, parameter, ...describeItem(id, name, parameter) }
})
assert.equal(new Set(offers.map((o) => o.slug)).size, directory.length)
assert.equal(new Set(offers.map((o) => o.id)).size, directory.length)

// Drafts are invisible until all routes have been checked. A retry never overwrites a product.
export async function stage(run) {
  for (let i = 0; i < offers.length; i += 150) {
    const batch = JSON.stringify(offers.slice(i, i + 150))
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
  }
  const rows = await run(
    `SELECT p.slug,s.sponsored_id AS id,s.parameter,p.title,p.description,s.name AS source
    FROM sources s JOIN products p ON p.source_id=s.id WHERE s.sponsored_id IS NOT NULL AND p.slug=s.id
    AND p.price=? AND p.currency='TST' ORDER BY p.slug`,
    [sponsorship.points],
  )
  assert.deepEqual(
    rows,
    offers.toSorted((a, b) => (a.slug < b.slug ? -1 : 1)),
  )
}

export const publishSql = `UPDATE products SET published=? WHERE slug=source_id AND source_id IN
  (SELECT id FROM sources WHERE sponsored_id IS NOT NULL) AND currency='TST' AND price=?`

if (process.argv[1] === import.meta.filename) {
  const mode = process.argv[2]
  assert.ok(['publish', 'pause'].includes(mode))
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
      const items = (
        await Promise.all(['tools', 'scrapers'].map((g) => operator.get('/api/ops/directory/' + g)))
      )
        .flat()
        .filter((i) => i.id !== 'web')
      const byId = (a, b) => a.id.localeCompare(b.id)
      assert.deepEqual(items.sort(byId), directory.toSorted(byId))
      await stage(query)
      query(`INSERT INTO audit(user_id,action,subject,details) VALUES (?,?,?,?)`, [
        operator.profile.member.id,
        'sponsorship_' + mode + '_requested',
        'directory',
        JSON.stringify(sponsorship),
      ])
      query(publishSql, [1, sponsorship.points])
      const [{ n, enabled }] = query(
        `SELECT count(*) n,coalesce(sum(enabled),0) enabled FROM market_products WHERE trial_id IS NOT NULL AND published=1`,
      )
      assert.equal(n, offers.length)
      query(`INSERT INTO audit(user_id,action,subject,details) VALUES (?,?,?,?)`, [
        operator.profile.member.id,
        'sponsorship_' + mode,
        'directory',
        JSON.stringify({ published: n, enabled }),
      ])
      console.log('Published', n, 'available', enabled, 'paused', n - enabled)
    }
  } finally {
    await operator.logout()
  }
}

export function verifyTrials(rows, pauses) {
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
