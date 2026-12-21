---
markmap:
  maxWidth: 380
  initialExpandLevel: 3
  colorFreezeLevel: 2
---

# nat-mode 功能补齐

## 这次范围
- 补功能
  - 状态机
  - 不变量
  - 证据链
- 先不动
  - lifecycle 页
  - Git Brief
- 交付
  - markdown 总结
  - markmap brief

## 硬层
- nat CLI
  - status check evidence
  - guard verify overview
- test as data
  - fixture
  - runner
  - oracle
- 项目检查
  - tsc 未安装则跳过
  - 旧测试仍依赖 orca
- 证据
  - run_meta
  - index.jsonl
  - dirty diff

## 软层
- nat-mode 入口
  - 按阶段路由
  - 先跑 CLI
- playbook
  - prototype spec
  - verify-first feature
  - opening-a-pr
  - multi-phase-plan
  - verification-change
- 角色
  - lead 写规格
  - dev 只改实现
  - verifier 独占验证
  - reviewer 看新鲜证据

## 状态机
- 原型
  - 确认方向
  - 放弃原型
- 规格
  - 提交
  - 改回
  - 批准
- 验证
  - 先红
  - 转绿
  - 失败打回
- 合并
  - 人审
  - 新鲜绿证
  - proto 禁合

## 门禁
- SpecGate
  - 未批规格
  - 不能实现
- ChecksBeforeDev
  - 未见红
  - 不能提交
- FreshGreen
  - 证据过期
  - 不能合并
- 路径
  - dev 禁改验证
  - verifier 禁改产品

## 实跑
- testdata
  - 1/1 通过
- companion-link
  - 走到 VerifyRun
  - 转绿被拒
- 角色
  - dev 不能交规格
- check
  - guard 通过
  - 项目测试失败

## 仍未做
- 面板
  - lifecycle 页
  - Git Brief 升级
- 项目测试
  - 脱离 orca 运行
- 生产合并
  - proto 分支
