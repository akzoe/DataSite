import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

export async function reviewTestCredit(browser, origin, buyer, reviewer) {
  const signIn = async (user, width) => {
    const page = await browser.newPage({ viewport: { width, height: 880 }, locale: 'zh-CN' })
    page.setDefaultTimeout(15000)
    await page.goto(origin)
    assert.equal(new URL(page.url()).origin, origin)
    const by = (name, role = 'button') => page.getByRole(role, { name, exact: true }).first()
    const field = (name) => page.getByLabel(name, { exact: true })
    const visible = (name) => page.getByText(name, { exact: true }).first().waitFor()
    await by('Sign in').click()
    await field('Email').fill(user.email)
    await field('Sign-in key').fill(user.loginKey)
    await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click()
    await visible('API keys')
    return { page, by, field, visible }
  }
  const [b, a] = await Promise.all([signIn(buyer, 390), signIn(reviewer, 1360)])
  const receipt = 'QA-UI-' + randomUUID().toUpperCase()
  await b.by('Request test credits').click()
  await b.field('Amount · test credits').fill('0.03')
  const created = b.page.waitForResponse(
    (r) => r.url() === origin + '/api/me/payments' && r.request().method() === 'POST',
  )
  await b.by('Submit test credit request').click()
  const invoice = await (await created).json()
  assert.equal(invoice.currency, 'TST')
  assert.equal(invoice.state, 'pending')
  assert.equal(invoice.amount, 3)
  assert.match(invoice.id, /^[a-f0-9-]{36}$/)
  await b.visible(invoice.id)
  await b.visible('Pending')
  await a.by('Admin', 'link').click()
  const row = a.page.getByRole('row').filter({ hasText: invoice.id })
  await row.getByRole('button', { name: '发放测试点', exact: true }).click()
  await a.field('核实发放数量 · 测试点').fill('0.03')
  await a.field('测试流水号').fill(receipt)
  await a.page.getByRole('checkbox').check()
  await a.by('确认发放').click()
  await a.visible('测试点已发放。')
  await b.by('Refresh').click()
  await b.page.getByRole('row').filter({ hasText: invoice.id }).getByText('Credited').waitFor()
  await a.by('运营对账').click()
  await a.visible('账目一致')
  await Promise.all(
    [a, b].map(async (c) => {
      await c.by(c === a ? '退出登录' : 'Sign out').click()
      await c.by('Sign in').waitFor()
    }),
  )
  return invoice
}
