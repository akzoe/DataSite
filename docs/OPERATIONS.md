# DataSite 运维

## 运行边界

线上只有 Worker `datasite` 和亚太区 D1 `datasite-production`。静态资源随 Worker 一次发布。Ubuntu 只运行一次性构建、测试和本地开发。Cloudflare CLI 操作由已登录的 Mac 执行。线上收款目前关闭。

[Cloudflare Workers 价格](https://developers.cloudflare.com/workers/platform/pricing/)列出的 Paid 基础费为每月 5 美元，超量使用会另外计费。不可将基础费视为硬性封顶。上次订购失败后已停止付款重试。不要修改其他 Worker、账号级限额或支付方式。

## 联系留言

上线前应用 0008_contact.sql。访客通过「联系我们」提交，运营人员在「运营管理 → 联系留言」按时间顺序处理。主题、邮箱和正文使用 DATA_KEY 加密，登记时间和编号用于排队及核对。回复邮箱未经验证，不得据此直接披露账号资料。标记已处理只移出待处理列表，不自动发信。所有留言自提交满 90 天后分批清理。法务页面使用 DataSite 作为网站责任主体，实际运营信息、适用地区与保留期限如有变化需同步更新。

## 访问和密钥

- 运营人员在测试站点使用本机 `.operator.local` 内的邮箱和登录密钥登录，再打开「运营管理」。该文件只允许当前用户读取。运营身份绑定数据库用户 ID。注册不会自动获得运营权限。
- `.deployment.local` 保存 AUTH_SECRET、DATA_KEY 和 BRIGHTDATA_KEY。`.validation.local` 只供专用测试客户使用。三份文件都应保持 0600 权限，单独保管加密备份。禁止提交、贴到日志、给浏览器脚本打包或送往 Ubuntu。生产密钥不写入开发环境。
- AUTH_SECRET 用于登录密钥校验和会话保护。更换它会破坏现有登录校验。DATA_KEY 用于 AES-GCM 加密上游密钥和短期结果。丢失它可能导致已有记录无法解密。切勿直接重新生成或覆盖。
- Bright Data 的 BRIGHTDATA_KEY 仅作为 Worker 机密绑定。通过[只读区域列表](https://docs.brightdata.com/api-reference/account-management-api/get-all-zones)核对 BRIGHTDATA_ZONE 和 BRIGHTDATA_UNLOCKER_ZONE 分别对应启用的 serp 和 unblocker 区域。不要将其填入普通数据源。
- 网页注册分两步。先生成登录密钥，客户保存后提交与姓名、邮箱、密钥绑定的签名，才创建账号。确认后断网可用已保存的密钥登录。兼容旧客户端的单步注册仍依赖首次回执。用户登录密钥由服务生成，含 256 位随机数，数据库保留带服务器密钥的校验值。恢复账号仅接受与原账号匹配的恢复密钥，须在 10 分钟内确认新登录密钥。确认后旧登录密钥和所有会话失效，既有 API 密钥仍有效。禁止开放通用密码接口或允许自选弱密码。会话期限为一天。API 密钥与登录密钥分离，按用户和币种授权，最多 12 把有效密钥。撤销会阻止新请求。
- 本站已完成初始化。`npm run setup` 只配置本地开发环境。已有部署不得重建绑定或重复初始化运营人员。备份缺失时先保护现有账户，不可凭未验证邮箱授予权限。

## 收款、商品与发布

1. 在「站点设置」选择一种正式币种并填写核实过的收款说明。支持 HKD、USD、CNY、EUR、GBP、SGD，首次保存后币种固定。不要使用虚构账号、测试价格或测试流水开放真实业务。
2. 在「数据源与商品」添加 HTTPS GET 或 POST 数据源。固定参数保留在地址中，最多一个可变参数。GET 将它加入查询串，POST 将它放入 JSON 对象，无参数时发 `{}`。只接只读查询。填公开地址、必需的顶层字段或数组下标和署名。仅正式源可单独填 Bearer 或 X-API-Key 凭据。不得把机密写入 URL。新增允许域名需修改配置、复测并部署。停止使用旧凭据时下架旧商品，在供应商处撤销旧凭据。
3. 新建商品草稿。单价和来源固定，调价时创建新的路径。逐一确认授权范围、归属、商用转售权及供应商限额，再发布。测试源不能直接绑定到正式商品。
4. 真实收款须先确认 Workers Paid 已生效，并核实正式收款、授权及售价。只有构建时显式设置 `DATASITE_WORKERS_PAID=1` 的版本才允许正式业务。该开关是人工发布条件，不会订购套餐。部署前查 D1 的 settings.active，保持为 0。运营人员核对配置后再勾选开放。默认构建拒绝新正式申请、审核入账、密钥签发和消费，即使发现旧的 active 标记。
5. 客户按申请号附言转账。运营人员查独立到账记录，核对币种、金额、附言和客户后，手工输入实收金额及银行唯一流水号。不能凭客户截图入账。流水号统一转为大写，长度 6 至 64，同一币种不可复用。提交正式申请时必须有申请人以外的运营人员。只有一名运营人员时，该人员不能为自己发起正式申请。运营人员不能批准或驳回自己的正式充值。未到账可驳回并说明原因。
6. 暂停时保留原说明并取消开放。暂停阻止新业务，仍可在有正式能力的版本核实已收到的旧款。待审正式申请未清零前不可替换收款说明。测试点申请用模拟编号，禁止记录真实银行流水。

公开测试源的范围可核对 [USGS 资料使用说明](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)、[世界银行人口指标和 CC BY 4.0 标记](https://data.worldbank.org/indicator/SP.POP.TOTL)和 [NWS 数据说明](https://www.weather.gov/disclaimer)。保留原作者和来源标记。仅提供数据查询，不作防灾决策或预警送达保证。公开测试通过不能证明已获得任意第三方内容的商业转售权。

## Bright Data

前台的 `/directory.json` 是目录快照，只包含产品标识、名称和参数。收录 18 个搜索接口和 1,913 项采集方式，不含固定网页和市场数据集。更新时在已配置运营身份的本机运行 `node scripts/refresh-catalog.mjs`，生成 `tmp/directory.json`，按下节编译并核对三份差异后随站点发布。不要把运营凭据传给构建机。已开放的商品会替换同标识的展示卡片，暂停后保留接口页面、原订单和暂停原因，阻止新请求。

平台承担限额试用的上游费用。仅在明确授权消耗额度后，在生产运维机执行一次 `node scripts/check-live.mjs --spend-3-trials`。脚本使用专用验收账号，按需补足 3 个 TST 最小单位，调用 Google、Amazon 和 GitHub，并跨 GET/POST 同号重放。失败也占额度，遇到超时先查单，勿自动重跑。CI 保持隔离。[0013](../migrations/0013_catalog.sql) 把在售试用商品登记为 `baseline`，保留原路径、价格、暂停和订单。升级无需重新上架。新订单记录受理时的标题、操作和契约版本，旧订单按回填时的定义关联。同一操作的试用与正式报价各自保留路径、币种和密钥要求。

1. 更新目录与字段快照后在本机执行 `node scripts/sponsor.mjs plan`，核对新增、修改和移除。首次从 `baseline` 切到带字段指纹的清单时，原 `v1` 也会显示为变更。留存当前版本和配套构建。
2. 用审过的 `approval` 值执行 `node scripts/sponsor.mjs publish "$APPROVAL" "变更原因"`。脚本核对来源，分批写入草稿并逐项比对。版本切换、上下架与成功审计同笔提交。中断后先核对当前版本和审计。同版草稿可续写，版本序号改变时重新审查。
3. 发布配套 Worker 和静态目录，核对验收脚本和运营试用页。回退时用 `node scripts/sponsor.mjs rollback "$VERSION" "回退原因"`，还原配套 Worker 与字段快照并复验。不要在新旧参数定义不匹配时开放调用。
4. 紧急停用可在运营台按单项或站点暂停，或执行 `node scripts/sponsor.mjs pause` 暂停全站新试用。恢复需核对授权、填写原因。发布与回退不清除暂停，原订单仍可按保留期重取。

搜索和采集器共享 1,000 次累计限额，每账号 10 次。以 D1 成功写入的 sponsored 订单计数，含失败和超时，提交前拦截的无效请求不计。每次成功扣 0.01 测试点。异步轮询、取回结果和同号重试不另占次数。次数不是美元成本上限。三条公开示例接口不占此额度。

本次运营配置为 USD，站点所有者确认转售范围为全部产品。正式收款暂停，Workers Paid 由所有者开通。预设 [Airwallex Payment Links](https://www.airwallex.com/docs/payments/payment-links/payment-links-via-web-app)。占位说明不能开启收款。商户开通后，每笔充值按申请金额创建一次性 USD 链接，内部参考号填写申请编号，单独发给对应客户。不要把专属链接放进全站说明。运营从 Airwallex 后台确认支付成功并记录唯一支付流水号，核实订单与客户、金额、币种的对应关系后才能入账。不得让客户在本站填写卡号或安全码。每次成功调用定价 0.003 USD。上线前逐项确认上游权限和可交付结果。

在「数据源与商品 → 数据产品」浏览或按名称、ID 筛选。浏览只读取目录，添加前重新核对 ID。添加正式源需要已确定的正式币种。创建商品时注明输入字段、样例、结果类型及许可范围，核实上游费用、定价和转售权后再发布。正式商品不能使用测试密钥。

- [搜索](https://docs.brightdata.com/products/serp-api/introduction)覆盖七个引擎。Google、Bing 请求解析结果，其余返回 HTML 字符串。趋势用两位大写地区代码，评论用 fid，其他搜索用关键词，最长 512 个字符。异步 Google 搜索由服务端提交和取回结果。
- [Web Unlocker](https://docs.brightdata.com/api-reference/rest-api/unlocker/unlock-website) 仅请求运营人员指定的允许域名下的固定网页，返回 Markdown。Business Search 公司和人员搜索采用 Instant，需另有 Beta 权限。
- [采集器目录](https://docs.brightdata.com/scrapers.json)按采集方式列出。打开采集器的输入字段说明，传入一个匹配该模式的对象。网址只接受对应域名或子域名的 HTTPS 地址。[同步采集](https://docs.brightdata.com/api-reference/scrapers/synchronous-requests)超时转入快照查询。
- 仅服务端可用当前订单取得的任务编号轮询。最多等待 95 秒，响应及封装结果各限 512 KiB。失败或未交付时退回客户冻结额，上游仍可能收费。客户重试时必须沿用原请求编号。目录可见不代表获准调用或转售。Browser API 使用独立浏览器连接凭据，未接入。当前账号没有自定义 Scraper Studio 采集器。

## 目录、工单和账号

- [0010](../migrations/0010_market_access.sql) 分开记录发布清单和人工暂停。单接口、站点、全站任一暂停均生效。批量同步不清除暂停。`/api/storefront` 返回普通商品和试用清单，`/api/status` 用于检查目录版本和额度。`/api/catalog` 继续返回实际开放商品。`scripts/check-release.mjs` 核对每个 ID、路径、币种、价格、暂停及三个公开来源。
- 刷新公开目录后，从[字段定义](https://docs.brightdata.com/scrapers-full.json)取得当期快照，保存到 `tmp/`，执行 `node scripts/compile-contracts.mjs tmp/scrapers-full.json tmp/directory.json`。检查 `public/directory.json`、`shared/inputs.json` 和 `src/lib/output-fields.json` 差异并跑测试。不要提交原始样本。字段未知的操作保留 JSON 编辑。新来源需要核对授权和真实交付，不能把模拟通过标成实测。
- [0011](../migrations/0011_support.sql) 保留已有管理员。管理员在「成员与验证」处理已申请的邮箱验证。将验证码发到界面所列的注册邮箱，30 分钟内有效，7 天清理申请。只有验证过邮箱的账号可由管理员按 ID 与邮箱授予有限角色。客服可查订单和工单，财务可查单、审核、对账及释放过期冻结，商品运营可管理来源、商品、试用状态和监控。仅管理员能改收款设置和运营成员。账号恢复与邮箱验证分开。不要向用户索取登录密钥、恢复密钥或 API 密钥。
- 「联系留言」支持按编号或关联订单号查询、认领、解决和重开，每页 30 条。仅登录用户能关联本人的订单。订单详情仅向客户本人返回保留期内的查询结果，运营侧只查看收据。客户订单与流水每页 50 条，审核队列每页 100 条，超过 24 小时显示提醒。
- 「接口监控」以近 7 个 UTC 自然日、站点或接口和币种汇总受理、失败、结算耗时、次数和退回金额。参数拦截只累计通过鉴权后的字段错误，不保存输入，按日计数保留 30 天。首次发出请求的时间与首次 HTTP 状态随订单结算保存，轮询不重复统计。旧订单或中断结算可能没有记录，缺失不能证明未发出请求。
- [0012](../migrations/0012_reporting.sql) 新增客户暂停、成本记录和报表索引。客服、财务可按客户 ID 或邮箱查单。仅管理员可暂停或恢复客户新调用、查全量审计和需求汇总。暂停不影响历史收据或已受理订单，暂停客户不能直接升为运营成员。
- 财务和管理员在「成本核对」按受理月查已结算订单，逐笔录入已核实的 USD 成本、唯一账单行号与说明，包括失败订单。按微美元存储，未知与已核实为零分开。更正须基于当前版本，旧版、操作人及原因保留。成本不改变客户账单，不用售价或测试点推算。
- 客户在「用量与账单」按 UTC 自然月和币种查询、下载月结汇总。调用按受理日归属，冻结、扣款、退回和入账按记账日归属。跨月时对照期初及期末冻结。密钥、调用、流水、客户、成本和审计每页 50 条。
- 回退到不支持 0010 或 0011 的代码前，先确认 `trial_pauses` 为空且没有非管理员运营成员。旧 Worker 只检查 `published` 和 `operators`，会忽略新的暂停和分权。如已有暂停或有限角色，优先修复当前版本，不直接回退旧代码。两次迁移均保留既有账务表和订单。

## 账务和恢复

- USD 按千分之一美元记账，其他币种与测试点按百分之一记账。充值与实收金额按整美分录入，1.00 USD 记为 1000。单笔美元上限为 10000 USD。旧版美元账本不兼容，生产切换前已核实无美元商品和资金记录。如其他环境已有美元记录，须先迁移账本。申请不增加余额。审核状态、入账和审核日志一起提交。冻结条件、订单与分录在同一条 D1 写入内完成。只有成功结果已保存才能扣款。对应的 [D1 批处理语义](https://developers.cloudflare.com/d1/worker-api/d1-database/)支持关联写入失败时回滚。
- 按客户和币种逐一核对。入账总额 = 成功扣费 + 可用余额 + 冻结额。冻结额 = 未完成订单总额。核对每一笔入账、冻结、扣款和退回。后台展示汇总和前 50 个异常。客户各项历史最多显示 50 条。运营充值审核最多显示 100 条人工申请，待审优先。超出范围时需另行导出核对。
- 每次结算周期把「充值审核」中的申请号、实收金额、币种和流水号与银行记录双向核对。系统只能校验已录入的数据，无法读取银行。运行 `npm run reconcile` 直接按客户和币种从 D1 重算。退出码非零时先暂停正式业务，保留异常编号并查明原因，不要手改账本或钱包。
- 上游只允许名单内域名，不跟随重定向。普通数据源只接受 8 秒内、最多 64 KiB、HTTP 200 且有指定字段的 JSON。失败退回冻结额。成功结果加密保存 24 小时，过期后停止重放，订单和账本仍保留。
- 三个示例路径保留给匹配[指定地址和字段](../migrations/0006_trial_window.sql)的固定测试源。可变参数、其他地址和正式商品须另选路径。三个已发布地址还有单独的结果校验。USGS 必须返回地震列表，事件需含震级、时间、经纬度和深度。空列表有效。人口数据需含五个不同年份的全球人口值。预警总数和地区计数须为非负整数，零条预警有效。结果无法通过校验时，系统退回冻结额并保留失败订单。
- 修改上游 URL 或参数时，核对[公开地址](../src/packages/delivery/sources.ts)、数据库中的 trial_feeds 视图、[交付校验](../src/packages/delivery/feeds.ts) 和 [回归样本](../tests/delivery.test.mjs)。专用校验只匹配这三个完整地址。新地址使用通用校验，需根据商品承诺单独验证。校验能确认数据的类型和必要字段，无法证明上游的统计值一定准确或最新。
- 打开「运营对账」或在该页刷新时才会逐笔核对。满 120 秒的冻结可由「运营对账」释放。手工释放和对应的操作日志一起提交，失败时整批回滚。定时器每两分钟最多处理 100 笔、清理 100 条过期结果及 200 条过期会话。积压或调度延迟会增加实际等待时间。按最老冻结时间、笔数和账本确认清空。遇到回执不明时只重试原编号。不要向客户重复入账。

## 结算明细

先执行 `npm run reconcile`，有差异时先调查。用 `node scripts/settlements.mjs 2026-11-01 2026-12-01` 导出 11 月正式入账记录。按审核时间取 UTC 自然日，含起日、不含止日，只接受已结束的区间。按账本序号每页读取 100 条，输出 JSON Lines，金额除以 unitsPerCurrency 换算成结算币种。输出含客户和审核人编号及银行流水，限授权人员在受保护的位置保存。命令失败时丢弃不完整输出。逐笔与银行核对，另查尚未审核的到账记录。

## 站点设置与法务

管理员进入「站点设置 → 法务与合规」。公司与地址、认证与核验链接、DPA 版本与协议链接分别配对填写，适用法律和司法管辖权可独立填写。只使用审核过的英文资料和公开 HTTPS 链接。保存草稿不会修改公开内容。核对后发布整份草稿，留空的项目随之移除。撤下保留草稿，政策正文继续展示。发布链接不代表客户签署协议。版本冲突时先保留本地输入，刷新后比对。法务操作与收款分开，操作审计只记动作与版本。

## 发布与回退

本版本要求按顺序迁移至 [0019](../migrations/0019_settlement_window.sql)。0016 保存加密账单资料并索引充值收据，0017 新增团队与七天有效的站内邀请，0018 保存站内用量提醒，0019 在数据库层禁止超过 120 秒的冻结成功扣款，仍允许退回过期冻结。部署前确认现有 DATA_KEY 可用。回退旧版本时保留新增表，旧版本不清理过期邀请。0015 新增独立法务配置，初始为空，回退旧代码时保留该表。0012 至 0014 保留原有订单和钱包。上线前后分别运行 `npm run reconcile` 并核对资金、冻结和外键。回退至忽略客户暂停的旧版本前检查 `call_restrictions`。有限角色、目录暂停和 POST 来源也要逐项核对兼容性。

在隔离环境使用已审核的同一 Git 提交执行 README 的完整验证，回传 `.cloudflare/output/v1` 并校验 SHA-256。不要把本地状态和认证文件打包。保留来源提交、构建摘要、当前 Worker 版本和 D1 书签。以下命令在持有生产凭据的项目根目录执行。

```sh
DB_ID=c79de75a-93fa-4190-8491-b2798d366f31
cf workers deployments list --worker datasite
cf d1 time-travel get-bookmark "$DB_ID"
cf d1 migrations list "$DB_ID"
node scripts/check-config.mjs no
cf deploy --prebuilt --no-provision --secrets-file .deployment.local --dry-run
```

0006 和 0014 分别在应用时开启各自的 30 天调查，重新部署不会重置计时。发布前核对迁移清单。若有待应用迁移，先审查向后兼容性和停机风险，再用 `cf d1 migrations apply "$DB_ID"` 应用。当前是测试发布，检查脚本期望值为 no。仅当正式前提均已满足并构建正式产物时才改用 yes。发布前核对 Worker 名、D1、正式开关、三个机密绑定和 SERP 区域及定时任务。不要在未准备好接受流量的版本上发布。

```sh
node scripts/check-release.mjs --preflight no
cf deploy --prebuilt --no-provision --secrets-file .deployment.local
node scripts/check-release.mjs "$EXPECTED_VERSION" no
BROWSER_CHANNEL=chrome node scripts/check-public.mjs
npm run reconcile
```

`EXPECTED_VERSION` 是本次部署输出的版本号。预检失败时停止部署。预检要求迁移完成、三个示例来源匹配且已发布、对账无差异、正式收款暂停。发布后另查全量流量版本、资源内容和健康状态。测试版本还要求正式资金记录为零。正式版本在上述两个发布检查和构建检查中均传 yes，要求 Workers Paid 已生效并保留已有账务。核账及人工确认通过后才能开放收款。公开页面验证不写账。在验收成功后 24 小时内，用 `node scripts/check-delivery.mjs` 只读核对专用测试账号的三个示例商品。它在本机解密保留期内的成功结果，核对订单、来源、内容和扣款，只输出汇总。

`node scripts/demand.mjs` 只读汇总[试用调查](COMMERCIAL.md)。报告列出调查起止时间（Unix 秒）。`offers` 分别显示两档窗口内的去重账号数。原公开来源的 `cohorts` 中账号、测试点和密钥为历史累计。开放收款、有正式入账或成功扣款、对账出现差异、调查出现不合格账号时，脚本以非零状态退出。应暂停调查并核查报告。脚本不会自行更改线上设置。

调查到期自动关闭。结项时先保存并核对汇总报告，再由运营人员清除问卷明细。仅在报告已保存后执行以下语句。清除后无法重算问卷统计。

```sql
DELETE FROM trial_feedback WHERE EXISTS (SELECT 1 FROM trial_window WHERE ends<=unixepoch());
DELETE FROM directory_feedback WHERE EXISTS (SELECT 1 FROM directory_window WHERE ends<=unixepoch());
DELETE FROM interest_events WHERE EXISTS (SELECT 1 FROM directory_window WHERE ends<=unixepoch());
```

以下两项验收会写入线上测试数据，均需已有的专用测试客户和运营账号，不会自动注册。用运营后台维护示例商品。中断恢复在本地完整验证中复测。历史记录见[线上恢复](evidence/recovery-final.json)和[三轮交付对照](evidence/commercial-pairs.json)。

| 命令 | 影响 |
| --- | --- |
| `BROWSER_CHANNEL=chrome node scripts/check-transfer.mjs` | 用现有测试客户和运营账号在两个独立会话发放 0.03 测试点。 |
| `npm run smoke` | 给测试客户入账 0.12 测试点。检查流水、并发、真实上游、撤销和独立账务。不要与同一钱包的其他写入并行。 |

回退前先在后台暂停正式收款和商品。用已验证的兼容版本替换下方变量并预演。审核预演后才能移除 dry-run 执行。Worker 版本回退不撤销 D1 写入。回退后再次确认静态资源、触发器、密钥、锁定状态和账本。若数据受损，先暂停写入并保存现状。不得用旧快照覆盖已发生的真实交易。

```sh
cf workers deployments create --worker datasite --strategy percentage \
  --versions "[{\"percentage\":100,\"version_id\":\"$PREVIOUS_VERSION\"}]" --dry-run
```
