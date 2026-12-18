import type { Product } from '../store/models'

import type { Actions } from '../store/client'
export function quotaInfo({ quota, profile }: Pick<Actions, 'profile' | 'quota'>) {
  const shared = Math.max(0, quota.total - quota.used)
  const personal = Math.max(0, quota.perAccount - (profile?.sponsoredUsed ?? 0))
  const remaining = Math.min(shared, personal)
  const calls = (n: number) => (n === 1 ? '1 call' : n + ' calls')
  const exhausted =
    shared === 0
      ? 'No trial calls left sitewide'
      : personal === 0
        ? 'No trial calls left for this account'
        : ''
  const summary =
    exhausted ||
    (profile
      ? calls(remaining) + ' left'
      : shared < quota.perAccount
        ? 'Only ' + calls(shared) + ' left sitewide'
        : calls(quota.perAccount) + ' per account')
  return { shared, personal, remaining, exhausted, summary }
}

export function offerStatus(p: Product, context: 'card' | 'detail' = 'card') {
  if (!p.unavailable) return ''
  if (!p.slug) return context === 'detail' ? 'Not yet available' : 'Preview only'
  return 'Paused'
}
export function pauseMessage(p: Product) {
  if (!p.slug) return 'This API is not yet available.'
  const subject =
    p.pause === 'all'
      ? 'Sitewide trial access'
      : p.pause === 'site'
        ? 'Trial access for this site'
        : 'This API'
  return (
    subject +
    ' is paused. You can still retrieve results from the Dashboard for 24 hours after each successful call.'
  )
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
