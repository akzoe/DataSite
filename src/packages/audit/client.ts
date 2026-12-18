import { usdCost } from '../money/index'
export type Event = {
  seq: number
  action: string
  subject: string
  details: string | null
  created_at: number
  operator: string
}
export const actions: Record<string, string> = {
  legal_save: '保存法务草稿',
  legal_publish: '发布法务资料',
  legal_withdraw: '撤下法务资料',
  access_changed: '客户调用权限',
  cost_recorded: '上游成本',
  role_changed: '角色调整',
  trial_paused: '暂停试用',
  trial_resumed: '恢复试用',
  sponsorship_publish: '发布目录',
  sponsorship_publish_requested: '请求发布',
  sponsorship_publish_failed: '发布失败',
  payment_approved: '审核通过',
  payment_rejected: '审核驳回',
  contact_close: '工单解决',
  contact_claim: '工单认领',
  contact_reopen: '重开工单',
  email_prepared: '生成验证码',
  source_created: '创建数据源',
  product_created: '创建商品',
  published_rights_confirmed: '上架',
  unpublished: '下架',
  recovery: '恢复结算',
  funding_enabled: '开放收款',
  funding_disabled: '暂停收款',
}
export function changes(r: Event) {
  const d = r.details ? JSON.parse(r.details) : null
  if (!d || typeof d !== 'object') return ''
  const format = (v: unknown) => {
    if (v == null) return '未记录'
    if (r.action === 'cost_recorded') return usdCost(Number(v))
    if (typeof v === 'boolean') return v ? '暂停' : '开放'
    return String(v)
  }
  return [
    d.reason,
    d.scope,
    d.evidence,
    'to' in d ? format(d.from) + ' → ' + format(d.to) : d.role,
    d.version,
    d.published !== undefined ? '上架 ' + d.published + ' · 可用 ' + d.enabled : null,
    d.released !== undefined ? '释放 ' + d.released + ' 笔' : null,
  ]
    .filter(Boolean)
    .join(' · ')
}
