export type TeamAction =
  | { action: 'create'; name: string }
  | { action: 'invite'; id: string; email: string }
  | { action: 'accept' | 'decline' | 'revoke' | 'remove' | 'leave' | 'close'; id: string }

export type TeamView = {
  members: { id: string; name: string; owner: number; me: number; teamName: string | null }[]
  calls: number
  incoming: { id: string; teamName: string; sender: string; expiresAt: number }[]
  outgoing: { id: string; email: string; expiresAt: number }[]
}
