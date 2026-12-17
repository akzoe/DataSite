import type { Product } from '../store/models'
import type { Source } from '../store/models'
import type { Deposit } from '../deposits/model'
import type { Review } from '../deposits/model'
import type { Call } from '../orders/models'
import type { Cursor } from '../orders/models'
import type { Page } from '../orders/models'
export type Operations = {
  overdue: number
  pending: number
  reviews: { pending: Page<Review>; reviewed: Page<Review> }
  sponsored: { published: number; used: number }
  settings: { currency: string | null; instructions: string | null; active: number }
  canActivate: boolean
  hosts: string[]
  sources: Source[]
  products: Product[]
  payments: (Deposit & { user_id: string; email: string })[]
  holds: Pick<Call, 'id' | 'slug' | 'currency' | 'price' | 'created_at'>[]
  audit: {
    seq: number
    action: string
    subject: string
    created_at: number
    operator: string
    reason?: string
    change?: string
  }[]
}
export type Reconciliation = {
  ok: boolean
  more: boolean
  totals: {
    currency: string
    available: number
    held: number
    funded: number
    charged: number
    pending: number
    difference: number
    requests: number
    successes: number
    released: number
  }[]
  next: Cursor
  holds: Page<Operations['holds'][number]>
  issues: { id: string; reason: string; event_id: string | null; user_id: string; currency: string }[]
}
