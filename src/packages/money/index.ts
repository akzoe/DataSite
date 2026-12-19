import { ui } from '../presentation/locale.ts'

export const currencies = ['HKD', 'USD', 'CNY', 'EUR', 'GBP', 'SGD'] as const
export const maxUnits = 10_000_000
export const validPayment = (units: number, unit: string) => unit !== 'USD' || units % 10 === 0
export const maxMicros = 10_000_000_000
export function parseCost(text: string) {
  const match = /^(0|[1-9]\d{0,4})(?:\.(\d{1,6}))?$/.exec(text.trim())
  const value = match ? Number(match[1]) * 1_000_000 + Number((match[2] ?? '').padEnd(6, '0')) : NaN
  if (!Number.isSafeInteger(value) || value > maxMicros)
    throw new Error('请输入 0 到 10000 USD，最多六位小数。')
  return value
}
export const costInput = (n: number | null) => (n === null ? '' : (n / 1_000_000).toFixed(6))

// USD API calls can cost fractions of a cent. Store only integer ledger units.
const precision = (currency: string) => (currency === 'USD' ? 3 : 2)
export const scale = (currency: string) => 10 ** precision(currency)
export const directoryOffer = { currency: 'USD', price: 5, unitsPerCurrency: scale('USD') } as const
export const membershipPlans = [
  { id: 'member_5000', name: 'Member 5000', points: 5000, price: 19990 },
  { id: 'member_25000', name: 'Member 25000', points: 25000, price: 99990 },
  { id: 'member_50000', name: 'Member 50000', points: 50000, price: 199990 },
] as const
export type MembershipPlan = (typeof membershipPlans)[number]
export const membershipPlan = (id: string) => membershipPlans.find((p) => p.id === id)
export const membershipDays = 30
export const pointsLabel = (n: number) => n.toLocaleString('en-US') + (Math.abs(n) === 1 ? ' point' : ' points')
export const cardPending = 'Airwallex 信用卡收款尚未开通。请勿付款或提交卡号、有效期或安全码。'
export const isCardPending = (instructions: string) => instructions.includes('信用卡收款尚未开通')

export function amount(n: number, currency: string) {
  const digits = precision(currency)
  return (
    (n / scale(currency)).toFixed(digits) +
    (currency === 'TST'
      ? ui(Math.abs(n) === scale(currency) ? ' test credit' : ' test credits', ' 测试点')
      : ' ' + currency)
  )
}

export function minor(value: string, currency: string, kind: 'price' | 'payment') {
  const match = /^(0|[1-9]\d{0,5})(?:\.(\d{1,3}))?$/.exec(value.trim())
  const digits = precision(currency)
  if (!match || (match[2]?.length ?? 0) > digits)
    throw new Error(
      ui(
        `Enter a positive number with up to ${digits} decimal places.`,
        '请输入正数，最多保留' + digits + '位小数。',
      ),
    )
  const n = Number(match[1]) * scale(currency) + Number((match[2] ?? '').padEnd(digits, '0'))
  if (n < 1 || n > maxUnits)
    throw new Error(
      ui(
        `Enter an amount greater than zero and no more than ${amount(maxUnits, currency)}.`,
        '金额必须大于零，且不能超过 ' + amount(maxUnits, currency) + '。',
      ),
    )
  if (kind === 'payment' && !validPayment(n, currency))
    throw new Error(ui(`USD top-ups must be in whole cents.`, '美元充值金额必须为整美分。'))
  return n
}

export const units = (currency?: string | null) => (currency ? ['TST', currency] : ['TST'])
export const currencyName = (v: string) => (v === 'TST' ? ui('Test credits', '测试点') : v)

export const usdCost = (micros: number) => costInput(micros) + ' USD'
