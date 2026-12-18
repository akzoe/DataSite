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
  let outstanding: string | null | undefined
  let ignored: string | null = null

  function storedPending() {
    try {
      const saved = storage().getItem(marker)
      return saved && saved !== ignored ? saved : null
    } catch {
      return null
    }
  }
  function pending() {
    if (outstanding === undefined) outstanding = storedPending()
    return outstanding
  }
  function discard(nonce: string) {
    if (pending() !== nonce) return true
    let cleared = false
    try {
      const store = storage()
      if (store.getItem(marker) === nonce) store.removeItem(marker)
      cleared = store.getItem(marker) !== nonce
    } catch {
      /* The current tab can move on even when persistent storage is read-only. */
    }
    outstanding = null
    ignored = nonce
    return cleared
  }
  async function submitCall(method: Method, key: string, value?: string) {
    let previous: string | null
    let nonce: string
    try {
      const store = storage()
      const saved = store.getItem(marker)
      if (outstanding === undefined) outstanding = saved === ignored ? null : saved
      if (outstanding === null && saved && saved !== ignored) outstanding = saved
      if (saved && outstanding && saved !== outstanding) throw new Error()
      previous = outstanding ?? null
      nonce = previous ?? crypto.randomUUID()
      store.setItem(marker, nonce)
      outstanding = nonce
      ignored = null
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
      info = { result, nonce, replayed, retrying: !!previous }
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
        retrying: !!previous,
        message: describe(error),
        failure: server?.detail,
        code: server?.code,
        status: server?.status,
      }
    }
    const cleanupFailed = confirmed && !discard(nonce)
    return { info, pending: confirmed ? pending() : nonce, refresh: info.status !== 429, cleanupFailed }
  }
  return { pending, discard, submitCall }
}
