type PageKey = { time: number; id: string }

// Seek the next distinct currency in (user_id,currency,nonce) instead of scanning the
// customer's history. Calls include historical currencies and points orders without wallets.
const orderCurrencies = `WITH RECURSIVE units(unit) AS (
  SELECT min(currency) FROM calls WHERE user_id=?
  UNION ALL
  SELECT (SELECT min(currency) FROM calls WHERE user_id=? AND currency>unit)
  FROM units WHERE unit IS NOT NULL
)`

export function orderQuery(
  owner: string | null,
  query = '',
  after?: PageKey,
  unit?: string,
  customer?: string,
) {
  const predicates: string[] = []
  const args: (string | number)[] = []
  const account = owner ?? customer
  if (account !== undefined) {
    predicates.push('c.user_id=?')
    args.push(account)
  }
  if (unit) {
    predicates.push('c.currency=?')
    args.push(unit)
  }
  if (after) {
    predicates.push('(c.created_at,c.id)<(?,?)')
    args.push(after.time, after.id)
  }
  if (query) {
    // D1 permits five compound SELECT terms. Email addresses have their own unique index.
    if (owner === null && query.includes('@')) {
      predicates.push('c.user_id=(SELECT id FROM user WHERE email=lower(?))')
      return { where: 'WHERE ' + predicates.join(' AND '), args: [...args, query] }
    }
    // Bound each index lookup before combining matches. An ID may also be a request number.
    const lookup = (field: string, from = 'calls c') =>
      `SELECT id FROM (SELECT c.id FROM ${from} WHERE ${[field, ...predicates].join(' AND ')} ORDER BY c.created_at DESC,c.id DESC LIMIT 51)`
    const byCurrency = owner !== null && !unit
    // CROSS JOIN keeps the small lookup first, even after ANALYZE. Every call references
    // products, including delisted products, so an unknown slug can skip calls entirely.
    const selects = [
      lookup('c.id=?'),
      // Skip the terminal NULL and mark the unique probe as selective. With stale one-row
      // statistics SQLite can otherwise scan all calls once for each currency.
      byCurrency
        ? lookup(
            'units.unit IS NOT NULL AND unlikely(c.nonce=?) AND c.currency=units.unit',
            'units CROSS JOIN calls c',
          )
        : lookup('c.nonce=?'),
      byCurrency
        ? lookup('p.slug=? AND c.slug=p.slug', 'products p CROSS JOIN calls c')
        : lookup('c.slug=?'),
    ]
    if (owner === null)
      selects.push(lookup('c.user_id=?'), lookup('c.key_id IN (SELECT id FROM api_keys WHERE prefix=?)'))
    return {
      where: `WHERE c.id IN (${byCurrency ? orderCurrencies + ' ' : ''}${selects.join(' UNION ')})`,
      args: [...(byCurrency ? [owner, owner] : []), ...selects.flatMap(() => [query, ...args])],
    }
  }
  return { where: predicates.length ? 'WHERE ' + predicates.join(' AND ') : '', args }
}
