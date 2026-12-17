# DataSite

[数据商城](https://datasite.moneycome.workers.dev) · [开发文档](https://datasite.moneycome.workers.dev/#docs) · [运维手册](docs/OPERATIONS.md) · [验收记录](docs/CHECKPOINT.md)

一个 Cloudflare Worker 托管 React 静态页面和 Hono API。一个 D1 保存账号、权限、配置、申请、流水、余额和调用。线上运行不依赖开发电脑或 Ubuntu。

[全部商品](https://datasite.moneycome.workers.dev/#catalog)可按名称、域名或产品 ID 搜索，分类、页码和商品详情均可通过链接分享。[可调用 API](https://datasite.moneycome.workers.dev/#catalog/available) 单独列出已开放的接口。当前仅开放测试点（TST）调用。目录数据产品统一定价为每次成功调用 0.003 USD。信用卡收款尚未启用。请勿付款或提交银行卡信息。

## 网站信息

[关于我们](https://datasite.moneycome.workers.dev/#about) · [隐私政策](https://datasite.moneycome.workers.dev/#privacy) · [服务条款](https://datasite.moneycome.workers.dev/#terms) · [Cookie 政策](https://datasite.moneycome.workers.dev/#cookies) · [版权声明](https://datasite.moneycome.workers.dev/#copyright) · [联系我们](https://datasite.moneycome.workers.dev/#contact)

## 试用

1. 注册时先把邮箱和一次性显示的登录密钥存入密码管理器，再确认创建账号。确认后若断网，先用已保存的密钥登录。邮箱是登录标识，本站不验证邮箱归属，不提供邮件找回。
2. 打开控制台，领取 1.00 测试点。也可选择「申请测试点」，由运营人员审核。测试点没有现金价值。
3. 创建测试 API 密钥。密钥只显示一次。打开 API 目录，选择接口并输入密钥。也可在自己的服务端设置环境变量 `DATASITE_KEY`，用下面的命令调用。
4. 在控制台用请求编号或订单编号查扣款。密钥遗失时，撤销旧密钥并重新创建。

```sh
REQUEST_ID=$(uuidgen)
curl https://datasite.moneycome.workers.dev/v1/population \
  -H "Authorization: Bearer $DATASITE_KEY" \
  -H "Idempotency-Key: $REQUEST_ID" \
  -H "Content-Type: application/json" \
  -d '{}'
```

同一业务请求只生成一次编号。同一账号、同一币种下，请求编号跨密钥和商品共用，不能换密钥或商品复用。断网、503、429 或 409 `in_progress` 后，用原密钥、原编号和原参数重试 curl 这一部分。换编号会创建新订单。页面试用仅在当前标签页的会话存储中保留未确认的编号，重试时需重新提供原参数和密钥。

| 接口 | 来源 | 每次成功扣除 | 结果字段 |
| --- | --- | ---: | --- |
| `GET / POST /v1/earthquakes` | USGS | 0.03 测试点 | `data.features` |
| `GET / POST /v1/population` | World Bank | 0.02 测试点 | `data[1]` |
| `GET / POST /v1/weather-alerts` | NOAA / NWS | 0.01 测试点 | `data.total` |

`GET /api/catalog` 的 `directoryOffer` 给出统一单价，`products` 返回当前可调用商品和价格。`directoryUrl` 指向[公开目录](https://datasite.moneycome.workers.dev/directory.json)，按产品标识区分同一数据源的不同操作。`products` 中的 `directoryId` 与公开目录的 `id` 对应。仅展示的条目没有调用路径。已开放的商品均支持 GET 和 POST，两种方式共用同一订单和扣费规则。都必须提供 Authorization 和 Idempotency-Key 请求头。请求编号长 8 至 96 个字符，建议使用 UUID。无参数时 GET 直接请求路径，POST 发送 `{}`。有参数时 GET 追加经过 URL 编码的 `?value=HK`，POST 发送 `{"value":"HK"}`。密钥只放请求头，敏感参数用 POST。普通参数支持中文，最长 80 个字符。请求体上限是 8 KiB。

目录商品在运营后台按需添加，结果位于 `data.result`。搜索类传关键词或商品指定参数。采集器的 `value` 为单条输入的 JSON 字符串，如 `{"value":"{\"keyword\":\"咖啡\"}"}`。市场数据集的 `value` 为单条筛选条件的 JSON 字符串，如 `{"value":"{\"name\":\"name\",\"operator\":\"includes\",\"value\":\"Acme\"}"}`。输入字段随商品变化，详见[接入说明](docs/OPERATIONS.md#bright-data)。

成功响应包含 `requestId`（订单编号）、`product`、`currency`、`charged`、`source` 和 `data`。金额使用整数，USD 按千分之一美元记账，其他币种和测试点按百分之一记账。按 `charged / unitsPerCurrency` 换算。比如 `charged: 3` 在 USD 下代表 0.003 美元， `charged: 2` 代表 0.02 测试点。重复返回的原收据仍显示原价，响应头 `Idempotency-Replayed: true` 表示重放。

| 状态 | 处理 |
| --- | --- |
| 400 / 413 / 415 | 检查参数、请求体大小和内容类型。 |
| 401 / 402 / 404 | 检查密钥、可用余额、商品状态和币种。 |
| 409 | `in_progress` 按 Retry-After 重试。`idempotency_conflict` 表示编号和原请求不匹配。 |
| 410 | 原结果已满 24 小时。仍可查原收费，不会重复扣款。 |
| 502 | 上游失败、数据格式不符或冻结过期，已退回冻结额。确需重新调用时另建请求。 |
| 429 / 503 | 等待后重试原请求。无法确定结果时，先核对订单。 |

## 开发与复测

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
```

首个命令会在本地建立临时客户并核对测试点。日常运行 `npm test` 会先重新构建，避免测试旧产物。完整验证生成类型、检查 TypeScript、构建 Worker 和前端，然后用 Miniflare、D1、SQLite 与 Chromium 运行测试。开启 `DATASITE_FULL_DELAY` 会额外等待 121 秒再验证扣款失败后的恢复。测试中出现的写入失败是故障注入，结果以断言和退出码为准。

后端使用 Zod 校验输入，Better Auth 和 Drizzle 管理用户与会话。账务使用参数化 D1 SQL 和触发器。前端使用 Vite、React、Tailwind 和 Radix Dialog。目录 `migrations/` 是数据库变更的唯一来源。详见[运行与故障处理](docs/OPERATIONS.md)。

在 30 天调查期内成功试用指定公开商品后，符合条件的账号可在控制台自愿参加[价格调查](docs/COMMERCIAL.md)，也可撤回答案。调查不会创建订单或收款。
