export function normalize(query: string) {
  return query.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean)
}
