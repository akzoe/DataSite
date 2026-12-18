export const when = (t: number) =>
  new Date(t * 1000).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
export const str = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
export const stateName: Record<string, string> = {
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
