import { quotaInfo } from '@/packages/trials/client'
import { useState } from 'react'
import { ArrowRight, Check, Calculator } from 'lucide-react'
import { directoryOffer, amount } from '../packages/money/index'
import { sponsorship } from '../packages/trials/index'
import { type Actions } from '@/packages/store/client'

const usd = (requests: number) =>
  ((requests * directoryOffer.price) / directoryOffer.unitsPerCurrency).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  })

export function Pricing({ quota, profile, start, paymentsOpen }: Actions & { paymentsOpen: boolean }) {
  const [requests, setRequests] = useState(10000)
  const trial = quotaInfo({ profile, quota })
  const plans = [
    {
      name: '免费试用',
      price: '$0',
      unit: '无需信用卡',
      details: [
        trial.summary,
        `成功扣 ${amount(sponsorship.points, 'TST')}`,
        '每笔订单占 1 次，失败只退测试点',
      ],
      action: trial.exhausted ? '浏览公开数据' : profile ? '浏览试用接口' : '注册试用',
      href: trial.exhausted ? '#catalog/public' : profile ? '#catalog' : null,
    },
    {
      name: '按量计费',
      price: '$' + usd(1000),
      unit: '每 1,000 次成功调用',
      details: [
        amount(directoryOffer.price, 'USD') + ' / 次',
        '不足千次按实际次数计算',
        '重取原订单结果不另计费',
      ],
      action: '估算费用',
      href: null,
    },
    {
      name: '包月套餐',
      price: '询价',
      unit: '按预计月用量咨询',
      details: ['列出所需接口和预计调用次数', '说明高峰时段与调用频率'],
      action: '咨询包月',
      href: '#contact?plan=月付&volume=' + requests,
    },
    {
      name: '企业方案',
      price: '询价',
      unit: '按数据需求咨询',
      details: ['说明所需接口和数据范围', '提供预计月调用量', '留下可接收回复的邮箱'],
      action: '联系我们',
      href: '#contact?plan=企业&volume=' + requests,
    },
  ]
  return (
    <section className="space-y-8">
      <div>
        <h1 className="vbg-custom-title">价格与套餐</h1>
        <p className="mt-3 text-base text-muted">
          {!paymentsOpen && '目前仅开放免费试用。'}以下价格用于估算搜索与采集费用。
        </p>
      </div>
      <div className="vbg-custom-plans grid sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan, i) => (
          <article key={plan.name} className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium">{plan.name}</h2>
              <span className="text-xs text-muted">
                {i === 0 ? (trial.exhausted ? '次数已用完' : '可试用') : i === 1 ? '参考价' : '可咨询'}
              </span>
            </div>
            <p className="mt-8 text-[2rem] leading-10 font-medium tracking-tight">{plan.price}</p>
            <p className="mt-1 text-sm text-muted">{plan.unit}</p>
            <ul className="my-6 grow space-y-3 text-sm leading-5">
              {plan.details.map((detail) => (
                <li key={detail} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-4 shrink-0 text-muted" />
                  {detail}
                </li>
              ))}
            </ul>
            {i === 1 ? (
              <button
                className="btn btn-outline"
                onClick={() => document.getElementById('volume')?.focus()}
              >
                {plan.action}
                <Calculator />
              </button>
            ) : plan.href ? (
              <a className={i === 0 ? 'btn btn-primary' : 'btn btn-outline'} href={plan.href}>
                {plan.action}
                <ArrowRight />
              </a>
            ) : (
              <button className="btn btn-primary" onClick={start}>
                {plan.action}
                <ArrowRight />
              </button>
            )}
          </article>
        ))}
      </div>
      <section className="py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-medium">按量费用估算</h2>
          <output
            htmlFor="volume"
            className="text-[2rem] leading-10 font-medium tracking-tight tabular-nums"
          >
            ${usd(requests)} <span className="text-sm font-normal">USD / 月</span>
          </output>
        </div>
        <label className="mt-5 block text-sm" htmlFor="volume">
          每月成功调用次数 · {requests.toLocaleString('zh-CN')}
        </label>
        <input
          id="volume"
          className="mt-2 h-6 w-full cursor-pointer accent-current"
          type="range"
          min="0"
          max="1000000"
          step="1000"
          value={requests}
          onChange={(e) => setRequests(Number(e.target.value))}
        />
        <div className="flex justify-between text-xs text-muted">
          <span>0</span>
          <span>1,000,000 次</span>
        </div>
      </section>
      <p className="guide">
        搜索与采集器共用全站 {quota.total.toLocaleString('zh-CN')} 次试用机会，剩余{' '}
        {trial.shared.toLocaleString('zh-CN')}{' '}
        次。试用次数不按月重置。地震、人口和气象预警接口只扣测试点，不占试用次数。
      </p>
    </section>
  )
}
