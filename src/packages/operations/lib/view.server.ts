import { reviewPage, reviewQueue } from '../../orders/server'
import { type Ctx } from '../../http/server'
import { liveEnabled } from '../../money/server'
import { permitted } from '../../access/index'

export async function loadOperatorView(c: Ctx) {
  const db = c.env.DB
  const { role } = c.var.member
  const admin = role === 'admin',
    finance = permitted(role, 'ops'),
    catalog = permitted(role, 'ops/products')
  const none = db.prepare('SELECT 1 WHERE 0')
  const [settings, sources, products, pending, reviewed, queue, history, holds, sponsored] =
    await db.batch<Record<string, unknown>>([
      admin
        ? db.prepare('SELECT * FROM settings')
        : catalog
          ? db.prepare('SELECT currency FROM settings')
          : none,
      catalog
        ? db.prepare(`SELECT id,name,CASE WHEN brightdata IS NULL OR brightdata='web' THEN url ELSE '' END AS url,
      method,brightdata AS directoryId,parameter,field,header,attribution,currency,created_at
      FROM sources WHERE sponsored_id IS NULL ORDER BY created_at DESC,rowid DESC`)
        : none,
      catalog
        ? db.prepare(`SELECT p.*,s.name AS source,s.attribution,s.parameter,s.field FROM products p JOIN sources s ON s.id=p.source_id WHERE s.sponsored_id IS NULL
      ORDER BY p.created_at DESC,p.rowid DESC`)
        : none,
      finance ? reviewQueue(db, true) : none,
      finance ? reviewQueue(db, false) : none,
      finance
        ? db.prepare(
            `SELECT count(*) n,coalesce(sum(created_at<=unixepoch()-86400),0) overdue FROM payments WHERE state='pending' AND nonce<>'TRIAL'`,
          )
        : none,
      admin
        ? db.prepare(`SELECT a.seq,a.action,a.subject,a.created_at,u.email AS operator,
        CASE WHEN a.action IN ('trial_paused','trial_resumed','role_changed') THEN json_extract(a.details,'$.reason') END AS reason,
        CASE WHEN a.action IN ('trial_paused','trial_resumed','role_changed') THEN a.details END AS change
      FROM audit a JOIN user u ON a.user_id=u.id ORDER BY seq DESC LIMIT 50`)
        : none,
      finance
        ? db.prepare(
            `SELECT id,slug,currency,price,created_at,user_id FROM calls WHERE state='reserved' ORDER BY created_at LIMIT 50`,
          )
        : none,
      catalog
        ? db.prepare(`SELECT count(*) AS published,(SELECT count(*) FROM calls WHERE sponsored=1) AS used
      FROM available_products WHERE trial_id IS NOT NULL`)
        : none,
    ])
  return c.json({
    sponsored: sponsored.results[0] ?? { published: 0, used: 0 },
    settings: { currency: null, instructions: null, active: 0, ...settings.results[0] },
    canActivate: liveEnabled(c.env),
    hosts: catalog ? c.env.UPSTREAM_HOSTS.split(',') : [],
    sources: sources.results,
    products: products.results,
    payments: [...pending.results, ...reviewed.results].slice(0, 100),
    pending: queue.results[0]?.n ?? 0,
    overdue: queue.results[0]?.overdue ?? 0,
    reviews: {
      pending: reviewPage(pending.results, true),
      reviewed: reviewPage(reviewed.results, false),
    },
    audit: history.results,
    holds: holds.results,
  })
}
