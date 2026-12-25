import { isAdminPage, ui } from './locale'
export { isAdminPage, ui }

const dateFormats = new Map<string, Intl.DateTimeFormat>()

export function when(t: number) {
  const date = new Date(t * 1000)
  if (Number.isNaN(date.getTime())) return date.toLocaleString()

  const locale = ui('en-US', 'zh-CN')
  let format = dateFormats.get(locale)
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: locale === 'en-US',
    })
    // A formatter captures the local time zone. Share it only across synchronous rows.
    if (!dateFormats.size) queueMicrotask(() => dateFormats.clear())
    dateFormats.set(locale, format)
  }
  return format.format(date)
}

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
