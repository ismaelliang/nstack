# pstack（个人 fork）

nstack 仓库里的 pstack 个人 fork。以 pstack 0.15.51 为基底，保留 poteto-mode、原则库、playbooks、subagents 和模型配置，再叠加 nathan-mode 的任务生命周期、硬事实、现状简报和任务台宿主。

上游说明和同步方式见 `UPSTREAM.md`；上游 README 保存在 `docs/upstream-pstack-README.md`。

## 怎么用

- 写代码、排查、重构、开 PR：继续用上游的 `/poteto-mode` 和 `skills/principle-*`。
- 任务生命周期、阶段门禁、派工、证据、现状简报、MarkBrief：用 `nathan-mode`（`skills/nathan-mode/SKILL.md`）。
- 两层的边界：pstack 管“怎么把代码做对”，nathan-mode 管“这件事在项目里走到哪、硬事实是什么、给人看什么现状”。不在 nstack 里复制原则库。
- CLI：`./bin/nat`
- 与 pstack 的逐项对照：`docs/pstack-comparison.md`

## 个人增量

- `nathan-mode`：生命周期入口
- `principle-no-hardcoding`：原型也不写死，按真实来源和真实流程走通
- `project-status` / `task-status` / `worktree-status` / `branch-status` / `pr-status`：现状简报
- `criticizer` / `reviewer`：反方质疑与 PR 审核角色
- `bin/`、`lib/`、`panel/`：`nat` CLI、生命周期存储、生命周期面板
- `data/`、`evidence/`、`testdata/`、`plans/`、`docs/verify/`：本机状态与验证

## CLI

```bash
./bin/nat status
./bin/nat check --task branch-proto/sidebar-panels --json
./bin/nat testdata run --json
./bin/nat evidence --task branch-proto/sidebar-panels --json
./bin/nat brief --role verifier --task branch-proto/sidebar-panels
./bin/nat lifecycle --json
./bin/nat dispatch --role verifier --task branch-proto/sidebar-panels --ade cursor --dry-run --json
./bin/nat guard --task branch-proto/sidebar-panels --role dev --json
./bin/nat verify --task branch-proto/sidebar-panels --json
./bin/nat overview
./bin/nat worktree --json
./bin/nat decisions --json
./bin/nat dim-facts --dim worktree --repo /home/lyc/orca-plugin --json
./bin/nat project-facts --repo /home/lyc/orca-plugin --json
```

## 面板

任务图：`http://127.0.0.1:8770/?tab=taskgraph&repo=nstack`

任务窗口 `/lifecycle` 仍由任务台托管本仓库的 `panel/`。Git Brief 仍在任务图页。

## 数据

- `testdata/fixtures` + `testdata/oracle`：test-as-data
- `data/lifecycle.json`：阶段与关卡
- `evidence/<task>/<run>/run_meta.json`：绑定 commit 的证据
