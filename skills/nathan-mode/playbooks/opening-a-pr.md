# opening-a-pr

**证据新鲜且验证为绿时，才进入 PR。**

1. `nat evidence --task <id> --json`，必须是 `Fresh`。
2. `nat check --task <id> --json`，项目检查和 testdata 都要过。
3. worktree 必须干净。dirty 时先提交或丢弃，再重新取证。
4. 已有 Git Brief「准备 PR」面板继续用来写 PR 材料。本 playbook 不替换它。
5. 审核者要在本地拉下来看材料和 MarkBrief 时，再走 [pr-packet](pr-packet.md)。
6. 人合并前：`nat gate --task <id> --action human-merge`（只记录合并批准并校验 PR 是 open；不会把阶段提前写成 Merged。人在 GitHub 合并后，刷新 lifecycle 会观察到 PR merged 并对账到 Merged，记录 mergeVia=gate|bypass）

`proto/*` 分支默认不合并。开 PR 不等于开始 babysit。PR 开出后要跟状态，走 [babysit](babysit.md)。

**回复：** PR 链接、证据是否 Fresh、人现在要审什么。
