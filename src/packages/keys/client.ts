import { api } from '../http/client'
export const issueKey = (label: string, currency: string) =>
  api<{ key: string }>('/api/me/keys', { label, currency })
export const revokeKey = (id: string) =>
  api('/api/me/keys/' + encodeURIComponent(id), undefined, 'DELETE')
