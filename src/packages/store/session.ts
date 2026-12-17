import { api, describe, ServerError } from '../http/client'
import { type Status } from '../store/models'
import { type Profile } from '../profile/model'
import { loadMarket, type Market } from './client'
export function requiresCatalog(page: string) {
  return ['catalog', 'home', 'sites', 'apis', 'docs'].includes(page)
}
type Snapshot = { market?: Market; state: Status; me: Profile | null }
export function createStorefront(load = loadMarket, request = api) {
  let generation = 0
  let cached: Awaited<ReturnType<typeof loadMarket>> | null = null
  return {
    cancel() {
      generation++
    },
    async refresh(page: string, commit: (s: Snapshot) => void, warn: (error: string) => void) {
      const id = ++generation
      try {
        const needsStore = requiresCatalog(page)
        let data = cached
        let state: Status
        if (needsStore && !data) {
          data = await load()
          state = data.catalog
        } else {
          state = await request<Status>('/api/status')
          if (needsStore && data?.catalog.revision !== state.revision) {
            data = await load()
            state = data.catalog
          }
        }
        const me = state.sessionPresent
          ? await request<Profile>('/api/me').catch((e) => {
              if (e instanceof ServerError && e.status === 401) return null
              throw e
            })
          : null

        if (id === generation) {
          cached = data
          commit({ market: data?.market, state, me })
        }
      } catch (e) {
        if (id === generation) warn(describe(e))
      }
    },
  }
}
