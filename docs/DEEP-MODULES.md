# DataSite 深模块机会清单

**先做调用重试、结果保留、采集器输入。** 这三处都要求多个调用方记住同一规则，且可通过公开接口验证。这里的 42 项是行为切分建议，可以共用一个包的多个入口。仅示例包已落地。现有业务尚未迁移。

## 范围和证据

基线为 `3cba5cf` 加工作区已有的交付测试变更。按仓库清单逐一核对原有 82 个 TS、TSX、MJS 文件，包含两个根配置。另核对 [14 个迁移](../migrations/)、公开目录、输入和输出快照的读写点。以下为依赖图中去重的仓内代码文件对，行引用列。

| 从哪里引用 | 文件数 | 前端 | Worker | 共享 | 脚本 | 测试 |
| ---------- | -----: | ---: | -----: | ---: | ---: | ---: |
| src        |     22 |   78 |      0 |   14 |    0 |    0 |
| worker     |     16 |    0 |     32 |   11 |    0 |    0 |
| shared     |      6 |    0 |      0 |    0 |    0 |    0 |
| scripts    |     18 |    0 |      2 |    5 |   17 |    1 |
| tests      |     18 |    1 |      1 |    5 |    9 |   16 |
| 根配置     |      2 |    0 |      0 |    0 |    0 |    0 |

共 192 条，含 3 条动态引用和 3 条纯类型引用。直接引用方最多的文件有 [api.ts](../src/lib/api.ts) 18 个、[shared.tsx](../src/components/shared.tsx) 和 [fixture.mjs](../tests/fixture.mjs) 各 15 个、[common.ts](../worker/common.ts) 和 [remote.mjs](../scripts/remote.mjs) 各 12 个。这些数字帮助查找调用方。排序依据是误扣、越权、丢失结果和改动扩散的风险。

复查用 `npm run --silent lint:boundaries -- -T json`，按 `modules[].source` 和 `dependencies[].resolved` 核对。新增工具、示例、依赖包、内建库和静态资源不计入上表。SQL、HTTP、存储键和文件读写要沿[运行路径](OPERATIONS.md)另查。图不能证明生产状态或耗时。下文的函数名表示**建议接口**。测试名对应 [tests](../tests/) 下的同名 `.test.mjs`，标有“补”的场景还需增加断言。

**升级检查器时复查解析器。** 直接运行 dependency-cruiser 18.9.1 配合 TypeScript 7.0.2 会跳过 TSX。[检查脚本](../scripts/depcruise.mjs) 只在 lint 进程中使用 TypeScript 6.0.3。项目编译器仍是 7.0.2。移除适配前，先核对全部源文件和 `@/` 引用，再在副本的示例测试中加入 `import '../lib/impl'`。应命中 `tests-through-entrypoints`，恢复后通过。

## 优先拆出的行为

1. **在线重试**　[Console.submit](../src/components/Console.tsx) 自己记编号、判定终态并清理存储，[api](../src/lib/api.ts) 另管超时和回放头。用 `submitCall(input)` 返回结果、费用和能否原号重试。隐藏账号与商品隔离、存储失败、429 和回执不明。用 browser 的丢响应、刷新、限流用例，补存储不可写时零请求。
2. **结果保留**　[gateway](../worker/gateway.ts) 的重放与清理、[history](../worker/history.ts) 的详情与下载、[核验脚本](../scripts/check-delivery.mjs) 分别判断保留期。用 `readReceipt(owner, id)` 和 `pruneExpired()` 统一到期点，保留原扣款与客户归属限制。脚本独立核验。用 concurrency、market 查过期前后及清理前后。
3. **采集器输入**　[Workspace](../src/pages/Workspace.tsx) 切换表单与 JSON，[contract](../src/lib/contract.ts) 转类型，[parameters](../shared/parameters.ts) 和网关校验。用 `prepareInput(operation, draft)` 返回规范值或字段错误。隐藏嵌套网址、类型和必填规则，服务端仍独立执行校验。用 market、examples、journey，补表单与 JSON 往返。
4. **订单受理**　`consume` 处理授权、同号重放、余额和并发额度。用 `reserveCall(command)` 返回已有回执、拒绝原因或已冻结订单。保留单次条件写入与冲突后重读。切勿先查余额再无条件插入。用 concurrency、faults、sponsorship 和 [0003](../migrations/0003_billing.sql)。
5. **订单完成**　`consume`、`recover`、[scheduled](../worker/index.ts) 和运营释放共享状态机。用 `finishCall(id, outcome)`、`releaseExpired(actor)` 隐藏加密、超时竞争、审计与最终状态重读。冻结与结算共用一个包。用 faults、delivery、concurrency，保留 121 秒实等场景。
6. **调用回执**　`gateway.reply`、`index.onError`、`ServerError`、Console 和 Orders 各自解释错误。用 `interpretReceipt(status, body, headers)` 区分未受理、处理中、已退回、已扣款和未知。未知费用不能显示为零。用 upstream、browser、journey，补缺响应头和非 JSON。
7. **采集器标识**　[market](../src/lib/market.ts)、[navigation](../src/lib/navigation.ts)、[sponsorship](../shared/sponsorship.ts)、parameters、[上游适配](../worker/brightdata.ts)、compile-contracts、sponsor、check-public 都涉及目录标识。用 `parseOperation(id)` 返回种类、模式和目标站点，保留旧路径及分类兼容。用 market、catalog，另对照 [0010](../migrations/0010_market_access.sql) 的站点暂停目标。
8. **正式业务开关**　配置、`requireEnabled`、customer、operations 和 gateway 需要区分签发、下单、申请和旧款审核。用 `checkCapability(action, state)` 返回允许或拒绝原因。保留数据库写入时复核。用 commerce、concurrency 复测旧设置回退，见 `277464d` 和 `4f4c0bb`。
9. **运营授权**　[roles](../shared/roles.ts)、[operatorOnly](../worker/auth.ts)、[运营首页](../worker/operations.ts) 分别管菜单、路由和字段。用 `can(role, action)` 和 `loadOperatorView(actor)` 收拢权限与可见数据。用 support、reports，补全每个角色直访和敏感字段缺席检查。
10. **收款申请和审核**　[Dashboard](../src/pages/Dashboard.tsx)、[customer](../worker/customer.ts)、[Operations](../src/pages/Operations.tsx) 和 operations 共管申请号、说明、实收与流水。用 `requestDeposit`、`reviewDeposit` 隐藏重复提交、自审限制、流水竞争和原子入账。用 commerce、browser、journal、faults。

## 商城、目录和调用

11. **商城刷新**　[App.refresh](../src/main.tsx) 和 `loadMarket` 分管版本、目录缓存、账号和过时响应。用 `loadStorefront(route)` 暴露最新页面所需状态。用 browser，补慢旧请求晚于新请求及目录首次失败。
12. **同站点和多报价**　`catalog`、`marketplace`、Catalog 和 Workspace 都理解清单、正式与试用路径。用 `resolveOffer(path)` 和 `offersForSite(site)` 返回可选项、当前项与暂停原因。用 backoffice、catalog 保留同操作双路径和历史链接。
13. **搜索与分页**　[Catalog](../src/pages/Catalog.tsx) 的 `matches`、`jump` 与 market 的别名、分组相关。用 `searchMarket(query, filters, page)` 返回命中、直达目标和有效页码。用 journey，补精确 ID、同义词和越界页。
14. **导航与页面信息**　navigation、App 和 Catalog 拼装地址、标题、回退链接。用 `parseRoute`、`linkFor` 保留路径与旧 hash 两种入口。补畸形编码、订单 ID、浏览器前后退和直接刷新。
15. **接口说明**　`reference`、`contract` 与 Workspace 的加载、参数说明和响应示例一起变化。用 `describeOperation(id)` 隐藏[字段索引](../src/lib/output-fields.json)、缺字段回退与延迟加载。用 market、journey，补快照缺项和重试。
16. **请求和示例**　[requestExample](../src/lib/examples.ts)、Console、[脚本客户端](../scripts/client.mjs) 都构造请求。用 `buildRequest(method, operation, value)` 统一 URL、JSON 和请求头语义，保留各语言转义与密钥占位符。用 examples 独立执行三种语言，勿让测试用同一实现生成预期。
17. **目录素材编译**　[refresh-catalog](../scripts/refresh-catalog.mjs)、[compile-contracts](../scripts/compile-contracts.mjs) 与 sponsor 依赖一致的输入。用 `compileCatalog(snapshot)` 先生成并核对 [directory](../public/directory.json)、[inputs](../shared/inputs.json) 和输出三件套，再替换文件。补重复生成、重复 ID、读取失败保留旧结果。
18. **版本发布**　[sponsor](../scripts/sponsor.mjs) 同时在导入时读文件、算指纹、分批写入和切换。把纯 `planRelease(current, next)` 与 `applyRelease(plan, approval)` 分开。隐藏批次、续写与序号竞争，保留 [0013](../migrations/0013_catalog.sql) 快照。用 catalog 测改名、移除、暂停和回退。
19. **试用开关与额度**　[TrialControls](../src/components/TrialControls.tsx)、`quotaInfo`、operations、customer 和 gateway 分别描述可用性。用 `trialAccess(account, offer)` 返回限制来源与余量。展示可缓存，下单仍原子检查。用 sponsorship、market，覆盖三层暂停与失败占次。
20. **数据源和报价编辑**　Operations 的 Management、DirectorySources 与 operations 的来源校验、建品和发布混在一起。用 `createSource`、`publishOffer` 隐藏固定地址、方法、凭据与授权要求。用 commerce、upstream，补过时表单和凭据不回显。
21. **外部任务**　`prepareBright` 已隐藏提交与轮询。让 `prepareDelivery(source, input)` 同时承接普通来源的预检，再提供一次执行入口。保留冻结前不发请求、任务号归属、首发时间、大小上限与稳定错误。用 upstream、market、delivery。不要为每种引擎建包。
22. **公开来源交付**　[feeds](../shared/feeds.ts)、[delivery](../worker/delivery.ts)、[0006](../migrations/0006_trial_window.sql) 与说明页绑定完整地址。用 `identifyFeed`、`validateDelivery` 隐藏来源身份和结构检查。用 delivery、feedback 检查通用来源、空事件、零预警和震级临界值，保留独立样本。

## 账号、财务与运营

23. **登录和注册**　App、auth、[schema](../worker/schema.ts) 共管准备、确认和会话。用 `beginRegistration`、`confirmRegistration`、`currentMember` 隐藏签名和登录适配，保留旧单步入口。用 commerce、browser 查确认前后中断。
24. **恢复与轮换**　[Account](../src/components/Account.tsx) 和 [account](../worker/account.ts) 都要记住准备、确认和失效顺序。用按动作区分的 `prepareChange`、`confirmChange` 隐藏时限和一次性凭据。用 support、journey 区分恢复登录和轮换调用密钥。
25. **调用密钥**　Dashboard、customer、account 和 gateway 分管签发、撤销、轮换和鉴权。用 `issueKey`、`revokeKey`、`authenticateCall` 隐藏摘要、币种、数量与撤销状态。用 commerce、support、concurrency。
26. **邮箱与角色授予**　[staff](../worker/staff.ts)、account 和 [Support](../src/components/Support.tsx) 分管申请、发码、确认和角色。用 `verifyMailbox`、`assignRole` 隐藏过期、暂停和本人限制。用 support、reports，保留邮箱验证与账号恢复的区别。
27. **客户暂停**　[reports](../worker/reports.ts)、staff、gateway 和 [Reports](../src/components/Reports.tsx) 共享限制状态。用 `setRestriction(actor, customer, reason)` 封装权限和审计。用 reports 验证日志失败回滚、旧订单可取。
28. **留言和工单**　[Trust](../src/pages/Trust.tsx)、[contact](../worker/contact.ts)、[主题](../shared/contact.ts)、Support 和定时清理共享规则。用 `submitTicket`、`transitionTicket` 隐藏订单归属、加密、修订号和 90 天条件。用 support、browser，补旧式关闭请求。
29. **金额**　[billing](../shared/billing.ts)、common、[Pricing](../src/pages/Pricing.tsx)、收款和导出分别处理单位。用 `parseAmount(text, currency, purpose)` 和 `formatAmount` 隐藏售价、入账与测试点精度。成本微美元独立。用 commerce、reports、journal。
30. **订单查询与翻页**　[orderQuery](../worker/order-query.ts)、history、reports、[Orders](../src/pages/Orders.tsx) 和 [useRecords](../src/components/useRecords.tsx) 分担过滤与游标。用 `listOrders(viewer, filters, cursor)` 隐藏权限、排序、同秒记录和游标。页面只保留不透明游标。用 market、reports 和 measure-history。
31. **月结与下载**　[Statement](../src/components/Statement.tsx) 与 `statement` 共管月界、分组和分页。用 `readStatement(period, group)` 返回余额、明细与下一页。用 reports、backoffice 查跨月冻结和多币种，补导出中途失败。
32. **成本与监控**　reports、staff、Reports 和 Support 解释未知成本、更正、首发及失败。用 `recordCost`、`readUsage` 隐藏[成本版本](../migrations/0012_reporting.sql)和汇总口径。用 reports、backoffice 区分零成本、缺失证据与失败订单。
33. **对账与结算导出**　operations、[reconcile](../scripts/reconcile.mjs)、[settlements](../scripts/settlements.mjs) 读取[对账视图](../migrations/0004_reconciliation.sql)。用 `readDiscrepancies`、`exportCredits` 隐藏分页与截止时间。保留独立复算。用 journal 查汇总相抵和超过百笔。
34. **调查**　[TrialFeedback](../src/components/TrialFeedback.tsx)、[feedback](../worker/feedback.ts)、[demand](../scripts/demand.mjs)、[demand-query](../scripts/demand-query.mjs) 与 [0014](../migrations/0014_demand.sql) 共享资格与时间窗。用 `answerOffer`、`readDemand` 隐藏版本、撤回、去重和停收条件。用 feedback、backoffice。
35. **审计**　staff、operations、contact、reports 与 Reports 中的 `changes` 分别组装和解释审计记录。用 `auditEntry(action, subject, changes)` 生成限字段记录，交由原事务写入。用 faults、reports，补新增动作显示和敏感字段排除。

## 工具、共享实现与测试

36. **线上操作适配**　remote 把常量、文件权限、登录和远程查询放在一起。拆出纯目标信息与 `withOperator(action)`，隐藏身份检查和退出。让 [setup](../scripts/setup.mjs) 和 [verify-dev](../scripts/verify-dev.mjs) 只取得本地所需能力。补模拟客户端异常退出。
37. **发布核验**　[check-config](../scripts/check-config.mjs)、[check-release](../scripts/check-release.mjs) 和 [check-public](../scripts/check-public.mjs) 组合配置、清单与页面。用 `verifyRelease(expected, observed)` 隔离纯比对，保留 [Cloudflare](../cloudflare.config.ts) 与 [Vite](../vite.config.ts) 各自配置。补错版本、漏资源和暂停漂移的离线样本。
38. **跨环境验收**　[check-transfer](../scripts/check-transfer.mjs) 直接导入 [tests/transfer](../tests/transfer.mjs)，[smoke](../scripts/smoke.mjs) 另做线上检查。把双会话动作放到可复用入口，显式传入浏览器和目标，保留环境各自的前置检查与账务断言。用 browser，禁止本地测试默认连接线上。
39. **测试夹具**　`setup` 将临时库、用户、来源和请求观察绑在一起。按需提供 `createTestMarket` 的公开场景，隐藏默认开关与清理。保留 faults、journal 的故障注入及独立查账能力。无需为每项测试复制一套夹具。
40. **迁移兼容性**　[measure-history](../scripts/measure-history.mjs)、fixture、setup 与健康检查各有数据库假设。用 `openMigratedFixture(version)` 重用本地旧库构造，保留真实迁移和生产就绪检查。用 journal、catalog、feedback，补旧版升级后的权限和暂停对照。
41. **网络和错误适配**　api 同时导出页面类型、请求、文案与金额。把各业务类型收归所属模块，保留 `requestJson` 隐藏凭据、超时和解析。common 的 `body`、`readBounded` 保留服务端限长检查。用 browser、upstream、examples。
42. **敏感数据存取**　common 的 `seal/open` 依赖调用方正确构造上下文。给订单、留言和来源分别提供按用途命名的读写入口，兼容旧密文。[核验脚本](../scripts/check-delivery.mjs) 保留独立解密。补错用途、错订单和损坏密文测试，不在迁移中更换密钥。

## 迁移次序与停止条件

- 从第 1 项开始，先保留 Console 的交互测试，再将编号生命周期移到包内。若调用方仍要判断哪些响应允许换号，接口还需收窄。第 2、3 项分别独立验收。之后随实际变更逐项迁移。
- 跨环境行为可提供同包的 `client.ts`、`server.ts` 和纯函数入口。浏览器不能导入 Worker 绑定。Node 脚本目前直接加载带扩展名的 TS，迁移前需分别验证 Node、Vite 和 Worker 解析。不要通过大规模重导出维持旧目录。
- [通用界面](../src/components/shared.tsx) 的按钮、字段、表格，静态法务文字、样式和生成快照无需各建包。已有的 requestExample、validateDelivery、orderQuery 保留小接口。历史迁移和独立对账证据不要移入私有实现。只有调用者能少记一项规则、少协调一步状态或少依赖一种外部环境时才移动代码。
