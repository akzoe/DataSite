import { normalize } from './lib/impl'

export function searchTerms(query: string) {
  return [...new Set(normalize(query))]
}
