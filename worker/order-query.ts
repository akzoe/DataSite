type PageKey = { time: number; id: string }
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
    const filters = ['c.id=?', 'c.nonce=?', 'c.slug=?']
    if (owner === null)
      filters.push('c.user_id=?', 'c.key_id IN (SELECT id FROM api_keys WHERE prefix=?)')
    const selects = filters.map(
      (field) =>
        `SELECT id FROM (SELECT c.id FROM calls c WHERE ${[field, ...predicates].join(' AND ')} ORDER BY c.created_at DESC,c.id DESC LIMIT 51)`,
    )
    return {
      where: 'WHERE c.id IN (' + selects.join(' UNION ') + ')',
      args: filters.flatMap(() => [query, ...args]),
    }
  }
  return { where: predicates.length ? 'WHERE ' + predicates.join(' AND ') : '', args }
}
