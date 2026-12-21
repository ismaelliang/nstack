# nat-mode overview

仓库：`/home/lyc/orca-plugin/agent-git-ownership`
test-as-data：通过 1/1

| 任务 | 阶段 | 规格 | 验证 | 证据 | dirty | 不变量 |
| --- | --- | --- | --- | --- | --- | --- |
| branch-proto/companion-link | VerifyRun | 已批准 | Red | Fresh | 0 | 成立 |
| branch-proto/review-workbench | Prototyping | 未批准 | Absent | None | 0 | 成立 |
| branch-proto/sidebar-panels | SpecDraft | 未批准 | Absent | Fresh | 0 | 成立 |
| branch-proto/two-scenarios | Prototyping | 未批准 | Absent | None | 0 | 成立 |
| branch-Yuchen/gannet | Implementing | 未批准 | Absent | None | 0 | 打破 |
| branch-Yuchen/plaice | Implementing | 未批准 | Absent | None | 0 | 打破 |

## 任务细节

### branch-proto/companion-link

- 分支：`proto/companion-link`
- worktree：`/home/lyc/orca-plugin/agent-git-ownership-wt/companion-link`
- HEAD：`3f4ec617b974d3f71e53b0231ad7728e7bf8d658`
- 阶段：VerifyRun
- 验证资产：Absent · 任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红
- 证据：Fresh
- 最近 run：`2026-12-20T0347-green-3f4ec61` @ `3f4ec617b974d3f71e53b0231ad7728e7bf8d658`
- 最近决策：
  - 2026-12-20T03:47:39.725Z request-spec-changes SpecReview -> SpecDraft
  - 2026-12-20T03:47:39.819Z submit-spec SpecDraft -> SpecReview
  - 2026-12-20T03:47:39.908Z approve-spec SpecReview -> VerifyFirst
  - 2026-12-20T03:47:40.034Z observe-red VerifyFirst -> Implementing
  - 2026-12-20T03:47:40.136Z submit-impl Implementing -> VerifyRun

### branch-proto/review-workbench

- 分支：`proto/review-workbench`
- worktree：`/home/lyc/orca-plugin/agent-git-ownership-wt/review-workbench`
- HEAD：`ce46f1c978024d06510fe232e889d9b3e25bbbe0`
- 阶段：Prototyping
- 验证资产：Absent · 任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红
- 证据：None
- 最近决策：无

### branch-proto/sidebar-panels

- 分支：`proto/sidebar-panels`
- worktree：`/home/lyc/orca-plugin/agent-git-ownership-wt/sidebar-panels`
- HEAD：`2ac475e01f7af769688679d31b51a28f4698d42f`
- 阶段：SpecDraft
- 验证资产：Absent · 任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红
- 证据：Fresh
- 最近 run：`2026-12-20T0319-dispatch-2ac475e` @ `2ac475e01f7af769688679d31b51a28f4698d42f`
- 最近决策：无

### branch-proto/two-scenarios

- 分支：`proto/two-scenarios`
- worktree：`/home/lyc/orca-plugin/agent-git-ownership-wt/two-scenarios`
- HEAD：`a8a0029f5e9e5ddbedceccf11a19f3003cc14fcc`
- 阶段：Prototyping
- 验证资产：Absent · 任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红
- 证据：None
- 最近决策：无

### branch-Yuchen/gannet

- 分支：`Yuchen/gannet`
- worktree：`/home/lyc/orca/workspaces/agent-git-ownership/gannet`
- HEAD：`01eb2a0141470c58e913eff041e1f906dcbbd4a8`
- 阶段：Implementing
- 验证资产：Absent · 任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红
- 证据：None
- 最近决策：无

### branch-Yuchen/plaice

- 分支：`Yuchen/plaice`
- worktree：`/home/lyc/orca/workspaces/agent-git-ownership/plaice`
- HEAD：`01eb2a0141470c58e913eff041e1f906dcbbd4a8`
- 阶段：Implementing
- 验证资产：Absent · 任务 worktree 里还没有 verification / testdata / verify-* 资产，视为先红
- 证据：None
- 最近决策：无

## 待人决策

- branch-proto/review-workbench：确认原型方向或放弃
- branch-proto/two-scenarios：确认原型方向或放弃
