import { z } from 'zod'
import { body, type Ctx, fail, label, sql } from '../http/server'
import { audit } from '../audit/server'

export async function trialAccess(c: Ctx) {
  const [items, pauses, release] = await c.env.DB.batch([
    c.env.DB
      .prepare(`SELECT p.slug,trial_id AS directoryId,p.title,target,p.published,enabled,item_paused,site_paused,all_paused,
      o.contract, EXISTS(SELECT 1 FROM calls c JOIN order_versions v ON v.call_id=c.id
      WHERE c.slug=p.slug AND c.state='succeeded' AND v.contract=o.contract) AS delivered
      FROM market_products p JOIN api_operations o ON o.slug=p.slug WHERE trial_id IS NOT NULL ORDER BY placement`),
    c.env.DB.prepare(`SELECT scope,target,reason,created_at FROM trial_pauses ORDER BY created_at DESC`),
    c.env.DB.prepare('SELECT seq,version,created_at,expected FROM active_catalog'),
  ])
  return c.json({ items: items.results, pauses: pauses.results, release: release.results[0] ?? null })
}
export async function availability(
  c: Ctx,
  scope: 'product' | 'site' | 'all',
  target: string,
  paused: boolean,
  reason: string,
) {
  const db = c.env.DB
  const change = paused
    ? sql(
        db,
        `INSERT INTO trial_pauses(scope,target,user_id,reason)
      SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM product_targets
        WHERE trial_id IS NOT NULL AND (CASE ? WHEN 'product' THEN slug WHEN 'site' THEN target ELSE '*' END)=?)
      ON CONFLICT DO NOTHING RETURNING target`,
        scope,
        target,
        c.var.member.id,
        reason,
        scope,
        target,
      )
    : sql(db, 'DELETE FROM trial_pauses WHERE scope=? AND target=? RETURNING target', scope, target)
  const [changed] = await db.batch([
    change,
    audit(c, paused ? 'trial_paused' : 'trial_resumed', target, {
      scope,
      reason,
      from: !paused,
      to: paused,
    }),
  ])
  if (!changed.results.length) fail(409, 'configuration_changed')
  return c.json({ ok: true })
}

export async function setAvailability(c: Ctx) {
  const form = await body(
    c,
    z.strictObject({
      scope: z.enum(['site', 'all']),
      target: label(255),
      paused: z.boolean(),
      reason: label(160),
      rightsConfirmed: z.boolean().optional(),
    }),
  )
  if ((form.scope === 'all') !== (form.target === '*')) fail(400, 'invalid_parameter')
  if (!form.paused && !form.rightsConfirmed) fail(400, 'rights_required')
  return availability(c, form.scope, form.target, form.paused, form.reason)
}
