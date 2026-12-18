import { str } from '../presentation/index'
import { api } from '../http/client'
import { minor, directoryOffer } from '../money/index'
import type { Source, Product, DirectoryItem } from '../store/models'
export const fixedRate = (source?: Source) =>
  source?.directoryId && source.currency === directoryOffer.currency ? directoryOffer : null
export async function createSource(f: FormData) {
  const key = str(f, 'credential'),
    header = str(f, 'header')
  if (!!key !== !!header) throw new Error('请同时填写授权方式与密钥。')
  await api('/api/ops/sources', {
    name: str(f, 'name'),
    url: str(f, 'url'),
    method: str(f, 'method'),
    parameter: str(f, 'parameter') || undefined,
    field: str(f, 'field'),
    attribution: str(f, 'attribution'),
    currency: str(f, 'currency'),
    auth: key ? { header, key } : undefined,
  })
}
export async function createOffer(chosen: Source, f: FormData) {
  if (str(f, 'sourceId') !== chosen.id) throw new Error('数据源已变更，请重新选择。')
  const fixedPrice = fixedRate(chosen)
  await api('/api/ops/products', {
    title: str(f, 'title'),
    description: str(f, 'description'),
    sourceId: str(f, 'sourceId'),
    slug: str(f, 'slug'),
    price: fixedPrice ? fixedPrice.price : minor(str(f, 'price'), chosen.currency, 'price'),
  })
}
export async function publishOffer(product: Product, f: FormData) {
  await api('/api/ops/products/' + product.slug, {
    published: !product.published,
    rightsConfirmed: f.has('rights'),
    reason: str(f, 'reason') || undefined,
  })
}
export const listSources = (group: string) => api<DirectoryItem[]>('/api/ops/directory/' + group)
export const requiresTarget = (item: DirectoryItem) => item.id === 'web'
export async function addDirectorySource(
  group: string,
  item: DirectoryItem,
  currency: string,
  f: FormData,
) {
  await api('/api/ops/sources', {
    group,
    directoryId: item.id,
    currency,
    target: requiresTarget(item) ? str(f, 'target') : undefined,
  })
}
