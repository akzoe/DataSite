import type { Product } from '../store/models'

import type { Actions } from '../store/client'
export function quotaInfo({ quota, profile }: Pick<Actions, 'profile' | 'quota'>) {
  const shared = Math.max(0, quota.total - quota.used)
  const personal = Math.max(0, quota.perAccount - (profile?.sponsoredUsed ?? 0))
  const remaining = Math.min(shared, personal)
  const exhausted = shared === 0 ? '全站试用次数已用完' : personal === 0 ? '本账号试用次数已用完' : ''
  const summary =
    exhausted ||
    (profile
      ? '剩余 ' + remaining + ' 次'
      : shared < quota.perAccount
        ? '全站仅余 ' + shared + ' 次'
        : '每账号累计 ' + quota.perAccount + ' 次')
  return { shared, personal, remaining, exhausted, summary }
}

export function offerStatus(p: Product, context: 'card' | 'detail' = 'card') {
  if (!p.unavailable) return ''
  if (!p.slug) return context === 'detail' ? '暂未开放调用' : '仅展示'
  return '已暂停'
}
export function pauseMessage(p: Product) {
  if (!p.slug) return '此接口暂未开放调用。'
  const subject = p.pause === 'all' ? '全站试用' : p.pause === 'site' ? '该站点试用' : '此接口'
  return subject + '已暂停。成功后 24 小时内仍可在控制台取回结果。'
}
export function accessFor(
  actions: Pick<Actions, 'profile' | 'quota'>,
  p: Product,
  pending: string | null,
  key: string,
) {
  const { profile } = actions
  const limited = sponsored(p) && quotaInfo(actions).exhausted
  const wallet = profile?.wallets.find((w) => w.currency === p.currency)
  const funds = wallet?.available ?? 0
  const needsKey = !key && !profile?.keys.some((k) => !k.revoked_at && k.currency === p.currency)
  const step = p.unavailable
    ? 'paused'
    : !profile
      ? 'login'
      : !pending && profile.restricted
        ? 'restricted'
        : !pending && limited
          ? 'limited'
          : !pending && funds < p.price
            ? p.currency === 'TST' && !profile.trialClaimed
              ? 'claim'
              : 'fund'
            : needsKey
              ? 'key'
              : 'ready'
  return { step, limited, funds, held: wallet?.held ?? 0 }
}

export function sponsored(p: Product) {
  return p.currency === 'TST' && !!p.directoryId
}
