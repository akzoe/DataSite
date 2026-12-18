import { api, ServerError } from '../http/client'
import { amount } from '../money/index'
import type { Page, Cursor } from '../orders/models'

export type BillingDetails = {
  name: string
  email: string
  address: string
  city: string
  region?: string
  postalCode?: string
  country: string
  taxId?: string
}
export type BillingProfile = { revision: number; details: BillingDetails | null }
export const billingPath = '/api/me/billing'
export async function saveBilling(revision: number, details: BillingDetails | null) {
  try {
    return await api<BillingProfile>(billingPath, { action: 'save', revision, details })
  } catch (e) {
    if (e instanceof ServerError && e.code === 'billing_changed')
      throw Error(
        'Billing information changed in another session. Reload this page to review it before saving again.',
      )
    throw e
  }
}

type Receipt = { id: string; reviewed_at: number; currency: string; amount: number }
export function receipts(after?: Cursor) {
  return api<Page<Receipt>>(billingPath, { action: 'receipts', after })
}

export function receiptDownload(payment: Receipt) {
  const text = [
    'DataSite · Top-up receipt',
    'Request ID: ' + payment.id,
    'Approved at (UTC): ' + new Date(payment.reviewed_at * 1000).toISOString(),
    'Amount credited: ' + amount(payment.amount, payment.currency),
    '',
    'This receipt confirms a credit to your DataSite balance. It is not a tax invoice.',
  ].join('\r\n')
  return {
    href: 'data:text/plain;charset=utf-8,' + encodeURIComponent(text),
    download: 'DataSite-receipt-' + payment.id + '.txt',
  }
}
