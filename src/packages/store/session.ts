import type { Product, DirectoryItem } from './models'
import { directoryOffer } from '../money/index'
import { describeItem } from '../trials/index'
import { api, describe, ServerError } from '../http/client'
import { type Status } from '../store/models'
import { type SessionProfile } from '../profile/model'
import { marketplace, type Market } from './client'
const storefrontPages = ['catalog', 'home', 'sites', 'apis', 'docs']
export function requiresCatalog(page: string) {
  return storefrontPages.includes(page) || page === 'dashboard/playground'
}
type Snapshot = { market?: Market; state: Status; me: SessionProfile | null }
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
        if (id !== generation) return
        const headers = storefrontPages.includes(page) ? { Prefer: 'profile=storefront' } : undefined
        const me = state.sessionPresent
          ? await request<SessionProfile>('/api/me', undefined, 'GET', headers).catch((e) => {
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

type Catalog = Status & {
  products: Product[]
  release: string | null
  trials: {
    slug: string
    contract: string
    directoryId: string
    price: number
    enabled: number
    pause?: Product['pause']
  }[]
}
let directory: Promise<DirectoryItem[]> | undefined
async function loadMarket() {
  const [catalog, entries] = await Promise.all([
    api<Catalog>('/api/storefront'),
    (directory ??= api<DirectoryItem[]>('/directory.json').catch((e) => {
      directory = undefined
      throw e
    })),
  ])
  const offers = new Map(catalog.trials.map((p) => [p.directoryId, p]))
  const live = new Set(catalog.products.map((p) => p.directoryId))
  const products: Product[] = [...catalog.products]
  for (const { id, name, parameter } of entries) {
    const trial = offers.get(id)
    if (!trial && (catalog.release || live.has(id))) continue
    const meta = describeItem(id, name, parameter)
    products.push({
      ...meta,
      contract: trial?.contract,
      slug: trial?.slug ?? '',
      directoryId: id,
      price: trial?.price ?? directoryOffer.price,
      currency: trial ? 'TST' : directoryOffer.currency,
      parameter,
      field: 'result',
      attribution: meta.source,
      unavailable: !trial?.enabled,
      pause: trial?.pause,
    })
  }
  return { catalog, market: marketplace(products) }
}
