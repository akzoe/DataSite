export type Wallet = { currency: string; available: number; held: number }
export type Entry = {
  seq: number
  kind: string
  currency: string
  available_delta: number
  held_delta: number
  created_at: number
  event_id: string
}
