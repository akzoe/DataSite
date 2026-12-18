export type Status = {
  revision: number
  currency: string | null
  sessionPresent: boolean
  sponsorship: { total: number; perAccount: number; used: number }
}
export type Product = {
  slug: string
  title: string
  description: string
  price: number
  currency: string
  source: string
  attribution: string
  parameter: string | null
  field: string
  directoryId?: string | null
  official?: string | null
  contract?: string
  published?: number
  pause?: 'site' | 'product' | 'all' | null
  unavailable?: boolean
}
export type DirectoryItem = { id: string; name: string; parameter: string | null }
export type Source = {
  method: 'GET' | 'POST'
  directoryId: string | null
  id: string
  name: string
  url: string
  field: string
  parameter?: string
  currency: string
  attribution: string
  header?: string
}
