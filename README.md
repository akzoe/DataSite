# DataSite

[数据商城](https://datasite.moneycome.workers.dev) · [开发文档](https://datasite.moneycome.workers.dev/#docs) · [运维手册](docs/OPERATIONS.md) · [验收记录](docs/CHECKPOINT.md)

一个 Cloudflare Worker 托管 React 静态页面和 Hono API。一个 D1 保存账号、权限、配置、申请、流水、余额和调用。线上运行不依赖开发电脑或 Ubuntu。

[全部商品](https://datasite.moneycome.workers.dev/#catalog)可按名称、域名或产品 ID 搜索，分类、页码和商品详情均可通过链接分享。[可调用 API](https://datasite.moneycome.workers.dev/#catalog/available) 单独列出已开放的接口。当前仅开放测试点（TST）调用。搜索与采集器共 1,931 个试用接口，每次成功扣 0.01 测试点。全站累计 1,000 次，每账号 10 次，受理后失败仍计次数。正式收费为月会员积分制：5,000 积分 19.99 USD/月、25,000 积分 99.99 USD/月、50,000 积分 199.99 USD/月，1 积分抵 1 次成功调用，积分购买后 30 天到期并重置；超出积分的调用按每次 0.005 USD 从 USD 余额扣除。信用卡收款尚未启用。请勿付款或提交银行卡信息。

## 网站信息

[关于我们](https://datasite.moneycome.workers.dev/#about) · [隐私政策](https://datasite.moneycome.workers.dev/#privacy) · [服务条款](https://datasite.moneycome.workers.dev/#terms) · [浏览器存储政策](https://datasite.moneycome.workers.dev/#cookies) · [版权声明](https://datasite.moneycome.workers.dev/#copyright) · [联系我们](https://datasite.moneycome.workers.dev/#contact)

## 试用

1. 在商城搜域名或数据对象，例如 [Amazon](https://datasite.moneycome.workers.dev/sites/amazon.com)。直接输入 `/v1/try-google` 或完整的产品 ID 会打开对应操作。可从 [Google 网页搜索](https://datasite.moneycome.workers.dev/apis/try-google)、[Amazon 商品详情](https://datasite.moneycome.workers.dev/apis/try-amazon-com-cce8e72b4996)、[GitHub 文件](https://datasite.moneycome.workers.dev/apis/try-github-com-8c3afaf3d274) 开始。
2. 在接口页填写参数，检查代码和返回字段。点击「注册并试用」，保存登录密钥并确认注册。原页可以领取 1.00 测试点并创建 API 密钥。先保存 API 密钥，确认后自动填入当前调试表单。也可在终端设置 `DATASITE_KEY`，运行页面生成的 cURL、Python 或 JavaScript 示例。
3. 查看返回值和扣费。点击订单号可查账本及失败原因。控制台支持按请求编号、订单号或接口路径查单。成功结果自结算起可在订单页重取 24 小时。重取不增加费用和次数。
4. 在「控制台 → 账号与安全」生成并单独保存一次性恢复密钥。登录密钥遗失时，在登录页选择「使用恢复密钥」。邮箱验证由管理员人工发送验证码，验证不授予账号恢复权限。API 密钥可单独轮换和撤销。

以下命令调用公开的人口接口。搜索和采集器的请求示例随页面参数更新。

```sh
REQUEST_ID=$(uuidgen)
curl https://datasite.moneycome.workers.dev/v1/population \
  -H "Authorization: Bearer $DATASITE_KEY" \
  -H "Idempotency-Key: $REQUEST_ID" \
  -H "Content-Type: application/json" \
  -d '{}'
```

同一业务请求只生成一次编号。同一账号、同一币种下，请求编号跨密钥和商品共用，不能换密钥或商品复用。断网、503、429 或 409 `in_progress` 后，用原密钥、原编号和原参数重试 curl 这一部分。换编号会创建新订单。页面试用仅在当前标签页的会话存储中保留未确认的编号，重试时需重新提供原参数和密钥。

| 接口                            | 来源       | 每次成功扣除 | 结果字段        |
| ------------------------------- | ---------- | -----------: | --------------- |
| `GET / POST /v1/earthquakes`    | USGS       |  0.03 测试点 | `data.features` |
| `GET / POST /v1/population`     | World Bank |  0.02 测试点 | `data[1]`       |
| `GET / POST /v1/weather-alerts` | NOAA / NWS |  0.01 测试点 | `data.total`    |

`GET /api/catalog` 的 `directoryOffer` 给出正式单价，`products` 返回当前可调用商品和价格。`directoryUrl` 指向[公开目录](https://datasite.moneycome.workers.dev/directory.json)，按产品标识区分同一数据源的不同操作。`products` 中的 `directoryId` 与公开目录的 `id` 对应。仅展示的条目没有调用路径。已开放的商品均支持 GET 和 POST，两种方式共用同一订单和扣费规则。都必须提供 Authorization 和 Idempotency-Key 请求头。请求编号长 8 至 96 个字符，建议使用 UUID。无参数时 GET 直接请求路径，POST 发送 `{}`。有参数时 GET 追加经过 URL 编码的 `?value=HK`，POST 发送 `{"value":"HK"}`。密钥只放请求头，敏感参数用 POST。普通参数支持中文，最长 80 个字符。请求体上限是 8 KiB。

搜索和采集器的结果位于 `data.result`。搜索类传关键词或指定参数，最长 512 个字符。采集参数最长 4,096 个字符。采集器的 `value` 为单条输入的 JSON 字符串，如 `{"value":"{\"keyword\":\"咖啡\"}"}`。

成功响应包含 `requestId`（订单编号）、`product`、`currency`、`charged`、`source` 和 `data`。金额使用整数，USD 按千分之一美元记账，其他币种和测试点按百分之一记账。按 `charged / unitsPerCurrency` 换算。比如 `charged: 5` 在 USD 下代表 0.005 美元， `charged: 2` 代表 0.02 测试点。会员积分调用的回执为 `charged: 0` 并带 `points: 1`。重复返回的原收据仍显示原价，响应头 `Idempotency-Replayed: true` 表示重放。

| 状态            | 处理                                                                                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400 / 413 / 415 | 查看 `field` 和 `reason`，核对参数、正文大小及 Content-Type。校验被拒时 `charged` 和 `attempts` 均为 0。                                                         |
| 403             | 查看 `trial_limit` 或 `sponsorship_exhausted`。追加测试点不会恢复次数。                                                                                          |
| 401 / 402 / 404 | 检查密钥、可用余额、商品状态和币种。                                                                                                                             |
| 409             | `in_progress` 按 Retry-After 重试。`idempotency_conflict` 表示编号和原请求不匹配。                                                                               |
| 410             | 原结果已满 24 小时。仍可查原收费，不会重复扣款。                                                                                                                 |
| 502             | 核对 `reason`、`requestId`、退回金额 `released` 和原订单占用的 `attempts`。无可交付记录时为 `no_results`。已失败订单用原编号取回同一收据，重新调用请另用新编号。 |
| 429 / 503       | 等待后重试原请求。无法确定结果时，先核对订单。                                                                                                                   |

## 开发与复测

维护现有功能先从[任务索引](AGENTS.md)定位实现、影响范围和回归用例。日常检查与发布验收的区别见[运行与验收](docs/CONTRACTS.md#运行与验收)。

使用项目锁定的 Node 24、npm 和 Cloudflare CLI。使用一次性开发环境时先安装依赖和 Chromium。

```sh
npm ci
npx playwright install chromium
npm run setup
npm run dev
```

`npm run setup` 创建本地开发密钥并只迁移本地 D1。可重复运行。全新目录没有线上账号、商品或真实余额。使用下面的命令检查本地开发和完整构建。

```sh
node scripts/verify-dev.mjs
DATASITE_FULL_DELAY=1 npm run verify
node scripts/measure-history.mjs
```

首个命令会在本地建立临时客户并核对测试点。日常运行 `npm test` 会先重新构建，避免测试旧产物。完整验证生成类型、检查 TypeScript、构建 Worker 和前端，然后用 Miniflare、D1、SQLite 与 Chromium 运行测试。开启 `DATASITE_FULL_DELAY` 会额外等待 121 秒再验证扣款失败后的恢复。PR 流水线运行 `npm run verify:overlap`，在至少两个可用 CPU 时把这段真实等待与其余串行测试重叠；本地非 CI 环境在主机繁忙时回落串行。发布验收仍运行上面的串行命令。测试中出现的写入失败是故障注入，结果以断言和退出码为准。

后端使用 Zod 校验输入，Better Auth 和 Drizzle 管理用户与会话。账务使用参数化 D1 SQL 和触发器。前端使用 Vite、React、Tailwind 和 Radix Dialog。目录 `migrations/` 是数据库变更的唯一来源。详见[运行与故障处理](docs/OPERATIONS.md)。

客户在「用量与账单」按 UTC 月、接口或密钥查用量，下载分币种月结汇总。运营人员可按权限查客户、订单、成本和操作审计。目录发布、回滚、暂停和账务核对见[运维手册](docs/OPERATIONS.md)。

搜索与采集的每千次 3 USD 和原三项公开来源的每千次 10 USD [价格调查](docs/COMMERCIAL.md)各有 30 天窗口。符合条件的账号可在控制台选择或撤回答案。调查不会创建订单或收款。
