# DataSite 运维

## 运行边界

线上只有 Worker `datasite` 和亚太区 D1 `datasite-production`。静态资源随 Worker 一次发布。Ubuntu 只运行一次性构建、测试和本地开发。Cloudflare CLI 操作由已登录的 Mac 执行。线上收款目前关闭。

[Cloudflare Workers 价格](https://developers.cloudflare.com/workers/platform/pricing/)列出的 Paid 基础费为每月 5 美元，超量使用会另外计费。不可将基础费视为硬性封顶。上次订购失败后已停止付款重试。不要修改其他 Worker、账号级限额或支付方式。

## 访问和密钥

- 运营人员在测试站点使用本机 `.operator.local` 内的邮箱和登录密钥登录，再打开「运营管理」。该文件只允许当前用户读取。运营身份绑定数据库用户 ID。注册不会自动获得运营权限。
- `.deployment.local` 保存原始 AUTH_SECRET 和 DATA_KEY。`.validation.local` 只供专用测试客户使用。三份文件都应保持 0600 权限，单独保管加密备份。禁止提交、贴到日志、给浏览器脚本打包或送往 Ubuntu。生产密钥不写入开发环境。
- AUTH_SECRET 用于登录密钥校验和会话保护。更换它会破坏现有登录校验。DATA_KEY 用于 AES-GCM 加密上游密钥和短期结果。丢失它可能导致已有记录无法解密。切勿直接重新生成或覆盖。
- 用户登录密钥由服务生成，含 256 位随机数，数据库保留带服务器密钥的校验值。只开放注册、登录和退出三个入口。禁止开放通用密码接口或允许自选弱密码。会话期限为一天。API 密钥与登录密钥分离，按用户和币种授权，最多 12 把有效密钥。撤销会阻止新请求。
- 首次部署才需要 `node scripts/setup.mjs secrets` 和 `node scripts/setup.mjs bootstrap`。本项目已完成。已有部署不得重建绑定或重复初始化运营人员。备份缺失时先保护现有账户，不可凭未验证邮箱授予权限。

## 收款、商品与发布

1. 在「收款设置」选择一种正式币种并填写核实过的收款说明。支持 HKD、USD、CNY、EUR、GBP、SGD，首次保存后币种固定。不要使用虚构账号、测试价格或测试流水开放真实业务。
2. 在「数据源与商品」添加 HTTPS GET 数据源。填公开地址、顶层字段或数组下标、固定查询参数、最多一个可变参数和署名。仅正式源可单独填 Bearer 或 X-API-Key 凭据。不得把机密写入 URL。新增允许域名需修改配置、复测并部署。停止使用旧凭据时下架旧商品，在供应商处撤销旧凭据。
3. 新建商品草稿。单价和来源固定，调价时创建新的路径。逐一确认授权范围、归属、商用转售权及供应商限额，再发布。测试源不能直接绑定到正式商品。
4. 真实收款须先确认 Workers Paid 已生效，并核实正式收款、授权及售价。只有构建时显式设置 `DATASITE_WORKERS_PAID=1` 的版本才允许正式业务。该开关是人工发布条件，不会订购套餐。部署前查 D1 的 settings.active，保持为 0。运营人员核对配置后再勾选开放。默认构建拒绝新正式申请、审核入账、密钥签发和消费，即使发现旧的 active 标记。
5. 客户按申请号附言转账。运营人员查独立到账记录，核对币种、金额、附言和客户后，手工输入实收金额及银行唯一流水号。不能凭客户截图入账。流水号统一转为大写，长度 6 至 64，同一币种不可复用。运营人员不能批准自己的正式充值。未到账可驳回并说明原因。
6. 暂停时保留原说明并取消开放。暂停阻止新业务，仍可在有正式能力的版本核实已收到的旧款。待审正式申请未清零前不可替换收款说明。测试点申请用模拟编号，禁止记录真实银行流水。

公开测试源的范围可核对 [USGS 资料使用说明](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)、[世界银行人口指标和 CC BY 4.0 标记](https://data.worldbank.org/indicator/SP.POP.TOTL)和 [NWS 数据说明](https://www.weather.gov/disclaimer)。保留原作者和来源标记。仅提供数据查询，不作防灾决策或预警送达保证。公开测试通过不能证明已获得任意第三方内容的商业转售权。

## 账务和恢复

- 余额和价格均以百分之一单位记账。申请不增加余额。审核状态、入账和审核日志一起提交。冻结条件、订单与分录在同一条 D1 写入内完成。只有成功结果已保存才能扣款。对应的 [D1 批处理语义](https://developers.cloudflare.com/d1/worker-api/d1-database/)支持关联写入失败时回滚。
- 按客户和币种逐一核对。入账总额 = 成功扣费 + 可用余额 + 冻结额。冻结额 = 未完成订单总额。核对每一笔入账、冻结、扣款和退回。后台展示汇总和前 50 个异常。控制台显示近期记录，不是全量财务导出。
- 每次结算周期把「充值审核」中的申请号、实收金额、币种和流水号与银行记录双向核对。系统只能校验已录入的数据，无法读取银行。运行 `npm run reconcile` 直接按客户和币种从 D1 重算。退出码非零时先暂停正式业务，保留异常编号并查明原因，不要手改账本或钱包。
- 上游只允许名单内域名，不跟随重定向。只接受 8 秒内、最多 64 KiB、HTTP 200 且有指定字段的 JSON。失败退回冻结额。成功结果加密保存 24 小时，过期后停止重放，订单和账本仍保留。
- 三个已发布地址还有单独的结果校验。USGS 必须返回地震列表，事件需含震级、时间、经纬度和深度。空列表有效。人口数据需含五个不同年份的全球人口值。预警总数和地区计数须为非负整数，零条预警有效。结果无法通过校验时，系统退回冻结额并保留失败订单。
- 修改上游 URL 或参数时，核对 [交付校验](../worker/delivery.ts) 和 [回归样本](../tests/delivery.test.mjs)。专用校验只匹配这三个完整地址。新地址使用通用校验，需根据商品承诺单独验证。校验能确认数据的类型和必要字段，无法证明上游的统计值一定准确或最新。
- 超过 120 秒的冻结可由「运营对账」释放。定时器每两分钟最多处理 100 笔、清理 100 条过期结果及 200 条过期会话。积压或调度延迟会增加实际等待时间。按最老冻结时间、笔数和账本确认清空。遇到回执不明时只重试原编号。不要向客户重复入账。

## 发布与回退

在隔离环境使用已审核的同一 Git 提交执行 README 的完整验证，回传 `.cloudflare/output/v1` 并校验 SHA-256。不要把本地状态和认证文件打包。保留来源提交、构建摘要、当前 Worker 版本和 D1 书签。以下命令在持有生产凭据的项目根目录执行。

```sh
DB_ID=c79de75a-93fa-4190-8491-b2798d366f31
cf workers deployments list --worker datasite
cf d1 time-travel get-bookmark "$DB_ID"
cf d1 migrations list "$DB_ID"
node scripts/check-config.mjs no
cf deploy --prebuilt --no-provision --secrets-file .deployment.local --dry-run
```

若有待应用迁移，先审查向后兼容性和停机风险，再用 `cf d1 migrations apply "$DB_ID"` 应用。当前是测试发布，检查脚本期望值为 no。仅当正式前提均已满足并构建正式产物时才改用 yes。发布前核对 Worker 名、D1、正式开关、两个机密绑定和定时任务。不要在未准备好接受流量的版本上发布。

```sh
cf deploy --prebuilt --no-provision --secrets-file .deployment.local
node scripts/check-release.mjs "$EXPECTED_VERSION"
BROWSER_CHANNEL=chrome node scripts/check-public.mjs
npm run reconcile
```

`EXPECTED_VERSION` 是本次部署输出的版本号。发布检查针对当前测试站，会校验正式业务关闭、全量流量版本、资源内容、迁移、健康状态和正式资金记录。公开页面验证不写账。在验收成功后 24 小时内，用 `node scripts/check-delivery.mjs` 只读核对专用测试账号的三个示例商品。它在本机解密保留期内的成功结果，核对订单、来源、内容和扣款，只输出汇总。

以下命令会写入专用测试账本，适用于已初始化的测试站。

| 命令 | 影响 |
| --- | --- |
| `node scripts/catalog.mjs` | 添加或核对三个测试商品。会重新发布已下架的同名示例，日常部署无需执行。 |
| `BROWSER_CHANNEL=chrome node scripts/check-transfer.mjs` | 用现有测试客户和运营账号在两个独立会话发放 0.03 测试点。 |
| `npm run smoke` | 给测试客户入账 0.12 测试点。检查流水、并发、真实上游、撤销和独立账务。不要与同一钱包的其他写入并行。 |
| `node scripts/recovery-check.mjs begin` | 给测试客户入账 0.03 测试点并直接向 D1 写入对应冻结，模拟中断。须先有测试钱包及 tmp 目录。仅在验收时使用。 |
| `node scripts/recovery-check.mjs check` | 读取同一笔冻结。退出码 2 表示等待定时器，成功后复查一次并再次独立核账。 |

回退前先在后台暂停正式收款和商品。用已验证的兼容版本替换下方变量并预演。审核预演后才能移除 dry-run 执行。Worker 版本回退不撤销 D1 写入。回退后再次确认静态资源、触发器、密钥、锁定状态和账本。若数据受损，先暂停写入并保存现状。不得用旧快照覆盖已发生的真实交易。

```sh
cf workers deployments create --worker datasite --strategy percentage \
  --versions "[{\"percentage\":100,\"version_id\":\"$PREVIOUS_VERSION\"}]" --dry-run
```
