import { prepareBright } from './lib/provider.server'
import { validateDelivery } from './feeds'
import { type Dispatch, fail, readBounded } from '../http/server'
import { credentials } from '../vault/server'
export type Source = {
  id: string
  method: 'GET' | 'POST'
  brightdata: string | null
  sponsored_id: string | null
  url: string
  parameter: string | null
  field: string
  credential: string | null
  header: string | null
  attribution: string
}
export function destination(env: Env, raw: string) {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    fail(400, 'invalid_upstream')
  }
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !env.UPSTREAM_HOSTS.split(',').includes(url.hostname) ||
    [...url.searchParams.keys()].some((k) => /token|secret|key|auth|password|signatur/i.test(k))
  )
    fail(400, 'invalid_upstream')
  return url
}

async function upstream(env: Env, source: Source, value: string | undefined, trace: Dispatch) {
  const url = destination(env, source.url)
  if (source.method === 'GET' && source.parameter && value) url.searchParams.set(source.parameter, value)
  const headers = new Headers({ Accept: 'application/json', 'User-Agent': 'DataSite/1' })
  const key = source.credential ? await credentials.read(env, source.id, source.credential) : null
  if (key) {
    if (source.header === 'Bearer') headers.set('Authorization', 'Bearer ' + key)
    else headers.set('X-API-Key', key)
  }
  const post = source.method === 'POST'
  if (post) headers.set('Content-Type', 'application/json')
  trace.sentAt = Math.floor(Date.now() / 1000)
  const response = await fetch(url, {
    method: source.method,
    body: post ? JSON.stringify(source.parameter ? { [source.parameter]: value } : {}) : undefined,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  })
  trace.status = response.status
  if (
    response.status !== 200 ||
    !/^(application\/(?:[\w.-]+\+)?json)(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
  ) {
    await response.body?.cancel()
    if (response.status === 401 || response.status === 403) throw Error('source_denied')
    if (response.status === 429) throw Error('source_busy')
    throw Error(response.status === 200 ? 'invalid_payload' : 'source_unavailable')
  }
  const text = await readBounded(response.body, 65536)
  const json = JSON.parse(text)
  if (
    json === null ||
    typeof json !== 'object' ||
    !Object.hasOwn(json, source.field) ||
    json[source.field] === null ||
    json.error ||
    json.errors ||
    json.success === false ||
    (key && (text.includes(key) || JSON.stringify(json).includes(key)))
  )
    throw Error('invalid_payload')
  validateDelivery(url.href, json)
  return text
}

export function prepareDelivery(env: Env, source: Source, value: string | undefined) {
  const id = source.sponsored_id ?? source.brightdata
  if (source.brightdata === 'web') destination(env, source.url)
  return id
    ? prepareBright(env, id, value, source.url)
    : (trace: Dispatch) => upstream(env, source, value, trace)
}
export { brightCatalog } from './lib/provider.server'
