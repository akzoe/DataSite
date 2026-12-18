import { survey } from './lib/offers.ts'
import { useEffect, useRef } from 'react'
import type { Profile } from '../profile/model'
import type { Product } from '../store/models'
import { api } from '../http/client'
export const answers = {
  direct: '我会免费直连官方接口',
  accept: '我愿意按这个价格使用 DataSite',
  price: '有需求，但这个价格太高',
  fit: '这些功能不适合我的项目',
}
export type Answer = keyof typeof answers
export type Saved = { choice: Answer | null; revision: number }

export function answerOffer(
  account: string,
  directory: boolean,
  saved: Saved | null,
  value?: Answer | null,
) {
  return api<Saved>('/api/me/trial-feedback', {
    account,
    offer: directory ? survey.directory : survey.trial,
    ...(value === undefined ? {} : { choice: value, revision: saved?.revision }),
  })
}

export function useInterest(profile: Profile | null, query: string, product?: Product) {
  const observed = useRef(new Set<string>())
  const event = query
    ? 'search'
    : product?.official
      ? 'view_public'
      : product?.directoryId && product.currency === 'TST'
        ? 'view_directory'
        : null
  const account = profile?.observing ? profile.member.id : null
  useEffect(() => {
    if (!account || !event) return
    const key = account + ':' + event
    if (observed.current.has(key)) return
    observed.current.add(key)
    void api('/api/me/interest', { event, account }).catch(() => observed.current.delete(key))
  }, [account, event])
}
