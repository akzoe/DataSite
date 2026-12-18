export const mailbox = { validSeconds: 30 * 60, retentionSeconds: 7 * 86400 } as const
export function canRequestCode(requestedAt?: number, now = Date.now()) {
  return requestedAt === undefined || requestedAt * 1000 <= now - mailbox.validSeconds * 1000
}
