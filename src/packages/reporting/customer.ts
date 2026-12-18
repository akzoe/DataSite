export const day = 86400
export const pageSize = 25
export type Counts = {
  accepted: number
  succeeded: number
  failed: number
  pending: number
  seconds: number
}
export type Metric = Counts & { id: string; label?: string }
export type Metrics = { totals: Counts; items: Metric[]; more: boolean }

export function successRate(row: Counts) {
  const settled = row.succeeded + row.failed
  return settled ? (row.succeeded * 100) / settled : null
}
export function meanTime(row: Counts) {
  const settled = row.succeeded + row.failed
  return settled ? row.seconds / settled : null
}
export const dateLabel = (time: number) => new Date(time * 1000).toISOString().slice(0, 10)
export function recentDays(count: number) {
  const now = Date.now() / 1000
  return { from: dateLabel(now - (count - 1) * day), to: dateLabel(now) }
}
