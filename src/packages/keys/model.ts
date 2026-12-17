export type Credential = {
  id: string
  label: string
  prefix: string
  currency: string
  created_at: number
  revoked_at: number | null
  calls: number
  last_used: number | null
}
