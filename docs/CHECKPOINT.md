# DataSite 开发记录

- 2026-12-16 UTC。空目录，新建 Git 仓库。唯一的线上数据库是亚太区 datasite-production。原有 Worker 和数据库未改动。
- 客户选定人工核实到账，后台配置正式货币、收款说明、数据授权和价格。未知信息不作为已确认的真实交易。
- 用户指定 Workers Paid 每月 5 美元。CLI 报付款失败 1211，复查无订阅。只在现有额度内继续，禁止自动重复付款。生产验收和正式收款分开。
- Ubuntu Docker 已实跑 Node 24.24.0、workerd 2026-12-10、Chromium 160。第一次构建因脚本变更和依赖镜像不匹配被拦截，重建匹配镜像。兼容日期与实测运行时对齐。

## 已部署的首个版本

- https://datasite.moneycome.workers.dev 对应 Worker datasite。版本 51d7737a-6bdc-494a-859d-fc89b00cec1c。构建源 f01ac39，Linux 产物 SHA256 为 3bdbb8e9a309edbc4063672db6603bddbe38360c894ec2e058056f81fd6c2991。D1 四个迁移已应用。
- 三个公开测试商品已发布。实际通过注册、手工复核测试点、拒绝重复流水、发放与吊销密钥、真实上游、同号重试、竞争消费、独立核账。见 evidence/live-initial.json。
- 在专用 QA 钱包插入一条冻结请求以模拟中断。定时器于 127 秒后退回 3 个最小单位，随后复查仍然只退一次。见 evidence/recovery.json、evidence/reconcile-initial.json。
- 在 Ubuntu 复现并修复切换回测试版本时的历史收款状态问题。模拟港币环境的双会话 Chromium 测试已验证 10.05 入账、0.29 扣款、9.76 余额。
- 线上凭据仅在 Mac 的忽略文件及 Cloudflare 机密绑定中。恢复工作时保留现有文件，不重复开通套餐或创建同名资源。

## 第二次发布

- 2026-12-16 UTC。构建源 30e10a6d8555f263c9f8ec479f8ba3caa99042d6，Worker 版本 2f5e7648-0fa6-4a81-a347-08917462e4d6，100% 流量。Ubuntu 回传包 SHA-256 为 e7855fbf461bb467e16cdfda24cfe436722bdc0ad89f7204d181c7b2efe2283d。预演和部署均用原生产绑定。上传 gzip 176.10 KiB，启动 58 ms。定时任务每两分钟执行。线上 7 份资源逐字节匹配，四个迁移均应用，无待迁移项。见 [live-version](evidence/live-version.json)。
- [完整 Ubuntu 验收](evidence/ubuntu.json) 用时 160.192 秒，18 项通过，跳过 0。运行两次本地初始化，第二次没有迁移。cf 1.1.0 的本地 query 路由返回 404，改由 Vite 实际读写同一份本地 D1。隔离容器无法读取远端 Request.cf 元数据，开发服务采用默认值。外网、真实 D1 和静态资源由线上单独验证。
- [修复前后实测](evidence/regressions.json) 记录两项失败。丢失回执、刷新、限流后，旧页面产生 3 个请求编号。现版本复用 1 个，只访问上游一次。待审充值期间更换收款说明曾返回 200，现返回 409，并允许先暂停再处理旧申请。模拟正式币种与测试点使用相互独立的密钥和钱包。
- [线上 Chrome](evidence/live-chrome.json) 检查 1440、820、390、320 像素宽度的目录、搜索、弹窗和文档。用本机独立浏览器会话确认 [人工发放](evidence/live-transfer.json) 仅有一笔 0.03 测试点入账。
- [线上工作流](evidence/live-workflow.json) 期初 0.06，人工入账 0.12。6 次并发审核入账 1 次，重复流水被拒绝。8 次同号请求对应 1 单。三个上游各一次共扣 0.06。剩余 0.12 只能再买 4 次 0.03 的调用，12 次竞争结果为 4 成功、8 次 402。D1 独立确认 7 次成功共扣 0.18，期末为 0。吊销后的调用返回 401。
- [运维手册](OPERATIONS.md) 记录密钥保管、正式收款条件、发布、回退、手工复核和恢复。当前没有新收费资源。订阅只读复查仍无 Workers Paid。没有重试付款，未配置虚构的正式收款账号、商业数据授权或售价。
- 扩展测试提交 04d61ed 新增两名运营人员对同一流水和相反审核的并发测试，以及 SQLite 快照重开测试。[20 项全部通过](evidence/ubuntu-extended.json)，没有跳过。未提交的扣款在重开后回滚，账本保护保留。此次按默认延时测试，121 秒实等见上一轮。逐一比较两次生成的 13 个配置、Worker 和静态文件，内容 SHA-256 均一致。
- 对专用 QA 客户再次模拟一次中断。D1 首次核账时[冻结 0.03](evidence/reconcile-held.json)。超过 120 秒后[报告 1 笔超时](evidence/reconcile-overdue.json)，资金差额仍为零。线上定时器在 [192 秒后退回一次](evidence/recovery-final.json)，没有扣款。复查结果相同。[最终独立核账](evidence/reconcile-final.json) 累计入账 0.33，消费 0.30，可用 0.03，冻结 0。差额、过期、重复流水、未审申请、外键错误均为 0。全部是测试点。
- [独立编译开关](evidence/ubuntu-bindings.json) 验证在隔离容器内设置正式构建标志后，输出能力为 yes，移除后恢复 no。单个 D1、机密绑定、路由和定时器配置前后一致。线上保持 no。可读取 D1 Time Travel 书签。只对本地样本重开数据库，线上未执行恢复覆盖。Worker 流量回退只做 dry-run。
- [专用验证账号收尾](evidence/closed-qa.json) 按最后一笔恢复订单定位对应的测试用户。累计 14 次冻结等于 12 笔扣款加 2 笔退回。未撤销密钥数、有效会话数和其他币种分录数均为 0。
