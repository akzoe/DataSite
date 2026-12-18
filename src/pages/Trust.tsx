import { submitTicket } from '@/packages/support/client'
import { useState } from 'react'
import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { topics } from '../packages/support/topics'
import { Field, Form } from '@/components/shared'
import { str } from '@/packages/presentation/index'

export const pages = [
  {
    id: 'about',
    title: '关于我们',
    name: 'About',
    intro: 'DataSite 是面向开发者的数据商城。你可以按网站查找接口，在线调试，再将查询代码接入应用。',
    sections: [
      [
        '按网站查找数据',
        '输入网站名称、域名或接口路径，选择要查询的数据和采集方式。接口页列出所需参数、数据来源和单价。标有「仅展示」的接口暂不接受调用。',
      ],
      [
        '调试并接入 API',
        '填写参数后，选择 GET 或 POST，复制 cURL、Python 或 JavaScript 示例。同一把 API 密钥可以调用计价单位相同的多个接口。',
      ],
      [
        '核对每次调用',
        '在控制台查看订单状态、冻结额和实扣金额。网络中断后，先查订单，再用原密钥、接口、参数和请求编号重试。成功后 24 小时内可取回结果。',
      ],
      [
        '数据来自哪里',
        'DataSite 向对应的数据源发起查询，检查返回格式后交付结果。除搜索和网页采集外，还提供地震、人口和气象预警等公开数据。各来源的统计口径和更新时间见原始资料。',
      ],
    ],
  },
  {
    id: 'privacy',
    title: '隐私政策',
    name: 'Privacy Policy',
    intro: 'DataSite 负责本网站及 API 服务中的个人信息处理。浏览公开目录和阅读文档无需注册。',
    sections: [
      [
        '账号与登录',
        '创建账号需要显示名称和邮箱。DataSite 使用登录密钥的校验值验证身份，并记录会话标识和过期时间。服务可能处理 IP 地址及浏览器信息，用于会话管理、限制请求频率和排查故障。注册后可申请邮箱验证，管理员向注册邮箱发送验证码。账号恢复使用单独的恢复密钥，系统仅保存恢复密钥的摘要。',
      ],
      [
        '调用与账务',
        'DataSite 保存 API 密钥的名称、前缀、摘要和状态，以及请求编号、请求指纹、接口、时间、订单状态和扣费记录，用于鉴权、防止重复计费和对账。充值申请还会涉及金额、币种、审核记录及交易参考号。请勿在请求编号中填写个人信息。',
      ],
      [
        '处理与共享',
        'DataSite 使用 Cloudflare 提供网络、计算和数据库服务。调用接口时，相关查询参数可能发送至对应的第三方数据服务，处理地点可能在你所在地区以外。GET 参数会出现在网址中。请仅提交有权使用且完成查询所需的数据。',
      ],
      [
        '留言与自愿反馈',
        '为核查和回复留言，DataSite 保存回复邮箱、主题、留言内容、编号及提交时间。从订单页提交的留言还会关联订单号。在 30 天需求调查期内，本站按已登录账号记录首次搜索目录、首次查看公开数据或搜索与采集接口的时间，调查记录不含搜索词。DataSite 汇总测试密钥的创建情况，并按产品类别统计调用情况，调查结项后清理账号级浏览记录。参与试用调查时会记录账号、问卷打开情况以及提交的选择。调查开放期间可在控制台修改或撤回选择。',
      ],
      [
        '保存期限',
        '成功调用的结果加密保存，可在成功后 24 小时内重取。到期结果和过期会话由后台分批清理。联系留言在提交满 90 天后进入清理队列。账号、调用记录、账务、审核与调查记录不随结果到期清除，目前未设置统一自动删除期限。',
      ],
      [
        '你的选择',
        '你可以退出登录、撤销 API 密钥，或通过联系表单提出查阅、更正、删除或限制处理等请求。请说明涉及的账号和请求范围。DataSite 可能需要先核实身份，并根据适用要求和对账需要保留部分记录。如有异议，你也可以向所在地有管辖权的数据保护机构投诉。',
      ],
    ],
  },
  {
    id: 'terms',
    title: '服务条款',
    name: 'Terms of Service',
    intro:
      '本条款适用于你使用 DataSite 网站、控制台及 API 的行为。服务提供方为 DataSite。请在注册或发起请求前阅读。',
    sections: [
      [
        '服务范围',
        '目录标明各接口的开放状态。浏览接口详情和复制示例代码不产生调用费用。标有「仅展示」的接口价格仅供参考。数据源变更、维护及请求限制可能影响调用。',
      ],
      [
        '账号与密钥',
        '请妥善保存登录密钥和 API 密钥，不要将其公开或嵌入客户端代码。请在控制台提前生成并单独保存一次性恢复密钥。邮箱验证码仅用于验证邮箱归属。发现 API 密钥泄露时，请立即在控制台撤销并检查调用记录。',
      ],
      [
        '使用边界',
        '你应有权提交输入并使用查询结果，遵守适用法律及对应数据源的使用条件。不得绕过访问限制、干扰服务、盗用他人凭据或利用接口侵害隐私和知识产权。',
      ],
      [
        '价格与结算',
        '调用前请核对单价、币种和可用余额。DataSite 受理请求时冻结相应金额，成功保存结果后扣费，失败后解冻。测试点不具现金价值，不能提现。搜索与采集器共用试用次数，每笔已受理的试用订单占用 1 次，失败不退还次数。对账单有疑问时，请提供订单编号。',
      ],
      [
        '重试与结果',
        '每次新查询请使用新的请求编号。重试时保持接口、密钥、参数和请求编号一致。成功后 24 小时内可取回原结果，过期后用原编号重试不会返回数据或再次扣费。',
      ],
      [
        '数据和责任范围',
        '格式检查不能保证第三方内容准确、完整或实时。请自行核实重要信息，涉及人身安全的预警应以主管机关发布为准。各方按适用法律承担责任，本条款不限制依法不可排除的权利。',
      ],
    ],
  },
  {
    id: 'cookies',
    title: 'Cookie 政策',
    name: 'Cookie Policy',
    intro:
      'DataSite 使用 Cookie 维持登录，并在当前标签页暂存待确认的请求编号，方便中断后重试。浏览公开目录无需登录。',
    sections: [
      [
        '登录 Cookie',
        '注册或登录成功后，生产网站通过 HTTPS 设置 __Secure-datasite.session_token，用于识别登录会话。它使用 Secure、HttpOnly 和 SameSite=Lax 属性。会话有效期为 24 小时，不会因持续访问自动续期。退出登录会结束当前会话。',
      ],
      [
        '标签页中的请求编号',
        '在线试用时，DataSite 使用 sessionStorage 按账号与接口暂存待确认的请求编号，以便刷新后重试。此项不保存 API 密钥或查询参数。关闭标签页或清除站点数据可能导致编号丢失，重试前请先核对订单。',
      ],
      [
        '管理与清除',
        '可以在浏览器的隐私设置中删除或阻止站点 Cookie。阻止 Cookie 会影响登录和控制台功能。禁用会话存储时，可参考开发文档，从自己的服务端调用 API。清除浏览器数据不会删除服务器上的订单。',
      ],
      [
        '统计与广告',
        'DataSite 当前没有在页面中接入广告追踪或第三方分析脚本。基础设施服务仍可能处理运行日志和访问数据。',
      ],
    ],
  },
  {
    id: 'copyright',
    title: '版权声明',
    name: 'Copyright',
    intro: 'DataSite 对本站自行创作的页面内容和接口文档保留相应权利。',
    sections: [
      [
        '第三方内容',
        '数据、商标、软件和引用资料的权利归各自权利人。目录使用产品或网站名称描述数据范围，不表示相关机构认可或推荐 DataSite。',
      ],
      [
        '引用与再利用',
        '使用数据前，请查看接口详情的来源署名、原始资料和许可条件。按适用许可保留署名及必要说明。获得接口访问权限不代表获得对第三方内容的所有权或任意再分发权。',
      ],
      [
        '版权申诉和纠错',
        '请通过联系表单选择「版权与内容纠错」，提供页面地址或产品标识、涉及的内容、权利依据或错误说明，以及希望采取的措施。代他人提交时请说明授权关系。请勿直接提交身份证件或未经遮盖的敏感材料。',
      ],
    ],
  },
  {
    id: 'contact',
    title: '联系我们',
    name: 'Contact',
    intro:
      '如需咨询接口、核对账单、提交隐私请求或版权申诉，请留下可接收回复的邮箱。普通留言无需登录，关联订单时请登录下单账号。',
    sections: [],
  },
]

function Contact() {
  const params = new URLSearchParams(location.hash.split('?')[1])
  const given = params.get('order')
  const order = given && /^[0-9a-f-]{36}$/.test(given) ? given : undefined
  const plan = params.get('plan')
  const volume = Number(params.get('volume'))
  const intro = order
    ? '订单编号 ' + order + '\n'
    : (plan === '月付' || plan === '企业') &&
        Number.isSafeInteger(volume) &&
        volume >= 0 &&
        volume <= 1000000
      ? '咨询' +
        (plan === '月付' ? '包月' : '企业') +
        '方案，预计每月成功调用 ' +
        volume.toLocaleString('en-US') +
        ' 次。\n'
      : ''
  const [receipt, setReceipt] = useState('')
  if (receipt)
    return (
      <div role="status" className="space-y-3 rounded-lg bg-subtle p-5 text-ink">
        <p className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="size-5" />
          留言已提交给 DataSite
        </p>
        <p className="text-sm">后续联系时，请提供以下留言编号。</p>
        <code className="block break-all text-sm">{receipt}</code>
        <button className="btn btn-outline" onClick={() => setReceipt('')}>
          提交另一条留言
        </button>
      </div>
    )
  return (
    <Form
      caption="提交留言"
      submit={async (form) => {
        const { id } = await submitTicket({
          orderId: order,
          email: str(form, 'email'),
          topic: str(form, 'topic'),
          message: str(form, 'message'),
        })
        setReceipt(id)
      }}
    >
      <Field title="主题">
        <select name="topic" defaultValue={intro ? topics[1] : topics[0]}>
          {topics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </Field>
      <Field title="回复邮箱" type="email" autoComplete="email" name="email" maxLength={200} />
      <Field title="留言内容" hint="请勿填写登录密钥、API 密钥、银行卡信息或证件号码。">
        <textarea
          name="message"
          defaultValue={intro}
          rows={5}
          required
          maxLength={1500}
          placeholder="请说明遇到的问题、接口名称或页面地址。查询账单时请附订单号。"
        />
      </Field>
      <p className="guide">
        DataSite 使用以上信息处理和回复留言。查看
        <a href="#privacy" className="underline">
          隐私政策
        </a>
        。
      </p>
    </Form>
  )
}

export function Trust({ page }: { page: (typeof pages)[number] }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-8 md:grid-cols-[13rem_1fr] lg:gap-14">
      <nav aria-label="信任中心" className="hidden self-start md:sticky md:top-6 md:grid md:gap-1">
        <p className="mb-3 px-3 text-xs font-medium text-muted">DataSite · 信任中心</p>
        {pages.map((p) => (
          <a
            key={p.id}
            href={'#' + p.id}
            aria-current={page === p ? 'page' : undefined}
            className="rounded-lg px-3 py-2.5 text-sm text-muted hover:bg-subtle aria-[current=page]:bg-subtle aria-[current=page]:font-medium aria-[current=page]:text-ink"
          >
            {p.title}
          </a>
        ))}
      </nav>
      <article className="min-w-0 space-y-8 wrap-anywhere">
        <header className="space-y-3 border-b pb-6">
          <p lang="en" className="text-sm text-muted">
            {page.name}
          </p>
          <h1 className="vbg-custom-title">{page.title}</h1>
          {page.sections.length > 0 && (
            <p className="text-xs text-muted">DataSite · 更新于 2026 年 12 月 18 日</p>
          )}
          <p className="pt-2 leading-7 text-ink">{page.intro}</p>
        </header>
        {page.sections.map(([title, content]) => (
          <section key={title}>
            <h2 className="mb-2 text-xl font-medium">{title}</h2>
            <p className="text-base leading-7 text-ink">{content}</p>
          </section>
        ))}
        {page.id === 'contact' ? (
          <Contact />
        ) : (
          <div className="flex flex-wrap gap-5 border-t pt-5 text-sm font-medium text-ink">
            <a href="#contact" className="inline-flex items-center gap-1 hover:underline">
              联系 DataSite <ArrowRight className="size-4" />
            </a>
            <a href={page.id === 'cookies' ? '#privacy' : '#catalog'} className="hover:underline">
              {page.id === 'cookies' ? '隐私政策' : '浏览全部商品'}
            </a>
          </div>
        )}
      </article>
    </div>
  )
}
