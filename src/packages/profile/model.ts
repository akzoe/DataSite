import type { Role } from '../access/index'
import type { Credential } from '../keys/model'
import type { Deposit } from '../deposits/model'
import type { Call } from '../orders/models'
import type { Cursor } from '../orders/models'
import type { Wallet } from '../ledger/models'
import type { Entry } from '../ledger/models'
type Account = {
  canRequestTransfer: boolean
  alertThreshold: number
  sponsoredUsed: number
  trialClaimed: boolean
  restricted: boolean
  trialFeedback: boolean
  directoryFeedback: boolean
  observing: boolean
  member: {
    id: string
    name: string
    email: string
    operator: boolean
    role: Role | null
    emailVerified: boolean
  }
  wallets: Wallet[]
  membership: { plan: string; points: number; expiresAt: number } | null
  settings: { instructions: string; currency: string } | null
}
export type Profile = Account & {
  keys: Credential[]
  payments: Deposit[]
  calls: Call[]
  ledger: Entry[]
  next: Record<'keys' | 'calls' | 'payments' | 'ledger', Cursor>
}
export type SessionProfile =
  Profile | (Account & { keys: Pick<Credential, 'currency' | 'revoked_at'>[] })
