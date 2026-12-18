import { z } from 'zod'
type Row = Record<string, unknown>
export const cursor = z.strictObject({ time: z.int(), id: z.string().max(96), rank: z.int().optional() })
export function historyPage(rows: Row[], kind: 'ledger' | 'payments' | 'calls' | 'groups' | 'keys') {
  const result = rows.slice(0, 50)
  const last = result.at(-1)
  const next =
    rows.length > 50 && last
      ? {
          time: last.seq ?? last.created_at ?? 0,
          id: last.id ?? '',
          ...(kind === 'keys' ? { rank: Number(last.revoked_at === null) } : {}),
          ...(kind === 'payments' ? { rank: Number(last.state === 'pending') } : {}),
        }
      : null
  return { items: result, next }
}
