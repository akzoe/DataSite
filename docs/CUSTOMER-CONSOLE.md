# 客户后台

入口为 `/#dashboard`。[导航](../src/packages/navigation/index.ts) 同时供侧栏、移动端选择框、面包屑和登录后返回使用。前台为英语，管理员访问客户页也不例外。参考 SerpApi 登录后导航，按本站的调用和计费模型实现。下表只记录界面上可观察到的入口，不代表使用或复刻了第三方内部接口。

| 参考入口 | DataSite 路径（相对 `/#dashboard`） | 数据与操作 |
| --- | --- | --- |
| Your Account、API Key | 首页、`/keys` | `GET /api/me` 读取余额、额度、近期订单和密钥前缀。首页调用图按 UTC 七天聚合。密钥只在生成时展示一次，沿用创建、轮换、撤销流程。 |
| Your Searches、Playground | `/calls`、`/orders/:id`、`/playground` | 按需载入目录，选定 API 后进入已有调试页。只有显式提交才会发起调用。历史走本人订单分页，订单结果按原有期限取回。 |
| Absolute Numbers、Engines、Response Times、Success Rates、API Users | `/metrics`、`/engines`、`/timing`、`/success`、`/users` | `POST /api/me/metrics` 按日、API 或密钥汇总本人受理订单。起止日均含，最多 90 天。成功率与平均时间排除未完成订单。时间为受理至结算的秒数，含平台处理时间。点击 API 可定位订单查询。密钥不代表唯一自然人。 |
| Your Plan、Change Plan、Extra Credits | `/plan`、`/change-plan`、`/credits` | 会员积分（5,000 点 19.99 USD、25,000 点 99.99 USD、50,000 点 199.99 USD，30 天到期重置）、当前试用上限、超额价 0.005 USD/次与价格估算。购买先提交申请，付款经核对后激活积分。站内阈值通过 `POST /api/me/alerts` 设置，默认 90%。无自动订阅、邮件推送或自动续费。 |
| Billing information、Payment Methods、Invoices | `/billing`、`/methods`、`/invoices` | `GET/POST /api/me/billing` 读写加密账单资料或分页读取正式充值凭据。清空资料保留修订号，拒绝陈旧写入。已有收款开关决定入口。凭据不是税票，不采集卡号。 |
| 站内账务 | `/usage`、`/payments`、`/ledger` | 月结 CSV、充值申请记录、余额变动和订单详情，按原有账本对账。 |
| Edit Profile、Security | `/profile`、`/account` | `POST /api/me/profile` 仅更新显示名。邮箱验证、会话、一次性恢复密钥沿用原有接口。没有新增 MFA，注销走隐私申请。 |
| Team | `/team` | `GET/POST /api/me/team` 已验证邮箱可建队和站内邀请。邀请七天过期，每人至多加入一个团队。仅共享显示名与最近 30 天在组时间重叠的调用总数。团队所有者管理名册，不能代成员操作或查阅个人数据。 |

[页面回归](../tests/customer-console.test.mjs)覆盖登录与仪表盘导航，核对资料、提醒和账单保存后的持久化，以及试玩页检索不会创建订单；另有[指标](../tests/customer-metrics.test.mjs)、[账单](../tests/customer-billing.test.mjs)、[团队](../tests/customer-team.test.mjs)及[资料](../tests/edit-profile.test.mjs)接口测试。上线前按[发布手册](OPERATIONS.md#发布与回退)执行迁移。
