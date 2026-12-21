# nat-mode 功能补齐总结

日期：2026-12-20

这次先不管集成面板。`/lifecycle` 页保持不动。补的是 nat-mode 还缺的可执行功能：状态机动作、不变量、路径门禁、证据索引、overview、角色说明和缺的 playbook。

## 目标

把 human-agent 任务生命周期里还没落地的 0 到 1 功能补成 agent 能反复跑的 CLI 和 canonical 文件。已有 Git Brief 面板、PR 准备、PR 审核、Workbench 继续保持原样。

## 上次原型已经有的

- `nat status / check / evidence / brief / lifecycle / gate / dispatch / testdata`
- 一份 worktree fixture + oracle 的 test-as-data
- `/nat-mode` 入口和 5 份前期 playbook
- 证据 `run_meta.json` 绑定 commit

这些能跑，但状态机不完整，不变量没有变成检查，证据没有索引，人也没有 overview。

## 这次补上的功能

### 1. 完整生命周期动作

`nat gate` 现在覆盖 `Workflow.tla` 的动作：

| 动作 | 角色 | 从 | 到 |
| --- | --- | --- | --- |
| `confirm-direction` | human | Prototyping | SpecDraft |
| `drop-prototype` | human | Prototyping | Rejected |
| `submit-spec` | lead | SpecDraft | SpecReview |
| `request-spec-changes` | human | SpecReview | SpecDraft |
| `reject-spec` | human | SpecReview | Rejected |
| `approve-spec` | human | SpecReview | VerifyFirst |
| `observe-red` | verifier | VerifyFirst | Implementing |
| `submit-impl` | dev | Implementing | VerifyRun |
| `mark-green` | verifier | VerifyRun | PRReview |
| `verify-fail` | verifier | VerifyRun | Implementing |
| `push-to-pr` | dev | PRReview | PRReview |
| `request-changes` | human | PRReview | Implementing |
| `human-merge` | human | PRReview | Merged |

角色对不上会拒绝。例如 `submit-spec --role dev` 退出码 1。

### 2. 四条不变量变成 `nat guard`

- `SpecGate`：进入 VerifyFirst 及之后必须已批准规格
- `ChecksBeforeDev`：进入 Implementing 及之后必须先观察到红
- `NoMergeWithoutFreshGreen`：Merged 必须绿验证且证据新鲜
- `NoProtoDirectMerge`：`proto/*` 不能合并

`nat check` 现在同时给出项目检查、testdata、guard、verification 状态。

### 3. 路径门禁

- dev 不能改 `verification/`、`testdata/`、`fixtures/`、`oracle/`、`verify-*`
- verifier 不能改产品代码

命令：`nat guard --task <id> --role dev|verifier`

### 4. 验证先行

`nat verify --task <id>` 查看现场验证资产。

- 没有 `verification/`、`testdata/`、`verify-*` 时记为 `Absent`，视为先红
- `observe-red` 要求先红成立
- `mark-green` 要求验证资产存在且 testdata 通过

### 5. 证据与决策留痕

- `run_meta.json` 增加 `dirtyDiffSha256`
- dirty 时保存 `diff.patch`
- `evidence/index.jsonl` 追加每次运行
- 关卡写入 `data/decisions.tsv`
- 派工把 brief 写成 `brief.md`

### 6. 人看的 overview

`nat overview` 从 lifecycle、证据、testdata、决策生成 markdown 表，不靠手写副本。

### 7. 软层补件

- playbook：`multi-phase-plan`、`verification-change`
- 角色说明：`skills/nat-mode/agents/{lead,dev,verifier,reviewer}.md`
- 规格模板：`skills/nat-mode/templates/spec.md`
- `nat worktree`、`nat decisions`

## 实跑结果

仓库：`/home/lyc/orca-plugin/agent-git-ownership`

- `nat testdata run`：通过 1/1
- `nat guard --task branch-proto/companion-link --role dev`：不变量成立
- 角色拒绝：dev 不能 `submit-spec`
- 在 `branch-proto/companion-link` 上走通：确认方向 → 提交规格 → 要求改规格 → 再提交 → 批准 → 观察红 → 提交实现
- `mark-green` 被拒绝，因为该 worktree 还没有 verification 资产
- `proto` 合并在不变量里判定失败
- path-guard 对 `testdata/oracle/x.json` 拒绝 dev，对 `src/app.ts` 拒绝 verifier
- `nat check`：testdata 通过，guard 通过，tsc 因本地未安装跳过，现有 `*.test.ts` 仍因依赖 `orca/testing` 失败

验证时把 `branch-proto/companion-link` 推进到了 `VerifyRun`。`branch-proto/sidebar-panels` 仍停在上次面板验证留下的 `SpecDraft`。

## 怎么跑

```bash
NAT=/home/lyc/nstack/bin/nat
$NAT status
$NAT overview
$NAT guard --task branch-proto/companion-link --role dev --json
$NAT verify --task branch-proto/companion-link --json
$NAT brief --role verifier --task branch-proto/companion-link
$NAT decisions --json
```

人看的当前表：`$NAT overview`

## 这次明确没做的

- 不改 `/lifecycle` 集成面板
- 不升级 Git Brief 任务图、侧栏、审核、PR 准备、PR 审核、Workbench
- 不把 Git Brief 自己的 `orca/testing` 测试改成可在任务台外跑
- 不把 `proto/*` 原型分支做成可合并生产分支

## 路径

- CLI：`/home/lyc/nstack/bin/nat`
- 总结：`/home/lyc/nstack/SUMMARY.md`
- markmap 源：`/home/lyc/nstack/MARKMAP.md`
- 决策：`/home/lyc/nstack/data/decisions.tsv`
- 证据索引：`/home/lyc/nstack/evidence/index.jsonl`
