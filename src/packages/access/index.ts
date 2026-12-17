export const roles = { admin: '管理员', support: '客服', finance: '财务', catalog: '商品运营' }
export type Role = keyof typeof roles
export const sections = {
  ops: ['finance'],
  'ops/products': ['catalog'],
  'ops/reconcile': ['finance'],
  'ops/settings': [],
  'ops/inbox': ['support'],
  'ops/orders': ['support', 'finance'],
  'ops/metrics': ['catalog'],
  'ops/staff': [],
  'ops/customers': ['support', 'finance'],
  'ops/costs': ['finance'],
  'ops/audit': [],
  'ops/demand': [],
} satisfies Record<string, Role[]>
export function permitted(role: Role | null, path: string) {
  return !!role && (role === 'admin' || (sections as Record<string, Role[]>)[path]?.includes(role))
}

export function canAccessRoute(role: Role | null, path: string) {
  if (!role) return false
  if (role === 'admin') return true
  const root = path.split('/')[3]
  const routes: Record<string, string> = {
    history: 'orders',
    orders: 'orders',
    reviews: '',
    payments: '',
    reconcile: 'reconcile',
    recover: 'reconcile',
    directory: 'products',
    sources: 'products',
    products: 'products',
    trials: 'products',
    metrics: 'metrics',
    inbox: 'inbox',
    customers: 'customers',
    costs: 'costs',
  }

  return (
    !root ||
    (Object.hasOwn(routes, root) && permitted(role, routes[root] ? 'ops/' + routes[root] : 'ops'))
  )
}
