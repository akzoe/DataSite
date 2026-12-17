import { parseOperation } from '../../catalog/operation.ts'
import { parseObject } from '../../inputs/index'
import { fail, readBounded } from '../../http/server'

const api = 'https://api.brightdata.com'
const request = 'https://ub.api.brightdata.com/request'
const engines = new Map([
  ['google', ['Google', 'https://www.google.com/search?q=']],
  ['images', ['Google 图片', 'https://www.google.com/search?udm=2&q=']],
  ['shopping', ['Google 购物', 'https://www.google.com/search?udm=28&q=']],
  ['news', ['Google 新闻', 'https://www.google.com/search?tbm=nws&q=']],
  ['videos', ['Google 视频', 'https://www.google.com/search?udm=7&q=']],
  ['local', ['Google 本地', 'https://www.google.com/search?tbm=lcl&q=']],
  ['maps', ['Google 地图', 'https://www.google.com/maps/search/']],
  ['reviews', ['Google 评论', 'https://www.google.com/reviews?fid=']],
  ['trends', ['Google 趋势', 'https://trends.google.com/trending?geo=']],
  ['bing', ['Bing', 'https://www.bing.com/search?q=']],
  ['yahoo', ['Yahoo', 'https://search.yahoo.com/search?p=']],
  ['duckduckgo', ['DuckDuckGo', 'https://duckduckgo.com/?q=']],
  ['yandex', ['Yandex', 'https://yandex.com/search/?text=']],
  ['baidu', ['百度', 'https://www.baidu.com/s?wd=']],
  ['naver', ['Naver', 'https://search.naver.com/search.naver?query=']],
])
const html = new Set(['yahoo', 'duckduckgo', 'yandex', 'baidu', 'naver'])
const dataset = /^gd_[a-zA-Z0-9_]+$/
type Item = { id: string; name: string; parameter: string | null; url: string }

function tools(): Item[] {
  return [
    ...Array.from(engines, ([id, [name]]) => ({
      id,
      name: name + (html.has(id) ? ' · HTML' : ' · JSON'),
      parameter: id === 'trends' ? 'geo' : id === 'reviews' ? 'fid' : 'q',
      url: request,
    })),
    { id: 'async', name: 'Google · 异步搜索', parameter: 'q', url: api + '/serp/req' },
    { id: 'web', name: '固定网页 · Markdown', parameter: null, url: request },
    ...['company', 'people'].map((id) => ({
      id,
      name: '商业搜索 · ' + (id === 'company' ? '公司' : '人员') + '（Beta）',
      parameter: 'query',
      url: api + '/search/' + id,
    })),
  ]
}

// Only operator-selected IDs are stored. The customer never supplies a provider endpoint or job ID.
export async function brightCatalog(group: string): Promise<Item[]> {
  if (group === 'tools') return tools()
  if (group !== 'scrapers') fail(400, 'invalid_parameter')
  try {
    const response = await fetch('https://docs.brightdata.com/scrapers.json', {
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw Error()
    }
    const data = JSON.parse(await readBounded(response.body, 1048576))
    const items: Item[] = []
    for (const row of data.scrapers) {
      const id = row.dataset_id
      if (typeof id !== 'string' || !dataset.test(id) || typeof row.name !== 'string') continue

      if (typeof row.domain !== 'string' || !/^[a-z0-9.-]+$/i.test(row.domain)) continue
      for (const mode of row.collection_methods) {
        if (!/^(collect_by_url|discover_by_[a-z0-9_]+)$/.test(mode)) continue
        items.push({
          id: ['scrape', id, mode, row.domain].join(':'),
          name: row.name + ' · ' + mode,
          parameter: 'input',
          url: api + '/datasets/v3/scrape',
        })
      }
    }
    if (!items.length) throw Error()
    return items
  } catch {
    fail(502, 'directory_unavailable')
  }
}

type Job = 'async' | 'scrape'
type Output = 'json' | 'html' | 'markdown'
type Plan = { path: string; body: unknown; job?: Job; output?: Output; rows?: 'documents' }
function prepare(env: Env, id: string, value: string, target: string): Plan {
  const engine = engines.get(id)
  if (engine) {
    const url = new URL(engine[1] + encodeURIComponent(value))
    if (!html.has(id)) url.searchParams.set('brd_json', '1')
    return {
      path: request,
      body: { zone: env.BRIGHTDATA_ZONE, url: url.href, format: 'raw' },
      output: html.has(id) ? 'html' : 'json',
    }
  }
  if (id === 'async')
    return {
      path: api + '/serp/req?zone=' + encodeURIComponent(env.BRIGHTDATA_ZONE),
      body: { query: { q: value }, brd_json: 'json' },
      job: 'async',
    }
  if (id === 'web')
    return {
      path: request,
      body: { zone: env.BRIGHTDATA_UNLOCKER_ZONE, url: target, format: 'raw', data_format: 'markdown' },
      output: 'markdown',
    }
  if (id === 'company' || id === 'people')
    return {
      path: api + '/search/' + id,
      body: { mode: 'instant', query: value, limit: 1 },
      rows: 'documents',
    }
  const { kind, code, mode, domain } = parseOperation(id)
  if (!dataset.test(code)) fail(400, 'invalid_parameter')
  const input = parseObject(value)
  if (kind === 'scrape' && input && domain) {
    const params = new URLSearchParams({ dataset_id: code, format: 'json', include_errors: 'true' })
    if (mode !== 'collect_by_url') {
      params.set('type', 'discover_new')
      params.set('discover_by', mode.slice('discover_by_'.length))
    }
    return {
      path: api + '/datasets/v3/scrape?' + params,
      body: { input: [input], limit_per_input: 1 },
      job: 'scrape',
    }
  }
  fail(400, 'invalid_parameter')
}

const limit = 512 * 1024
function valid(data: unknown): data is Record<string, unknown> {
  return (
    !!data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    Object.keys(data).length > 0 &&
    !('error' in data && data.error) &&
    !('errors' in data && data.errors) &&
    !('success' in data && data.success === false)
  )
}

async function run(key: string, plan: Plan, zone: string, trace: import('../../http/server').Dispatch) {
  const signal = AbortSignal.timeout(95000)
  async function call(path: string, body?: unknown, output: Output = 'json') {
    trace.sentAt ??= Math.floor(Date.now() / 1000)
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + key,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
      signal,
    })
    trace.status ??= response.status
    if (response.status !== 200 && response.status !== 202) {
      await response.body?.cancel()
      if (response.status === 401 || response.status === 403) throw Error('source_denied')
      if ([400, 404, 422].includes(response.status)) throw Error('source_rejected')
      if (response.status === 429) throw Error('source_busy')
      throw Error('source_unavailable')
    }
    const text = await readBounded(response.body, limit)
    if (response.status === 202 && !body) return { pending: true, data: null }
    if (!text.trim() || text.includes(key)) throw Error('empty')
    if (output !== 'json') {
      if (
        response.status !== 200 ||
        /json/i.test(response.headers.get('content-type') ?? '') ||
        (output === 'html' && !/<html\b/i.test(text))
      )
        throw Error('format')
      return { pending: false, data: { [output]: text } }
    }
    const data: unknown = JSON.parse(text)
    if (JSON.stringify(data).includes(key)) throw Error('invalid')
    return { pending: response.status === 202, data }
  }
  const first = await call(plan.path, plan.body, plan.output)
  let data = first.data
  const job = plan.job
  if (first.pending || job === 'async') {
    if (!job || !valid(data)) throw Error('job')
    const id = job === 'async' ? data.response_id : data.snapshot_id
    if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) throw Error('job')
    const path =
      job === 'async'
        ? '/serp/get_result?zone=' + encodeURIComponent(zone) + '&response_id=' + id
        : '/datasets/v3/progress/' + id
    for (let i = 0; ; i++) {
      if (i >= 14 || signal.aborted) throw new DOMException('timeout', 'TimeoutError')
      const next = await call(api + path)
      if (!next.pending) {
        if (!valid(next.data)) throw Error('status')
        if (job === 'async') {
          data = next.data
          break
        }
        if (next.data.status === 'ready') {
          const download = '/datasets/v3/snapshot/' + id
          data = (await call(api + download + '?format=json')).data
          break
        }
        if (!['starting', 'running', 'scheduled', 'building'].includes(String(next.data.status)))
          throw Error('status')
      }
      await scheduler.wait(Math.min(8000, 1000 * 2 ** i), { signal })
    }
  }
  if (job === 'scrape' || plan.rows) {
    const rows = plan.rows && valid(data) ? data[plan.rows] : data
    if (Array.isArray(rows) && !rows.length) throw Error('no_results')
    if (!Array.isArray(rows) || rows.length !== 1 || !valid(rows[0])) throw Error('records')
    data = rows
  } else if (
    !valid(data) ||
    ((!plan.output || plan.output === 'json') &&
      !Object.entries(data).some(
        ([field, v]) =>
          !['general', 'metadata', 'headers', 'input', 'status', 'request'].includes(field) &&
          (Array.isArray(v) ? v.length > 0 : valid(v)),
      ))
  )
    throw Error('no_results')
  const result = JSON.stringify({ result: data })
  if (result.includes(key) || new TextEncoder().encode(result).length > limit) throw Error('invalid')
  return result
}

export function prepareBright(env: Env, id: string, value: string | undefined, target: string) {
  if (!env.BRIGHTDATA_KEY) fail(503, 'directory_unavailable')
  const plan = prepare(env, id, value ?? '', target)
  return (trace: import('../../http/server').Dispatch) =>
    run(env.BRIGHTDATA_KEY, plan, env.BRIGHTDATA_ZONE, trace)
}
