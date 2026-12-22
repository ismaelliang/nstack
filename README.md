# nstack

个人用的 nat-mode 工作套件。形式对齐 pstack：伞技能 `nat-mode`，兄弟技能放在 `skills/`，playbook 放在入口目录里。

当前实现从 `orca-plugin/nat-mode` 拆出。任务台仍在 `/home/lyc/orca-plugin/task-window`，简报仍写到那里的 `briefs/`。

## 入口

- 技能：`skills/nat-mode/SKILL.md`
- CLI：`./bin/nat`
- 和 pstack 的逐项对比：`docs/pstack-comparison.md`

## 技能

- `nat-mode`：生命周期入口
- `principle-no-hardcoding`：原型也不写死，按真实来源和真实流程走通
- `project-status` / `task-status` / `worktree-status` / `branch-status` / `pr-status`：现状简报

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
