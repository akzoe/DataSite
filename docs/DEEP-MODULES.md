# DataSite 深模块索引

按原始清单编号列出 42 项行为的公开入口和回归用例。[包边界](../src/packages/README.md)由 `npm run lint:boundaries` 检查。`npm run verify` 同时检查类型、包测试和下表中的集成回归。完整验收还需设置 `DATASITE_FULL_DELAY=1`，见[运行与验收](CONTRACTS.md#运行与验收)。

| 编号 | 行为 | 入口 | 封装的规则 | 回归 |
| ---: | --- | --- | --- | --- |
| 1 | 在线重试 | [calls/client](../src/packages/calls/client.ts) | 编号只按账号和商品保存。未确认时复用，无法保存时拒发 | [browser](../tests/browser.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 2 | 结果保留 | [calls/retention](../src/packages/calls/retention.ts)、[orders/server](../src/packages/orders/server.ts) | 重放、详情、下载与清理共享 24 小时界限，订单归属单独检查 | [market](../tests/market.test.mjs)、[concurrency](../tests/concurrency.test.mjs) |
| 3 | 采集器输入 | [inputs/draft](../src/packages/inputs/draft.ts)、[inputs/index](../src/packages/inputs/index.ts) | 表单与 JSON 互转，客户端和服务端共用字段规则 | [market](../tests/market.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 4 | 订单受理 | [calls/server](../src/packages/calls/server.ts) | 同号先重放，条件写入冻结额度，竞争后重读 | [concurrency](../tests/concurrency.test.mjs)、[faults](../tests/faults.test.mjs)、[sponsorship](../tests/sponsorship.test.mjs) |
| 5 | 订单完成 | [calls/server](../src/packages/calls/server.ts) | 结算、超时释放和最终状态重读，120 秒冻结边界 | [faults](../tests/faults.test.mjs)、[delivery](../tests/delivery.test.mjs)、[concurrency](../tests/concurrency.test.mjs) |
| 6 | 调用回执 | [calls/receipt](../src/packages/calls/receipt.ts) | 区分处理中、退回、已扣、未受理与未知费用 | [journey](../tests/journey.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 7 | 采集器标识 | [operation/index](../src/packages/operation/index.ts) | 统一拆解来源、模式与站点 | [market](../tests/market.test.mjs)、[catalog](../tests/catalog.test.mjs) |
| 8 | 正式业务开关 | [money/server](../src/packages/money/server.ts) | 正式签发、消费、收款和批准受限，拒绝与暂停保留 | [commerce](../tests/commerce.test.mjs)、[concurrency](../tests/concurrency.test.mjs) |
| 9 | 运营授权 | [access/index](../src/packages/access/index.ts)、[operations/server](../src/packages/operations/server.ts) | 按角色筛选路由和运营视图 | [reports](../tests/reports.test.mjs)、[support](../tests/support.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 10 | 收款申请和审核 | [deposits/server](../src/packages/deposits/server.ts)、[deposits/client](../src/packages/deposits/client.ts)、[deposits/review.server](../src/packages/deposits/review.server.ts) | 重复申请、自审限制、流水冲突与原子入账 | [commerce](../tests/commerce.test.mjs)、[journal](../tests/journal.test.mjs)、[browser](../tests/browser.test.mjs) |
| 11 | 商城刷新 | [store/session](../src/packages/store/session.ts) | 按版本刷新，旧响应不能覆盖新页面 | [deep-modules](../tests/deep-modules.test.mjs)、[browser](../tests/browser.test.mjs) |
| 12 | 同站点和多报价 | [store/client](../src/packages/store/client.ts) | 站点归组，正式与试用各自保留路径 | [backoffice](../tests/backoffice.test.mjs)、[catalog](../tests/catalog.test.mjs) |
| 13 | 搜索与分页 | [store/search](../src/packages/store/search.ts) | 同义词匹配、分类过滤、站点分页与越界处理 | [journey](../tests/journey.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 14 | 导航与页面信息 | [navigation/index](../src/packages/navigation/index.ts)、[navigation/page](../src/packages/navigation/page.ts) | 旧 hash、直接链接、订单号、标题与规范地址 | [journey](../tests/journey.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 15 | 接口说明 | [inputs/client](../src/packages/inputs/client.ts) | 按需读取字段索引，处理缺项和重试 | [market](../tests/market.test.mjs)、[journey](../tests/journey.test.mjs) |
| 16 | 请求和示例 | [requests/wire](../src/packages/requests/wire.ts)、[requests/examples](../src/packages/requests/examples.ts) | 共用 GET 参数、POST 请求体及请求头约定 | [examples](../tests/examples.test.mjs)、[journey](../tests/journey.test.mjs) |
| 17 | 目录素材编译 | [catalog/compile.mjs](../src/packages/catalog/compile.mjs) | 先校验三份输出，再暂存替换，异常时恢复 | [deep-modules](../tests/deep-modules.test.mjs) |
| 18 | 版本发布 | [catalog/release.mjs](../src/packages/catalog/release.mjs) | 计划与激活分离，按指纹、序号和审核值切换 | [catalog](../tests/catalog.test.mjs) |
| 19 | 试用开关与额度 | [trials/client](../src/packages/trials/client.ts)、[trials/server](../src/packages/trials/server.ts) | 展示个人和全站余量，管理三层暂停，受理时复核 | [sponsorship](../tests/sponsorship.test.mjs)、[market](../tests/market.test.mjs) |
| 20 | 数据源和报价编辑 | [catalog/server](../src/packages/catalog/server.ts)、[catalog/client](../src/packages/catalog/client.ts) | 校验来源、授权与报价，隐藏来源凭据 | [commerce](../tests/commerce.test.mjs)、[upstream](../tests/upstream.test.mjs) |
| 21 | 外部任务 | [delivery/server](../src/packages/delivery/server.ts) | 来源预检与真实执行分离，轮询、限长和错误归一 | [delivery](../tests/delivery.test.mjs)、[upstream](../tests/upstream.test.mjs)、[market](../tests/market.test.mjs) |
| 22 | 公开来源交付 | [delivery/sources](../src/packages/delivery/sources.ts)、[delivery/feeds](../src/packages/delivery/feeds.ts) | 按完整地址识别，逐来源验证交付结构 | [delivery](../tests/delivery.test.mjs)、[feedback](../tests/feedback.test.mjs) |
| 23 | 登录和注册 | [identity/client](../src/packages/identity/client.ts)、[identity/server](../src/packages/identity/server.ts) | 注册准备、确认、登录与会话读取 | [commerce](../tests/commerce.test.mjs)、[browser](../tests/browser.test.mjs) |
| 24 | 恢复与轮换 | [identity/account.server](../src/packages/identity/account.server.ts)、[keys/server](../src/packages/keys/server.ts)、[identity/client](../src/packages/identity/client.ts) | 区分恢复和密钥轮换，约束确认期限 | [support](../tests/support.test.mjs)、[journey](../tests/journey.test.mjs) |
| 25 | 调用密钥 | [keys/server](../src/packages/keys/server.ts)、[keys/authenticate.server](../src/packages/keys/authenticate.server.ts) | 签发、撤销、鉴权及币种检查 | [support](../tests/support.test.mjs)、[concurrency](../tests/concurrency.test.mjs) |
| 26 | 邮箱与角色授予 | [staff/server](../src/packages/staff/server.ts)、[identity/account.server](../src/packages/identity/account.server.ts) | 邮箱验证与角色变更分开处理 | [reports](../tests/reports.test.mjs)、[support](../tests/support.test.mjs) |
| 27 | 客户暂停 | [access/server](../src/packages/access/server.ts) | 暂停、恢复与审计同批写入，旧订单可读 | [reports](../tests/reports.test.mjs) |
| 28 | 留言和工单 | [support/client](../src/packages/support/client.ts)、[support/server](../src/packages/support/server.ts) | 留言归属、加密、修订号和 90 天清理 | [support](../tests/support.test.mjs)、[browser](../tests/browser.test.mjs) |
| 29 | 金额 | [money/index](../src/packages/money/index.ts) | 美元售价支持千分位，充值按整美分核对 | [commerce](../tests/commerce.test.mjs)、[journal](../tests/journal.test.mjs) |
| 30 | 订单查询与翻页 | [orders/client](../src/packages/orders/client.ts)、[orders/query](../src/packages/orders/query.ts)、[pagination/server](../src/packages/pagination/server.ts)、[orders/server](../src/packages/orders/server.ts) | 按客户或运营视角翻页，游标不在视图内拆解 | [reports](../tests/reports.test.mjs)、[market](../tests/market.test.mjs) |
| 31 | 月结与下载 | [reporting/client](../src/packages/reporting/client.ts)、[reporting/server](../src/packages/reporting/server.ts) | 按 UTC 月、币种和分组查账并生成汇总 CSV | [backoffice](../tests/backoffice.test.mjs)、[reports](../tests/reports.test.mjs) |
| 32 | 成本与监控 | [reporting/server](../src/packages/reporting/server.ts)、[staff/server](../src/packages/staff/server.ts) | 区分未核成本、零成本、更正和首发统计 | [reports](../tests/reports.test.mjs)、[backoffice](../tests/backoffice.test.mjs) |
| 33 | 对账与结算导出 | [ledger/server](../src/packages/ledger/server.ts)、[ledger/credits.mjs](../src/packages/ledger/credits.mjs) | 差异分页与完整 UTC 日导出，保留独立复算 | [journal](../tests/journal.test.mjs)、[deep-modules](../tests/deep-modules.test.mjs) |
| 34 | 调查 | [demand/server](../src/packages/demand/server.ts)、[demand/report.mjs](../src/packages/demand/report.mjs) | 调查资格、窗口、撤回与去重汇总 | [feedback](../tests/feedback.test.mjs)、[backoffice](../tests/backoffice.test.mjs) |
| 35 | 审计 | [audit/server](../src/packages/audit/server.ts)、[audit/read.server](../src/packages/audit/read.server.ts) | 限定动作和变更字段，由原事务写入 | [reports](../tests/reports.test.mjs)、[faults](../tests/faults.test.mjs) |
| 36 | 线上操作适配 | [verification/target.mjs](../src/packages/verification/target.mjs)、[scripts/remote.mjs](../scripts/remote.mjs) | 分离目标常量和远程登录，异常时退出会话 | [deep-modules](../tests/deep-modules.test.mjs) |
| 37 | 发布核验 | [verification/release.mjs](../src/packages/verification/release.mjs) | 核验单版本全流量、资源字节和报价 | [deep-modules](../tests/deep-modules.test.mjs) |
| 38 | 跨环境验收 | [verification/transfer.mjs](../src/packages/verification/transfer.mjs) | 显式传入浏览器、目标与双会话身份 | [browser](../tests/browser.test.mjs) |
| 39 | 测试夹具 | [verification/market.mjs](../src/packages/verification/market.mjs) | 本地场景封装临时库、用户、上游与清理 | [browser](../tests/browser.test.mjs)、[faults](../tests/faults.test.mjs) |
| 40 | 迁移兼容性 | [verification/database.mjs](../src/packages/verification/database.mjs) | 按指定版本构造旧库，执行实际迁移 | [journal](../tests/journal.test.mjs)、[catalog](../tests/catalog.test.mjs)、[feedback](../tests/feedback.test.mjs) |
| 41 | 网络和错误适配 | [http/client](../src/packages/http/client.ts)、[presentation/messages](../src/packages/presentation/messages.ts)、[http/server](../src/packages/http/server.ts) | 传输、超时、限长与错误适配，业务类型归各包 | [upstream](../tests/upstream.test.mjs)、[examples](../tests/examples.test.mjs)、[browser](../tests/browser.test.mjs) |
| 42 | 敏感数据存取 | [vault/server](../src/packages/vault/server.ts) | 按用途和记录标识绑定密文，保留旧上下文 | [deep-modules](../tests/deep-modules.test.mjs)、[delivery](../tests/delivery.test.mjs) |

## 维护边界

**升级检查器时复查解析器。** 直接运行 dependency-cruiser 18.9.1 配合 TypeScript 7.0.2 会跳过 TSX。[检查脚本](../scripts/depcruise.mjs) 只在 lint 进程中使用 TypeScript 6.0.3。项目编译器仍是 7.0.2。移除适配前，先核对全部源文件和 `@/` 引用，再在副本的示例测试中加入 `import '../lib/impl'`。应命中 `tests-through-entrypoints`，恢复后通过。

数据库触发器、历史迁移和独立核账脚本保留各自的校验。浏览器只引用客户端与纯函数入口。通用控件、样式、静态文案和生成快照留在原目录。
