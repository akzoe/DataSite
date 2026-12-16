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
