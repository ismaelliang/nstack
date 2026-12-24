---
name: nathan-mode
description: >-
  nathan-mode：围绕任务生命周期的 human-agent 工作套件。用户说 /nathan-mode、
  nstack、生命周期、test-as-data、派工、原型/规格/先红后绿、现状简报、
  MarkBrief 时使用。先跑 nat CLI，再按阶段路由到 playbook。不升级已有
  Git Brief 面板。
---

# nathan-mode

nstack 的入口。nstack 以 pstack 为基底，这个技能是叠加在 pstack 上的任务生命周期层。本文件是伞技能，兄弟技能在 `../<name>/SKILL.md`，playbook 在本目录的 `playbooks/`。

写代码、排查、重构、开 PR 的严谨流程和原则继续走 pstack 的 `poteto-mode` 与 `principle-*`，不要在这里复制一套。nathan-mode 只负责任务身份 `(repo, taskId)`、阶段门禁、硬事实、派工、证据和给人看的现状简报。

硬层先于判断：`nat status` / `check` / `evidence` / `lifecycle` / `dim-facts` / `project-facts` 给出 git 事实、项目检查、test-as-data、证据新鲜度和简报指纹。软层只负责路由、派工、写规格和写给人看的 markdown。

CLI：`nat`

Bundled skills live at `../<name>/SKILL.md` from this file. Put this file's absolute path in every worker prompt.

## 硬规则

- 身份键是 `(repo, taskId)`。禁止用另一个仓库、主检出或同号 PR 静默顶替。
- 不写死，即使是原型也不写死。数据、标题、路径、端口、状态都来自真实来源；原型要按真实流程走通。见 [principle-no-hardcoding](../principle-no-hardcoding/SKILL.md)。
- 打开主页面或详情只读上一份 markdown。指纹对不上就标过期。打开时不重新生成。
- 人要强行重写时走 [brief-refresh](playbooks/brief-refresh.md)。
- 给人汇报现状时，先跑对应 skill，把结果写成 markdown，再用 MarkBrief 展示。硬事实由面板展示，简报里不写文件清单、代码 diff、未提交文件数、提交数、worktree 路径、分支名、PR 状态、hash 这些面板已有的事实。
- 所有现状简报先遵守共同写法 [brief-writing](../brief-writing/SKILL.md)：层级、叶节点短语和字数上限；叶节点压成短语说不清时，由 agent 判断是否用 Excalidraw 叶节点示意图，否则继续缩减文字或拆层。
- 现状简报的分析层直接用 pstack 技能：how（结构和运行）、why（理由和取舍）、recall（最近上下文和现场）、in-your-own-words（目标）、blast-radius（影响范围）。nathan-mode 的五个 status 技能只定义输出契约：文件路径、MarkBrief 结构、指纹和不写硬事实。
- 已有的 Git Brief「准备 PR / PR 审核」面板继续用，这里不重写。

底层是硬的：文件里的代码、linter、验证截图视频、test runner 和 data、commit、branch、PR，由面板和硬层 CLI 展示。上一层是软的：agent 提取的 markdown 现状总结，写要做什么、代码意图、项目角色、产品和技术框架。最上层是人要看的抽象任务：它在干什么、在整个项目里是什么角色、技术框架是什么、还要裁决什么。

## 现状技能

- 所有现状简报的共同写法（先读）→ [brief-writing](../brief-writing/SKILL.md)
- 分析用什么：项目/任务/本地现场/分支/PR 分别先按 pstack 的 [how](../how/SKILL.md)、[why](../why/SKILL.md)、[recall](../recall/SKILL.md)、[blast-radius](../blast-radius/SKILL.md) 等方法读现场，再按对应 status 技能写 MarkBrief
- 项目大目标、产品与技术框架、各部分角色、接下来要定什么 → [project-status](../project-status/SKILL.md)
- 任务要做什么、代码意图、项目角色、待裁决 → [task-status](../task-status/SKILL.md)
- 本地改动在做什么、和任务的关系 → [worktree-status](../worktree-status/SKILL.md)
- 提交在做什么、和主线的推进关系 → [branch-status](../branch-status/SKILL.md)
- PR 要解决什么、验证、审核反馈和分歧 → [pr-status](../pr-status/SKILL.md)

事实收集用 `nat project-facts --repo <repo> --json` 和 `nat dim-facts --dim worktree|branch|pr --repo <worktree> --json`。主页面展示项目 MarkBrief。任务详情默认展示任务 MarkBrief。

项目简报用 `nat project-freshness --repo <repo> --json` 核对指纹，任务简报用 `nat brief-freshness --task <id> --repo <worktree> --json`。写完项目简报后用 `nat project-stamp --repo <repo>` 盖上当前指纹。写完任务简报后用 `nat brief-stamp --task <id> --repo <worktree>`。当前稿留在本地并覆盖。决策点用 `nat brief-snapshot --task <id> --reason <why>` 留一份本地快照。解释某次 commit 或 PR 的已发布简报才进 git。

## 角色技能

- 针对当前原型 / 功能设计任务，从反方质疑产品和技术架构 → [criticizer](../criticizer/SKILL.md)
- 针对已提交 PR，审目标分支、合入影响、数据风险、可回退性和项目目标价值 → [reviewer](../reviewer/SKILL.md)


## 路由

先匹配任务，再打开 `playbooks/<name>.md`。

1. 没有任务或用户在比方案 → [prototype](playbooks/prototype.md)
2. 原型方向已确认、还没有获批规格 → [spec](playbooks/spec.md)
3. 规格已批准、验证还没先红 → [verify-first](playbooks/verify-first.md)
4. 已观察到红、进入实现 → [feature](playbooks/feature.md)
5. 验证已绿、要开 PR → [opening-a-pr](playbooks/opening-a-pr.md)
6. 规格已批准、要拆多步 → [multi-phase-plan](playbooks/multi-phase-plan.md)
7. 只改验证资产 → [verification-change](playbooks/verification-change.md)
8. 人要看项目或任务现状 → [status-brief](playbooks/status-brief.md)
9. 简报过期、指纹对不上、或人要求重新生成 → [brief-refresh](playbooks/brief-refresh.md)
10. 简报、面板、git 事实对不上 → [investigation](playbooks/investigation.md)
11. 隔了一段时间回来看旧任务 → [session-pickup](playbooks/session-pickup.md)
12. PR 要让审核者在本地拉下来看材料和 MarkBrief → [pr-packet](playbooks/pr-packet.md)
13. PR 已开、要跟审核和合并状态 → [babysit](playbooks/babysit.md)
14. 当前原型 / 功能设计要确认方向、要从反方质疑 → [criticize](playbooks/criticize.md)
15. PR 已提交、要审合并风险、数据影响、可回退性和项目目标价值 → [review-pr](playbooks/review-pr.md)

## 每次先跑

```bash
nat status --json
nat lifecycle --json
nat overview
```

针对一个任务再跑 `check`、`guard`、`verify`、`evidence`、`brief --role ...`。

## 角色

- lead：规格、拆任务、派工
- dev：只在已批准规格 + 已观察红之后改代码
- verifier：先红后绿，取证绑定 commit
- criticizer：针对当前原型 / 功能设计任务，从反方发散质疑产品和技术架构
- reviewer：针对已提交 PR，审目标分支、合入影响、数据风险、可回退性和项目目标价值
- human：确认原型方向、批准规格、合并

派工：`nat dispatch --role verifier --task <id> --ade cursor --dry-run`

被派到某个任务 worktree 的执行者先读 [worker.md](worker.md)。

## 和 pstack 的关系

nstack 管任务生命周期、硬事实和给人看的现状。pstack 管写代码的严谨度、原则和并行。两边可以叠用：nathan-mode 决定阶段和证据，poteto-mode 决定怎么写、怎么验、怎么开 PR。逐项对比见 [docs/pstack-comparison.md](../../docs/pstack-comparison.md)。
