import { api, describe, ServerError } from '../http/client'
import { buildRequest, callHeaders, type Method } from '../requests/wire'
import { confirmedReceipt, type ResponseInfo } from './receipt'
type Store = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>
export function callSession(
  account: string | undefined,
  slug: string,
  storage: () => Store = () => sessionStorage,
  send = api,
) {
  const marker = 'datasite:pending:' + account + ':' + slug

  let outstanding: string | null = null
  function pending() {
    try {
      outstanding ??= storage().getItem(marker)
    } catch {
      /* submitCall requires working storage. */
    }
    return outstanding
  }
  function discard(nonce: string) {
    const store = storage()
    if (store.getItem(marker) === nonce) store.removeItem(marker)
    if (outstanding === nonce) outstanding = null
  }
  async function submitCall(method: Method, key: string, value?: string) {
    let previous: string | null
    let nonce: string
    try {
      const store = storage()
      const saved = store.getItem(marker)
      if (saved && outstanding && saved !== outstanding) throw new Error()
      previous = outstanding ?? saved
      nonce = previous ?? crypto.randomUUID()
      store.setItem(marker, nonce)
      outstanding = nonce
    } catch {
      throw new Error(
        'Your browser could not save the request ID. Enable session storage or use the code example.',
      )
    }
    const request = buildRequest('/v1/' + slug, method, value)
    let replayed = false
    let info: ResponseInfo
    let confirmed = false
    try {
      const result = await send<unknown>(
        request.url,
        request.body,
        method,
        callHeaders(key.trim(), nonce, method),
        (headers) => {
          replayed = headers.get('Idempotency-Replayed') === 'true'
        },
      )
      if (!confirmedReceipt(result, slug))
        throw new Error('The receipt is incomplete. Retry with the original request ID.')
      info = { result, nonce, replayed }
      confirmed = true
    } catch (error) {
      const server = error instanceof ServerError ? error : undefined
      confirmed =
        !!server &&
        (['upstream_failed', 'upstream_timeout', 'expired_hold', 'result_expired'].includes(
          server.code,
        ) ||
          (!previous && server.detail.attempts === 0))
      info = {
        nonce,
        replayed: server?.replayed ?? replayed,
        message: describe(error),
        failure: server?.detail,
        code: server?.code,
        status: server?.status,
      }
    }
    if (confirmed) {
      try {
        discard(nonce)
      } catch {
        /* Keep the original number when storage becomes read-only. */
      }
    }
    return { info, pending: confirmed ? pending() : nonce, refresh: info.status !== 429 }
  }
  return { pending, discard, submitCall }
}
