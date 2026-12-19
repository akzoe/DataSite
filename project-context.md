# Project context

## Large goal

把 DataSite 做成能收钱的 API 商店：外部开发者买月会员积分，调用搜索与采集接口，系统交付结果并记账。工程底座已完成。正式销售闭环未完成。

## Success condition

第一个非本站账号真实买一档会员（付款审核入账），用积分成功调用一单且交付结果，对账零差异。2026-12-19 生产核对：付费账号 0，USD 调用 0，真实入账 0。

## Decisions

- 收费模式是月会员积分加超额：细节与数值以 [资金与报表](docs/CONTRACTS.md#资金与报表) 和代码为准，本页只引用不复述。
- 正式收款的前提在[发布手册](docs/OPERATIONS.md#发布与回退)：Workers Paid 生效、构建开关、收款开关逐项满足才开放。当前状态以环境和 `settings` 为准，本页不保存副本。
- 优先级按杠杆取舍：已验收价值除以人的活跃分钟。定义见 [preferences.md](preferences.md)。
- 价格、授权和不可逆数据处理由站点所有者确认。规则源头是 [AGENTS.md](AGENTS.md)。

## References

- 当前计划：[商业化上线](plans/commercial-launch.plan.md)
- 实现与回归：[CONTRACTS.md](docs/CONTRACTS.md)
- 商业验证口径：[COMMERCIAL.md](docs/COMMERCIAL.md)
- 开发记录：[CHECKPOINT.md](docs/CHECKPOINT.md)

## Tracker

- 无外部 tracker。进度看本分支提交和 CHECKPOINT。
- 线上版本 `8b62b5a4`（提交 `e8df1e4`，100% 流量）。其后 `7488207` 只改公开检查脚本。

## Local

Local means the user's computer.

- Current branch: `feat/en-us-storefront`
- Uncommitted changes: 9 个文件的社交登录改动是他人在写的工作（2026-12-19 起）。保留它们。别提交、别还原、别上线。
- Running processes: 无已知。

恢复或交接任务时逐项核对 Local 与 `git status`。不符就先更新本页，再开始工作。
