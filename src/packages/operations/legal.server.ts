import { z } from 'zod'
import { body, fail, label, sql, type Ctx } from '../http/server'
import { audit } from '../audit/server'
import { limits, publicationIssue, type LegalInfo } from './legal'

const link = (max: number) =>
  label(max).refine((value) => {
    if (!/^https:\/\/[^/]/i.test(value) || /[\s\\]/.test(value) || !URL.canParse(value)) return false
    const url = new URL(value)
    return !url.username && !url.password
  })
const fields = z
  .strictObject({
    company: label(limits.company),
    address: label(limits.address),
    jurisdiction: label(limits.jurisdiction),
    certifications: label(limits.certifications),
    evidenceUrl: link(limits.evidenceUrl),
    dpaVersion: label(limits.dpaVersion),
    dpaUrl: link(limits.dpaUrl),
  })
  .partial()
const revision = z.number().int().nonnegative()
const changes = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), revision, draft: fields }),
  z.strictObject({ action: z.literal('publish'), revision, confirmed: z.literal(true) }),
  z.strictObject({ action: z.literal('withdraw'), revision, confirmed: z.literal(true) }),
])

export async function publicLegal(c: Ctx) {
  const row = await c.env.DB.prepare(
    'SELECT published, published_at AS publishedAt FROM site_legal WHERE id=1',
  ).first<{ published: string | null; publishedAt: number | null }>()
  if (!row) fail(503, 'service_unavailable')
  return c.json({
    published: row.published ? JSON.parse(row.published) : null,
    publishedAt: row.publishedAt,
  })
}

async function read(c: Ctx) {
  const row = await c.env.DB.prepare(
    'SELECT revision,draft,published,published_at AS publishedAt FROM site_legal WHERE id=1',
  ).first<{ revision: number; draft: string; published: string | null; publishedAt: number | null }>()
  if (!row) fail(503, 'service_unavailable')
  return {
    ...row,
    draft: JSON.parse(row.draft) as LegalInfo,
    published: row.published ? JSON.parse(row.published) : null,
  }
}
export async function legalSettings(c: Ctx) {
  return c.json(await read(c))
}
export async function updateLegal(c: Ctx) {
  const form = await body(c, changes)
  const db = c.env.DB
  if (form.action === 'publish') {
    const saved = await read(c)
    if (saved.revision !== form.revision) fail(409, 'legal_changed')
    const issue = publicationIssue(fields.parse(saved.draft))
    if (issue) fail(400, issue)
  }
  const statement =
    form.action === 'save'
      ? sql(
          db,
          'UPDATE site_legal SET draft=?, revision=revision+1 WHERE id=1 AND revision=?',
          JSON.stringify(form.draft),
          form.revision,
        )
      : form.action === 'publish'
        ? sql(
            db,
            'UPDATE site_legal SET published=draft, published_at=unixepoch(), revision=revision+1 WHERE id=1 AND revision=? AND published IS NOT draft',
            form.revision,
          )
        : sql(
            db,
            'UPDATE site_legal SET published=NULL, published_at=NULL, revision=revision+1 WHERE id=1 AND revision=? AND published IS NOT NULL',
            form.revision,
          )
  const [result] = await db.batch([
    statement,
    audit(c, `legal_${form.action}`, 'site_legal', {
      from: String(form.revision),
      to: String(form.revision + 1),
    }),
  ])
  if (!result.meta.changes) fail(409, 'legal_changed')
  return c.json({ ok: true })
}
