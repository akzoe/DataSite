export const limits = {
  company: 160,
  address: 300,
  jurisdiction: 300,
  certifications: 240,
  evidenceUrl: 400,
  dpaVersion: 80,
  dpaUrl: 400,
}
export type LegalInfo = Partial<Record<keyof typeof limits, string>>
export type LegalSettings = {
  revision: number
  draft: LegalInfo
  published: LegalInfo | null
  publishedAt: number | null
}
export function publicationIssue(draft: LegalInfo) {
  if (!Object.values(draft).some(Boolean)) return 'legal_empty'
  if (!!draft.company !== !!draft.address) return 'legal_company'
  if (!!draft.certifications !== !!draft.evidenceUrl) return 'legal_certificate'
  if (!!draft.dpaVersion !== !!draft.dpaUrl) return 'legal_dpa'
}
