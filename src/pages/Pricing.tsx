import { useState } from 'react'
import { ArrowRight, Check, Calculator } from 'lucide-react'
import { directoryOffer, amount } from '../../shared/billing'
import { sponsorship } from '../../shared/sponsorship'
import { quotaInfo, type Actions } from '@/lib/market'

const usd = (requests: number) =>
  ((requests * directoryOffer.price) / directoryOffer.unitsPerCurrency).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  })

export function Pricing({ quota, profile, start }: Actions) {
  const [requests, setRequests] = useState(10000)
  const trial = quotaInfo({ profile, quota })
  const plans = [
    {
      name: '免费试用',
      price: '$0',
      unit: '无需信用卡',
      details: [trial.summary, `成功扣 ${amount(sponsorship.points, 'TST')}`, '失败退点，已用次数不退'],
      action: trial.exhausted ? '浏览公开数据' : profile ? '浏览试用接口' : '注册试用',
      href: trial.exhausted ? '#catalog/public' : profile ? '#catalog' : null,
    },
    {
      name: '按量计费',
      price: '$' + usd(1000),
      unit: '每 1,000 次成功调用',
      details: [
        amount(directoryOffer.price, 'USD') + ' / 次',
        '逐次结算，无需凑满千次',
        '同编号重试不重复计费',
      ],
      action: '估算费用',
      href: null,
    },
    {
      name: '包月套餐',
      price: '咨询包月',
      unit: '按月用量选档',
      details: ['提供预计月调用次数', '列出主要接口与使用频率'],
      action: '咨询包月',
      href: '#contact?plan=月付&volume=' + requests,
    },
    {
      name: '企业方案',
      price: '询价',
      unit: '按需求沟通',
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
          搜索与采集器共享试用次数。按量价格供估算，当前仅开放试用。
        </p>
      </div>
      <div className="vbg-custom-plans grid sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan, i) => (
          <article key={plan.name} className="flex min-w-0 flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium">{plan.name}</h2>
              <span className="text-xs text-muted">
                {i === 0 ? (trial.exhausted ? '次数已用完' : '试用中') : i === 1 ? '费用估算' : '可咨询'}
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
          每月成功调用次数 · {requests.toLocaleString('en-US')}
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
        平台试用全站累计上限 {sponsorship.total.toLocaleString('en-US')} 次
        {quota && '，剩余 ' + Math.max(0, quota.total - quota.used).toLocaleString('en-US') + ' 次'}
        。次数不按月重置。原有地震、人口和气象接口只扣各自的测试点，不占此额度。
      </p>
    </section>
  )
}
