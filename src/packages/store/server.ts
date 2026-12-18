import { sponsorship } from '../trials/index'
import { directoryOffer } from '../money/index'
import { type Ctx, sql } from '../http/server'
import { liveEnabled } from '../money/server'

const snapshot = `SELECT (SELECT currency FROM settings WHERE active=1) AS currency,
  (SELECT count(*) FROM calls WHERE sponsored=1) AS used,
  (SELECT version FROM active_catalog) AS release,
  (SELECT coalesce(max(seq),0) FROM audit WHERE action IN ('published_rights_confirmed','unpublished',
    'funding_enabled','funding_disabled','trial_paused','trial_resumed','sponsorship_publish','sponsorship_pause')) AS revision`

function statusInfo(c: Ctx, row: Record<string, unknown>) {
  return {
    sponsorship: { ...sponsorship, used: row.used },
    currency: liveEnabled(c.env) ? row.currency : null,
    sessionPresent: !!c.req.header('cookie'),
    revision: row.revision,
  }
}

export async function status(c: Ctx) {
  return c.json(statusInfo(c, (await c.env.DB.prepare(snapshot).first())!))
}

export async function catalog(c: Ctx) {
  const compact = c.req.path === '/api/storefront'
  const db = c.env.DB
  const [items, settings, routes] = await db.batch<Record<string, unknown>>([
    sql(
      db,
      `SELECT p.slug,o.contract,p.title,p.description,p.price,p.currency,s.name AS source,s.attribution,s.parameter,s.field,
      coalesce(s.sponsored_id,s.brightdata) AS directoryId,(SELECT url FROM trial_products WHERE slug=p.slug) AS official
      FROM available_products p JOIN api_operations o ON o.slug=p.slug JOIN sources s ON s.id=p.source_id WHERE (?=0 OR p.trial_id IS NULL)
        AND (p.currency='TST' OR EXISTS (SELECT 1 FROM settings WHERE currency=p.currency AND active=1))
      ORDER BY p.currency,p.trial_id IS NOT NULL,p.created_at,p.placement`,
      Number(compact),
    ),
    db.prepare(snapshot),
    ...(compact
      ? [
          db.prepare(`SELECT p.slug,o.contract,p.trial_id AS directoryId,p.price,p.enabled,
 CASE WHEN p.all_paused THEN 'all' WHEN p.site_paused THEN 'site' WHEN p.item_paused THEN 'product' END AS pause
 FROM market_products p JOIN api_operations o ON o.slug=p.slug
      WHERE trial_id IS NOT NULL AND published=1 ORDER BY placement`),
        ]
      : []),
  ])
  return c.json({
    directoryOffer,
    release: settings.results[0].release,
    ...statusInfo(c, settings.results[0]),
    directoryUrl: '/directory.json',
    products: items.results.filter((p) => liveEnabled(c.env) || p.currency === 'TST'),
    trials: routes?.results,
  })
}
