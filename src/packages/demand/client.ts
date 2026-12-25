import { survey } from './lib/offers.ts'
import { useEffect, useRef } from 'react'
import type { SessionProfile } from '../profile/model'
import type { Product } from '../store/models'
import { api } from '../http/client'
export const answers = {
  direct: 'I would use the official APIs directly for free',
  accept: 'I would use DataSite at this price',
  price: 'I need this service, but the price is too high',
  fit: 'These features do not fit my project',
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

export function useInterest(profile: SessionProfile | null, query: string, product?: Product) {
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
