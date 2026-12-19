export type Deposit = {
  id: string
  currency: string
  amount: number
  created_at: number
  state: string
  note?: string
  trial?: number
  email?: string
  reference?: string
  plan?: string | null
}
export type Review = Deposit & {
  user_id: string
  email: string
  reviewer_email?: string
  reviewed_at?: number
}
