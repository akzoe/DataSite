import { api } from '../http/client'
export function submitTicket(data: { orderId?: string; email: string; topic: string; message: string }) {
  return api<{ id: string }>(data.orderId ? '/api/me/contact' : '/api/contact', data)
}
export const cases = '/api/ops/inbox'
export function transitionTicket(ticket: { id: string; revision: number }, action: string) {
  return api(cases + '/' + ticket.id, { action, revision: ticket.revision })
}
