import { isAdminPage, ui } from './locale'
export { isAdminPage, ui }

export const when = (t: number) =>
  new Date(t * 1000).toLocaleString(ui('en-US', 'zh-CN'), {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: !isAdminPage(),
  })
export const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
const adminStates: Record<string, string> = {
  approved: '已入账',
  rejected: '已驳回',
  pending: '待审核',
  reserved: '已冻结',
  released: '已退回',
  succeeded: '成功',
  hold: '冻结',
  capture: '扣款',
  credit: '入账',
  release: '退回',
}
const customerStates: Record<string, string> = {
  approved: 'Credited',
  rejected: 'Rejected',
  pending: 'Pending',
  reserved: 'On hold',
  released: 'Refunded',
  succeeded: 'Succeeded',
  hold: 'Hold',
  capture: 'Charge',
  credit: 'Credit',
  release: 'Release',
}
export const stateName = (state: string) =>
  (isAdminPage() ? adminStates : customerStates)[state] ?? state
