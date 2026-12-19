import type { Entry } from '../ledger/models'
export type Call = {
  id: string
  nonce: string
  currency: string
  created_at: number
  state: string
  slug: string
  price: number
  sent_at?: number
  upstream_status?: number
  release?: string
  contract: string
  failure?: string
  charged: number
  title: string
  sponsored: number
  points: number
  finished_at: number | null
  key_label: string
  key_prefix: string
  email?: string
  user_id?: string
  retrievable?: number
  expires_at?: number
}
export type Cursor = { time: number; id: string; rank?: number } | null
export type Page<T> = { items: T[]; next: Cursor }
export type Order = { order: Call; ledger: Entry[] }
