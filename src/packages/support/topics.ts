export const topics = ['接口与账号', '账单与计费', '隐私与数据请求', '版权与内容纠错', '其他'] as const

// Keep the original values for existing tickets and the operator inbox.
export const topicLabels: Record<(typeof topics)[number], string> = {
  接口与账号: 'APIs and accounts',
  账单与计费: 'Billing and charges',
  隐私与数据请求: 'Privacy and data requests',
  版权与内容纠错: 'Copyright and corrections',
  其他: 'Other',
}
