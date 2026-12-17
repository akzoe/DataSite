import { api } from '../http/client'
import type { Order, Call, Page, Cursor } from './models'
export function listOrders(
  operator: boolean | undefined,
  filter: { query: string; unit?: string; customer?: string },
  after?: Cursor,
) {
  return api<Page<Call>>(operator ? '/api/ops/history' : '/api/me/history', {
    query: filter.query,
    unit: filter.unit || undefined,
    customer: filter.customer || undefined,
    after,
  })
}

function orderPath(id: string, operator: boolean) {
  return (operator ? '/api/ops' : '/api/me') + '/orders/' + encodeURIComponent(id)
}
export const readOrder = (id: string, operator: boolean) => api<Order>(orderPath(id, operator))
export const downloadResult = (id: string) => api(orderPath(id, false) + '/result')
