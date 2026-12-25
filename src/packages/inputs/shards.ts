import { parseOperation } from '../operation/index.ts'

export type Fields = [string, string][]
export type Reference = { groups: Fields[]; routes: Record<string, [number, Record<string, unknown>]> }
export type FieldShard = Reference & { shard: number }

const count = 32
export function fieldShard(site: string) {
  let hash = 0
  for (const c of site) hash = (hash * 31 + c.charCodeAt(0)) >>> 0
  return hash % count
}

export function splitFields(reference: Reference) {
  const parts = Array.from({ length: count }, (_, shard): FieldShard => ({
    shard,
    groups: [],
    routes: {},
  }))
  for (const [id, [index, example]] of Object.entries(reference.routes)) {
    const { groups, routes } = parts[fieldShard(parseOperation(id).domain)]
    const fields = reference.groups[index]
    let local = groups.indexOf(fields)
    if (local === -1) local = groups.push(fields) - 1
    routes[id] = [local, example]
  }
  return parts
}
