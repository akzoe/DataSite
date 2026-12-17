export type Catalog = { products: Product[]; currency: string | null; sessionPresent: boolean }
export type Product = {
  slug: string
  title: string
  description: string
  price: number
  currency: string
  source: string
  attribution: string
  parameter: string | null
  field: string
  brightdata?: number
  brightdataId?: string | null
  official?: string | null
  published?: number
}
export type Wallet = { currency: string; available: number; held: number }
export type Credential = {
  id: string
  label: string
  prefix: string
  currency: string
  created_at: number
  revoked_at: number | null
}
export type Deposit = {
  id: string
  currency: string
  amount: number
  created_at: number
  state: string
  note?: string
  trial?: number
  email?: string
  reference?: string
}
export type Call = {
  id: string
  nonce: string
  currency: string
  created_at: number
  state: string
  slug: string
  price: number
  failure?: string
  charged: number
}
export type Entry = {
  seq: number
  kind: string
  currency: string
  available_delta: number
  held_delta: number
  created_at: number
  event_id: string
}
export type Profile = {
  canRequestTransfer: boolean
  trialClaimed: boolean
  trialFeedback: boolean
  member: { id: string; name: string; email: string; operator: boolean }
  wallets: Wallet[]
  keys: Credential[]
  payments: Deposit[]
  calls: Call[]
  ledger: Entry[]
  settings: { instructions: string; currency: string } | null
}
export type BrightItem = { id: string; name: string; parameter: string | null }
export type Source = {
  method: 'GET' | 'POST'
  brightdata: string | null
  id: string
  name: string
  url: string
  field: string
  parameter?: string
  currency: string
  attribution: string
  header?: string
}
export type Operations = {
  settings: { currency: string | null; instructions: string | null; active: number }
  canActivate: boolean
  hosts: string[]
  sources: Source[]
  products: Product[]
  payments: (Deposit & { user_id: string; email: string })[]
  holds: Pick<Call, 'id' | 'slug' | 'currency' | 'price' | 'created_at'>[]
  audit: { seq: number; action: string; subject: string; created_at: number }[]
}
export type Reconciliation = {
  ok: boolean
  more: boolean
  totals: {
    currency: string
    available: number
    held: number
    funded: number
    charged: number
    pending: number
    difference: number
    requests: number
    successes: number
    released: number
  }[]
  issues: { reason: string; event_id: string | null; user_id: string; currency: string }[]
}

const messages: Record<string, string> = {
  configuration_changed: '商品或密钥状态已更新，请刷新后重试。',
  too_large: '请求体不能超过 8 KiB。',
  service_unavailable: '服务暂不可用，请稍后重试。',
  logout_failed: '退出未完成，请重试。',
  key_not_found: '未找到这把密钥，请刷新后核对。',
  payment_missing: '未找到这笔申请，请刷新后核对。',
  unknown_product: '未找到这个商品，请刷新后核对。',
  invalid_input: '请检查输入格式和长度。',
  invalid_json: '请提供有效的 JSON。',
  invalid_login: '邮箱或登录密钥有误。',
  registration_failed: '无法注册，请检查邮箱或使用已有账号登录。',
  auth_unavailable: '登录服务暂不可用，请稍后重试。',
  login_required: '登录已过期，请重新登录。',
  operator_required: '此操作需要运营权限。',
  origin_required: '请在本站完成操作。',
  rate_limited: '请求太频繁，请稍后重试。',
  feedback_unavailable: '本次调查仅向成功试用过公开接口的客户开放。',
  feedback_changed: '账号或答案已更新，请刷新后重新打开调查。',
  trial_claimed: '本账号已领取测试点。',
  invalid_api_key: 'API 密钥无效或已撤销。',
  key_limit_or_inactive: '该币种未启用，或已有 12 把有效密钥。',
  payment_limit_or_inactive: '该币种未启用，或待处理申请已达 5 笔。',
  product_unavailable: '接口不可用，请确认商品状态和密钥币种。',
  brightdata_unavailable: 'Bright Data 目录或密钥暂不可用，请稍后重试。',
  invalid_parameter: '请按接口要求填写参数。',
  insufficient_funds: '余额不足，请先到控制台领取测试点或充值。',
  in_progress: '请求正在处理，稍后请重试同一请求。',
  idempotency_conflict: '同一个请求编号不能用于不同请求。',
  retry_same_key: '结果尚未确认。请使用原请求编号重试。',
  upstream_timeout: '上游超时，已退回冻结额。',
  upstream_failed: '上游未返回有效数据，已退回冻结额。',
  expired_hold: '请求超时，已退回冻结额。',
  result_expired: '结果已过 24 小时保留期。没有再次扣款。',
  live_locked: '正式收款暂未开放。',
  fixed_currency: '正式币种已固定。',
  invalid_upstream: '请使用已允许域名的 HTTPS 地址，密钥单独填写。',
  test_source_public_only: '测试数据源只允许公开接口。',
  currency_not_configured: '请先设置正式币种。',
  slug_taken_or_source_unknown: '路径已使用、数据源不存在或与保留的示例路径不匹配。',
  rights_required: '请先确认数据使用权限。',
  payment_mismatch: '到账金额或币种与申请不符。',
  duplicate_receipt: '此流水号已入账，请重新核实。',
  pending_transfers: '请先处理所有待审的正式充值，再更换收款说明。可保留原说明并暂停收款。',
  instructions_changed: '收款说明已更新，本次申请未提交。请勿转账，刷新后重新核对。',
  already_reviewed: '该笔申请已有审核结论。',
  reviewer_required: '暂无其他运营人员可审核，无法申请正式充值。',
  self_review: '不能审核自己的正式充值。',
}
export class ServerError extends Error {
  constructor(
    public code: string,
    public status: number,
    field?: string,
  ) {
    super((messages[code] ?? '请求未完成，请稍后重试。') + (field ? ' (' + field + ')' : ''))
  }
}
export function describe(error: unknown) {
  return error instanceof Error ? error.message : '网络异常，请稍后重试。'
}
export async function api<T = unknown>(
  path: string,
  data?: unknown,
  method?: string,
  headers?: Record<string, string>,
): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, {
      method: method ?? (data === undefined ? 'GET' : 'POST'),
      headers: { 'Content-Type': 'application/json', ...headers },
      credentials: path.startsWith('/v1/') ? 'omit' : 'same-origin',
      body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(path.startsWith('/v1/') ? 110000 : 18000),
    })
  } catch {
    throw new Error('网络中断，请保留当前页面并重试原请求。')
  }
  const value = await res.json().catch(() => {
    throw new Error('服务暂时无法响应，请保留请求编号。')
  })
  if (!res.ok) throw new ServerError(value.error, res.status, value.field)
  return value as T
}
export function amount(n: number, unit: string) {
  return (n / 100).toFixed(2) + (unit === 'TST' ? ' 测试点' : ' ' + unit)
}
export function minor(value: string) {
  const match = /^(0|[1-9]\d{0,5})(?:\.(\d{1,2}))?$/.exec(value.trim())
  if (!match) throw new Error('请输入正数，最多保留两位小数。')
  const n = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  if (n < 1 || n > 10_000_000) throw new Error('金额范围为 0.01 至 100000.00。')
  return n
}
export const when = (t: number) =>
  new Date(t * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
export const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
export const units = (currency?: string | null) => (currency ? ['TST', currency] : ['TST'])
export const currencyName = (v: string) => (v === 'TST' ? '测试点' : v)
export const stateName: Record<string, string> = {
  approved: '已入账',
  rejected: '已驳回',
  pending: '待审核',
  reserved: '已冻结',
  released: '已退回',
  succeeded: '成功',
  hold: '冻结',
  capture: '扣款',
  credit: '入账',
  release: '退回',
}
