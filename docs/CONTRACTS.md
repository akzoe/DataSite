# DataSite 实现与回归

查模块入口和测试见[深模块索引](DEEP-MODULES.md)。从[任务索引](../AGENTS.md)选一节。接口用法见 [README](../README.md#试用)，线上步骤见[运维手册](OPERATIONS.md)。[产品评审](PRODUCT-REVIEW.md)记录当时的缺口。核对现状从下面的执行路径开始。

## 商城与接口

- **界面语言**。前台、接口文档、客户控制台和账单下载使用美式英语（en-US）。运营后台（ops）保留简体中文（zh-Hans）。共享组件按当前路由切换，管理员访问前台也使用英语。保留品牌、中文检索、协议字段、响应样本和订单快照。更新目录时核对[商品译名](../src/packages/store/titles.ts)和[返回字段释义](../src/packages/inputs/client.ts)。[语言测试](../tests/customer-titles.test.mjs)检查字段和元数据，[浏览器测试](../tests/browser.test.mjs)核对进出后台时的语言和页面标题。

- **找商品**。[App](../src/main.tsx) 按 [route](../src/packages/navigation/index.ts) 打开站点和接口页。[loadMarket](../src/packages/store/client.ts) 合并静态目录与 `/api/storefront`，由 `marketplace` 归组。目录加载失败会清除缓存，允许再试。[catalog](../src/packages/store/server.ts) 还服务 `/api/catalog`。前者单列试用清单和可用状态，后者列出可调用商品。查漏项时对照两条路由和 [available_products](../migrations/0010_market_access.sql)。
- **改报价或上下架**。[运营路由](../src/packages/operations/server.ts) 管来源、商品和暂停。[目录脚本](../scripts/sponsor.mjs) 切换试用版本。[switch_catalog 与 order_snapshot](../migrations/0013_catalog.sql) 分别在切换和受理时生效。商城只公开全站、站点或单品暂停范围，不展示运营原因。保留同一操作的不同报价路径、各层暂停和历史订单版本。切换与回退按[目录发布步骤](OPERATIONS.md#bright-data)执行。
- **改字段**。[刷新脚本](../scripts/refresh-catalog.mjs) 用运营身份生成 `tmp/directory.json`。[离线编译器](../scripts/compile-contracts.mjs) 再结合外部字段快照生成 [目录](../public/directory.json)、[输入](../shared/inputs.json)和[输出与示例](../src/lib/output-fields.json)。从生成器查差异。交叉检查 [parameterIssue](../src/packages/inputs/index.ts)、[字段说明](../src/packages/inputs/client.ts)、[接口页](../src/pages/Workspace.tsx) 和 [requestExample](../src/packages/requests/examples.ts)。未知字段保留 JSON 输入。无原始快照时不能确认重建一致。

验证用 [catalog](../tests/catalog.test.mjs) 查切换原子性，[market](../tests/market.test.mjs) 查全目录输入与暂停，[examples](../tests/examples.test.mjs) 执行三种语言的 GET 和 POST，[journey](../tests/journey.test.mjs) 和 [backoffice](../tests/backoffice.test.mjs) 查发现、复制和报价切换。

## 账号与支持

[客户后台入口、接口与数据范围](CUSTOMER-CONSOLE.md)

- **登录与恢复**。[access 与 signedIn](../src/packages/identity/server.ts) 管登录密钥和会话。[account 与 restore](../src/packages/identity/account.server.ts) 管恢复、验证申请和轮换确认。[rotateKey](../src/packages/keys/server.ts) 同批签发新密钥并撤销旧密钥。区分会话、恢复密钥和 [issueKey](../src/packages/keys/server.ts) 签发的分币种 API 密钥。核对[确认与失效规则](OPERATIONS.md#访问和密钥)，覆盖确认前中断和旧客户端。
- **运营授权**。[staff](../src/packages/staff/server.ts) 写 `operators`。[operatorOnly](../src/packages/identity/server.ts) 将路由映射到[角色表](../src/packages/access/index.ts)。新入口同时测菜单和直接请求，确认其他角色取不到数据。客户暂停由 [setRestriction](../src/packages/access/server.ts) 写入 `call_restrictions`，影响新调用，保留旧回执。
- **运营分栏读取**。`GET /api/ops` 默认返回按角色筛选的完整视图，未知偏好也走默认路径。[运营页](../src/pages/Operations.tsx) 用 `Prefer: ops=settings` 读取收款设置和开通能力，`ops=reviews` 读取待审数、超时数、待审与已审首屏及开通能力，`ops=products` 读取币种、允许的域名、来源、商品和试用统计。[服务端](../src/packages/operations/server.ts) 按栏目复核角色，越权返回 403。旧服务忽略请求头，页面也能使用完整响应。提交后重读当前栏，审核翻页仍用 `POST /api/ops/reviews`。用 `node --import tsx scripts/measure-ops.mjs` 在迁移后的本地 SQLite 上对比普通商品和目录试用的响应字节、gzip 字节、查询数及 CPU 时间。
- **留言与法务**。[法务目录](../src/packages/presentation/legal.ts) 维护 `/legal/`、各文档路径和旧版页脚入口。[Trust](../src/pages/Trust.tsx) 按需加载[正文](../src/packages/presentation/legal-content.ts)，预选的联系主题沿用后台原值。页面承诺需与[联系流程](OPERATIONS.md#联系留言)一致。[contact](../src/packages/support/server.ts) 接收访客或登录客户留言，关联订单时检查归属。`inbox` 兼容旧 GET 和分页 POST。`handleContact` 在认领和重开时要求版本号，关闭时可省略。处理动作和审计一起落库。[scheduled](../worker/index.ts) 分批清理过期留言。

验证用 [support](../tests/support.test.mjs) 查越权、恢复和工单竞争，[browser](../tests/browser.test.mjs) 查访客与运营会话，[journey](../tests/journey.test.mjs) 查换钥和恢复。

## 调用与交付

1. [在线试用](../src/components/Console.tsx) 在当前标签页用 `sessionStorage` 保存待确认编号。[consume](../src/packages/calls/server.ts) 接收 GET 和 POST，拒绝 HEAD。有效密钥下先按用户、币种和请求编号查 `calls`，再比较密钥 ID、路径和输入。相同请求可跨方法重放，不同指纹返回冲突。回执不明时保留原编号，查订单后再决定是否新建。首次限流发生在受理之前，服务端明确零扣款并清除待确认号。已有待确认号时，重试被拒只说明本次未受理，须保留原编号查单。浏览器存储清除失败仍保留本次确认结果并提示可用新号，重新加载后旧号再次出现时按原订单重放。
2. 新请求先校验商品与参数。写 `calls` 时复核权限、价格、余额和[试用限额](../src/packages/trials/index.ts)。受理后冻结金额，目录试用同时占次数。失败退冻结额，已占次数保留。公开示例不占目录次数。
3. 按来源走 [prepareBright](../src/packages/delivery/lib/provider.server.ts) 或 [prepareDelivery](../src/packages/delivery/server.ts)。普通来源先查状态、格式和字段。[validateDelivery](../src/packages/delivery/feeds.ts) 对[三个完整地址](../src/packages/delivery/sources.ts)追加内容校验，其他地址返回 false，继续通用交付。改地址同时核对 [trial_feeds](../migrations/0006_trial_window.sql)、[交付要求](OPERATIONS.md#账务和恢复)及[误扣记录](CHECKPOINT.md#delivery-guard)。
4. 结果加密后才能从 `reserved` 转入 `succeeded`。交付失败转入 `released`。写入结果不明时以数据库为准。定时和人工入口共用 `recover` 释放过期冻结、清理结果和会话。`reply` 与 [savedResult](../src/packages/orders/server.ts) 按保留期读取，结果过期不撤销扣款。[0019](../migrations/0019_settlement_window.sql) 在数据库层拒绝超过 120 秒的成功结算，仍允许释放过期冻结。查历史时区分请求编号和服务端订单 ID。

验证用 [delivery](../tests/delivery.test.mjs) 对照内容、原始结果、重放和账本，[upstream](../tests/upstream.test.mjs) 查方法与来源分支，[concurrency](../tests/concurrency.test.mjs) 和 [sponsorship](../tests/sponsorship.test.mjs) 查并发与限额，[faults](../tests/faults.test.mjs) 查写入中断，[browser](../tests/browser.test.mjs) 查丢失回执后刷新。

## 资金与报表

- **会员积分**。[套餐定义](../src/packages/money/index.ts) 为 5,000 积分 19.99 USD、25,000 积分 99.99 USD、50,000 积分 199.99 USD（整数毫美元 19990/99990/199990），1 积分抵 1 次成功调用。[0020](../migrations/0020_membership.sql) 给 `payments` 加 `plan`、`calls` 加 `points` 并新建 `memberships`；审核通过套餐付款时触发器写入积分和 30 天到期（`unixepoch()+2592000`），不记 USD 账本。续费把积分重置为新套餐额度，到期日延长到当前到期日或现在起再加 30 天，未用积分不结转。[受理](../src/packages/calls/lib/reserve.server.ts) 先查有效会员积分，积分调用不进钱包和账本，失败退回积分；积分用完或过期回落到 USD 钱包按超额价扣款（`directoryOffer.price` 5 毫美元，即 0.005 USD/次）。对账视图、[脚本](../scripts/reconcile.mjs) 与月结（含 `pointsUsed`）均排除套餐付款和积分调用。过期积分在读取与受理时视为零，续费时整体重置。
- **充值与结算**。[客户申请](../src/packages/deposits/server.ts) 和[运营审核](../src/packages/deposits/review.server.ts) 受[正式开关与收款规则](OPERATIONS.md#收款商品与发布)约束。回退时也要用已启用的旧设置测默认构建（`277464d` → `4f4c0bb`）。[金额换算](../src/packages/money/index.ts) 使用整数单位。[账务触发器](../migrations/0003_billing.sql) 从 `payments` 和 `calls` 写 `ledger`，由 `ledger_post` 更新 `wallets`。用 [discrepancies](../migrations/0004_reconciliation.sql) 查逐笔差异，异常时先停下核账，保留原分录。
- **查询与导出**。[history](../src/packages/orders/server.ts) 区分客户与运营视角。[statement 与 reports](../src/packages/reporting/server.ts) 读取月结和成本，[readAudit](../src/packages/audit/read.server.ts) 读取审计。[成本更正](../migrations/0012_reporting.sql) 追加记录，未知成本与零成本分开。月结按 UTC 和币种核对。[结算导出](OPERATIONS.md#结算明细)按审核日期取正式入账。
- **需求调查**。[feedback](../src/packages/demand/server.ts) 按报价、资格和回答版本写入。[两档窗口](COMMERCIAL.md#两档独立调查)分别统计。[需求视图](../migrations/0014_demand.sql)供运营报告读取。改资格时一并查 [interest 写入](../src/packages/demand/server.ts) 与[汇总查询](../src/packages/demand/report.mjs)，避免将重放计为新需求。

验证用 [commerce](../tests/commerce.test.mjs) 查审核竞争与币种隔离，[concurrency](../tests/concurrency.test.mjs) 查正式开关，[journal](../tests/journal.test.mjs) 查对账与快照恢复，[reports](../tests/reports.test.mjs) 查月结与成本，[feedback](../tests/feedback.test.mjs) 和 [backoffice](../tests/backoffice.test.mjs) 查调查与后台操作。

## 运行与验收

[Vite](../vite.config.ts) 一次构建静态站点和 Worker。[配置](../cloudflare.config.ts) 将 `/api/*`、`/v1/*` 优先交给 [Worker](../worker/index.ts)，其余页面使用 SPA 回退。新增 D1 结构按序追加[迁移](../migrations/)，核对读写者、旧数据、回退版本和 `/api/health`。健康检查只查部分对象。

1. 在隔离目录用实际工作区跑基线。先检查[脚本](../package.json)及钩子。按 [README](../README.md#开发与复测)准备依赖。示例测试还需 curl、Python 3 和 /bin/sh。
2. 定位单项用 `npm run build && node --test tests/delivery.test.mjs`，按上文替换路径。[夹具](../src/packages/verification/market.mjs)读取构建产物，用临时 D1、按序迁移和模拟上游。验证新守护时在副本只破坏一个条件，确认命中目标断言，再恢复并测相邻合法输入。
3. 最终运行 `npm test`。它重建后串行发现 `tests/*.test.mjs`。核对目标用例确实运行、零失败、无意外跳过且退出码为 0。失败时保留脱敏输入、首个断言和版本，区分环境故障与业务回归。修复后重跑原命令。发布另走[完整验证](../README.md#开发与复测)和[发布与回退](OPERATIONS.md#发布与回退)。本地通过无法证明实网交付、生产迁移或正式收款可用。
4. 行为变动同步对应章节和用户说明。等价改写只修失效引用。新事故或重要决策按问题合并到[开发记录](CHECKPOINT.md)，写明版本、前后结果、证据、未验项与恢复点。事实未变不追加记录。清理本次临时副本。
