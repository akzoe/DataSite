type Method = 'GET' | 'POST'
export function buildRequest(endpoint: string, method: Method, value?: string) {
  const post = method === 'POST'
  const body = value === undefined ? {} : { value }
  const query = post || value === undefined ? '' : '?' + new URLSearchParams({ value })
  return { post, url: endpoint + query, params: body, body: post ? body : undefined }
}
export function callHeaders(key: string, nonce: string) {
  return { Authorization: 'Bearer ' + key, 'Idempotency-Key': nonce }
}
