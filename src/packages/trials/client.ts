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
