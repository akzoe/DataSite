import { reviewPage, reviewQueue } from '../../orders/server'
import { type Ctx, fail } from '../../http/server'
import { liveEnabled } from '../../money/server'
import { permitted } from '../../access/index'

const tabs = new Map([
  ['ops=settings', 'ops/settings'],
  ['ops=reviews', 'ops'],
  ['ops=products', 'ops/products'],
])

async function readRows(db: D1Database, queries: (D1PreparedStatement | null)[]) {
  const active = queries.filter((q) => q !== null)
  const rows = active.length ? await db.batch<Record<string, unknown>>(active) : []
  let index = 0
  return queries.map((q) => (q ? rows[index++].results : []))
}

export async function loadOperatorView(c: Ctx) {
  const db = c.env.DB
  const { role } = c.var.member
  const tab = tabs.get(c.req.header('Prefer') ?? '')
  if (tab && !permitted(role, tab)) fail(403, 'operator_required')
  const admin = role === 'admin'
  const finance = (!tab || tab === 'ops') && permitted(role, 'ops')
  const catalog = (!tab || tab === 'ops/products') && permitted(role, 'ops/products')
  const [funding, sources, products, pending, reviewed, queue, audit, holds, trials] = await readRows(
    db,
    [
      admin && (!tab || tab === 'ops/settings')
        ? db.prepare('SELECT * FROM settings')
        : catalog
          ? db.prepare('SELECT currency FROM settings')
          : null,
      catalog
        ? db.prepare(`SELECT id,name,CASE WHEN brightdata IS NULL OR brightdata='web' THEN url ELSE '' END AS url,
      method,brightdata AS directoryId,parameter,field,header,attribution,currency,created_at
      FROM sources WHERE sponsored_id IS NULL ORDER BY created_at DESC,rowid DESC`)
        : null,
      catalog
        ? db.prepare(`SELECT p.*,s.name AS source,s.attribution,s.parameter,s.field FROM products p JOIN sources s ON s.id=p.source_id WHERE s.sponsored_id IS NULL
      ORDER BY p.created_at DESC,p.rowid DESC`)
        : null,
      finance ? reviewQueue(db, true) : null,
      finance ? reviewQueue(db, false) : null,
      finance
        ? db.prepare(
            `SELECT count(*) n,coalesce(sum(created_at<=unixepoch()-86400),0) overdue FROM payments WHERE state='pending' AND nonce<>'TRIAL'`,
          )
        : null,
      !tab && admin
        ? db.prepare(`SELECT a.seq,a.action,a.subject,a.created_at,u.email AS operator,
        CASE WHEN a.action IN ('trial_paused','trial_resumed','role_changed') THEN json_extract(a.details,'$.reason') END AS reason,
        CASE WHEN a.action IN ('trial_paused','trial_resumed','role_changed') THEN a.details END AS change
      FROM audit a JOIN user u ON a.user_id=u.id ORDER BY seq DESC LIMIT 50`)
        : null,
      !tab && finance
        ? db.prepare(
            `SELECT id,slug,currency,price,created_at,user_id FROM calls WHERE state='reserved' ORDER BY created_at LIMIT 50`,
          )
        : null,
      catalog
        ? db.prepare(`SELECT count(*) AS published,(SELECT count(*) FROM calls WHERE sponsored=1) AS used
      FROM available_products WHERE trial_id IS NOT NULL`)
        : null,
    ],
  )
  const settings = { currency: null, instructions: null, active: 0, ...funding[0] }
  const canActivate = liveEnabled(c.env)
  if (tab === 'ops/settings') return c.json({ settings, canActivate })
  const sponsored = trials[0] ?? { published: 0, used: 0 }
  const hosts = catalog ? c.env.UPSTREAM_HOSTS.split(',') : []
  if (tab === 'ops/products')
    return c.json({ settings: { currency: settings.currency }, hosts, sources, products, sponsored })
  const summary = {
    pending: queue[0]?.n ?? 0,
    overdue: queue[0]?.overdue ?? 0,
    reviews: {
      pending: reviewPage(pending, true),
      reviewed: reviewPage(reviewed, false),
    },
  }
  if (tab === 'ops') return c.json({ canActivate, ...summary })
  return c.json({
    sponsored,
    settings,
    canActivate,
    hosts,
    sources,
    products,
    payments: [...pending, ...reviewed].slice(0, 100),
    ...summary,
    audit,
    holds,
  })
}
