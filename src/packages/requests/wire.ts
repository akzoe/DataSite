export type Method = 'GET' | 'POST'
export function buildRequest(endpoint: string, method: Method, value?: string) {
  const post = method === 'POST'
  const body: Record<string, string> = value === undefined ? {} : { value }
  const query = post ? [] : Object.entries(body)
  return {
    post,
    url: endpoint + (query.length ? '?' + new URLSearchParams(query) : ''),
    params: body,
    body: post ? body : undefined,
    query,
  }
}
export function callHeaders(key: string, nonce: string, method: Method = 'GET') {
  return {
    Authorization: 'Bearer ' + key,
    'Idempotency-Key': nonce,
    ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
  }
}

export const callTimeoutSeconds = 110
