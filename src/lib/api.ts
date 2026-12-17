import type { Role } from '../../shared/roles'
export type Status = {
  revision: number
  currency: string | null
  sessionPresent: boolean
  sponsorship: { total: number; perAccount: number; used: number }
}
export type Catalog = Status & {
  products: Product[]
  release: string | null
  trials: { slug: string; contract: string; directoryId: string; price: number; enabled: number }[]
}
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
  directoryId?: string | null
  official?: string | null
  contract?: string
  published?: number
  unavailable?: boolean
}
export type Wallet = { currency: string; available: number; held: number }
export type Credential = {
  id: string
  label: string
  prefix: string
  currency: string
  created_at: number
  revoked_at: number | null
  calls: number
  last_used: number | null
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
  sent_at?: number
  upstream_status?: number
  release?: string
  contract: string
  failure?: string
  charged: number
  title: string
  sponsored: number
  finished_at: number | null
  key_label: string
  key_prefix: string
  email?: string
  user_id?: string
  retrievable?: number
  expires_at?: number
}
export type Cursor = { time: number; id: string; rank?: number } | null
export type Page<T> = { items: T[]; next: Cursor }
export type Order = { order: Call; ledger: Entry[] }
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
  sponsoredUsed: number
  trialClaimed: boolean
  restricted: boolean
  trialFeedback: boolean
  directoryFeedback: boolean
  observing: boolean
  member: {
    id: string
    name: string
    email: string
    operator: boolean
    role: Role | null
    emailVerified: boolean
  }
  wallets: Wallet[]
  keys: Credential[]
  payments: Deposit[]
  calls: Call[]
  ledger: Entry[]
  next: Record<'keys' | 'calls' | 'payments' | 'ledger', Cursor>
  settings: { instructions: string; currency: string } | null
}
export type DirectoryItem = { id: string; name: string; parameter: string | null }
export type Source = {
  method: 'GET' | 'POST'
  directoryId: string | null
  id: string
  name: string
  url: string
  field: string
  parameter?: string
  currency: string
  attribution: string
  header?: string
}
export type Review = Deposit & {
  user_id: string
  email: string
  reviewer_email?: string
  reviewed_at?: number
}
export type Operations = {
  overdue: number
  pending: number
  reviews: { pending: Page<Review>; reviewed: Page<Review> }
  sponsored: { published: number; used: number }
  settings: { currency: string | null; instructions: string | null; active: number }
  canActivate: boolean
  hosts: string[]
  sources: Source[]
  products: Product[]
  payments: (Deposit & { user_id: string; email: string })[]
  holds: Pick<Call, 'id' | 'slug' | 'currency' | 'price' | 'created_at'>[]
  audit: {
    seq: number
    action: string
    subject: string
    created_at: number
    operator: string
    reason?: string
    change?: string
  }[]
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
  next: Cursor
  holds: Page<Operations['holds'][number]>
  issues: { id: string; reason: string; event_id: string | null; user_id: string; currency: string }[]
}

export const messages: Record<string, string> = {
  verification_invalid: '验证码无效或已过期。',
  verification_pending: '申请正在处理，请在 30 分钟后再试。',
  invalid_proof: '确认已失效，请重新生成密钥。',
  recovery_invalid: '邮箱或恢复密钥有误，或恢复密钥已使用。',
  staff_unchanged: '请核对客户 ID、已验证邮箱与当前角色。已暂停调用的客户需先恢复，管理员不可在此变更。',
  order_not_found: '未找到这笔订单，请核对编号和当前账号。',
  no_saved_result: '这笔订单没有可取回的结果。',
  source_denied: '数据源未授权这次查询。请联系支持并提供订单编号。',
  source_rejected: '数据源拒绝了查询。请核对网址、筛选条件和目标是否存在。',
  source_busy: '数据源限流，请稍后再发起新请求。',
  source_unavailable: '数据源暂时无法访问，请稍后再试。',
  invalid_payload: '返回的数据与接口要求不符，请提供订单编号以便排查。',
  no_results: '没有找到记录，请检查目标页面或调整查询条件。',
  response_too_large: '结果超过大小限制，请缩小查询范围。',
  storage_failed: '结果保存失败。请稍后用新请求编号重新查询。',
  unsupported_field: '包含接口不支持的控制字段，请移除后再试。',
  required: '请填写必填项。',
  invalid_object: '请填写一个 JSON 对象。',
  invalid_array: '请填写 JSON 数组。',
  invalid_date: '请填写有效日期，例如 2027-03-15。',
  invalid_text: '请填写单行文本。',
  invalid_number: '请填写数字。',
  invalid_boolean: '请选择 true 或 false。',
  invalid_url: '请使用目标域名或其子域名下的 HTTPS 网址。',
  invalid_geo: '地区代码需要两个大写英文字母，例如 HK。',
  too_long: '输入超出此接口的长度限制。',
  unexpected: '这个接口无需输入参数。',
  json_required: 'POST 需要 Content-Type 为 application/json。',
  configuration_changed: '商品或密钥状态已更新，请刷新后重试。',
  too_large: '请求体不能超过 8 KiB。',
  service_unavailable: '服务暂不可用，请稍后重试。',
  logout_failed: '退出未完成，请重试。',
  key_not_found: '未找到这把密钥，请刷新后核对。',
  payment_missing: '未找到这笔申请，请刷新后核对。',
  unknown_product: '未找到这个商品，请刷新后核对。',
  invalid_nonce: '请求编号须为 8 至 96 位字母、数字或 ._:-。',
  invalid_input: '请检查输入格式和长度。',
  invalid_json: '请提供有效的 JSON。',
  cost_conflict: '请刷新后核对订单、成本版本和账单行号。每个行号只能对应一笔订单。',
  account_paused: '账号已暂停新调用。已有订单仍可查询，请联系支持。',
  invalid_login: '邮箱或登录密钥有误。',
  registration_failed: '无法注册，请检查邮箱或使用已有账号登录。',
  auth_unavailable: '登录服务暂不可用，请稍后重试。',
  login_required: '登录已过期，请重新登录。',
  operator_required: '此操作需要运营权限。',
  origin_required: '请在本站完成操作。',
  rate_limited: '请求太频繁，请稍后重试。',
  feedback_unavailable: '本次调查仅向调查期内成功试用过对应接口的客户开放。',
  feedback_changed: '账号或答案已更新，请刷新后重新打开调查。',
  trial_claimed: '本账号已领取测试点。',
  invalid_api_key: 'API 密钥无效或已撤销。',
  key_limit_or_inactive: '该币种未启用，或已有 12 把有效密钥。',
  payment_limit_or_inactive: '该币种未启用，或待处理申请已达 5 笔。',
  product_unavailable: '接口不可用，请确认商品状态和密钥币种。',
  trial_limit: '本账号试用次数已用完。成功结果可在 24 小时内用原请求编号取回。',
  sponsorship_exhausted: '全站试用次数已用完。成功结果可在 24 小时内用原请求编号取回。',
  directory_unavailable: '产品目录或密钥暂不可用，请稍后重试。',
  invalid_parameter: '请按接口要求填写参数。',
  insufficient_funds: '余额不足。请到控制台查看密钥对应的可用余额。',
  in_progress: '请求仍在处理，请等 2 秒后用原请求编号重试。',
  idempotency_conflict: '请求编号已被使用，请核对原订单的 API 密钥、接口和参数。',
  retry_same_key: '结果尚未确认。请使用原请求编号重试。',
  upstream_timeout: '数据源响应超时。请稍后用新请求编号重新查询。',
  upstream_failed: '数据源没有返回有效结果。',
  expired_hold: '处理时间超过 120 秒，订单已关闭。',
  result_expired: '结果已过 24 小时保留期。没有再次扣款。',
  card_pending: '信用卡收款尚未开通。',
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
export type Failure = {
  reason?: string
  requestId?: string
  charged?: number
  released?: number
  currency?: string
  attempts?: number
}
export class ServerError extends Error {
  constructor(
    public code: string,
    public status: number,
    public field?: string,
    public detail: Failure = {},
    public replayed = false,
  ) {
    super(
      (messages[detail.reason ?? code] ?? messages[code] ?? '请求未完成，请稍后重试。') +
        (field ? ' (' + field + ')' : ''),
    )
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
  onHeaders?: (headers: Headers) => void,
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
  onHeaders?.(res.headers)
  if (!res.ok)
    throw new ServerError(
      value.error,
      res.status,
      value.field,
      value,
      res.headers.get('Idempotency-Replayed') === 'true',
    )
  return value as T
}
export { amount, minor } from '../../shared/billing'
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
