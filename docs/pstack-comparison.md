# nstack 和 pstack 对比

对照源：本机 pstack `~/.cursor/plugins/local/pstack`，入口是 `skills/poteto-mode/SKILL.md`。nstack 入口是 `skills/nat-mode/SKILL.md`。

两边都是伞技能加兄弟技能，playbook 挂在入口目录里。差别在管什么：pstack 管写代码的严谨度、原则、并行和交付；nstack 管任务生命周期、硬事实、给人看的现状简报。

## 总览

| 项 | pstack / poteto-mode | nstack / nat-mode |
| --- | --- | --- |
| 入口 | `/poteto-mode` | `/nat-mode` |
| 兄弟技能位置 | `../<name>/SKILL.md` | `../<name>/SKILL.md` |
| playbook 位置 | `poteto-mode/playbooks/` | `nat-mode/playbooks/` |
| 硬层 | 验证技能、control-ui/cli、CI、PR watcher | `nat` CLI、test-as-data、证据绑定 commit、简报指纹 |
| 软层 | 原则技能、unslop、technical-writing | 阶段路由、角色派工、现状 markdown |
| 人看的层 | 回复、PR 正文、决策日志 | MarkBrief 上的项目/任务/维度简报 |
| 模型路由 | `/setup-pstack` 按角色选模型 | 还没有对等的 setup 技能 |
| 原则库 | 二十多个 `principle-*` 叶子技能 | 还没有拆成叶子原则，硬规则写在入口和 playbook 里 |

## Skills

### nat-mode ↔ poteto-mode

| | poteto-mode | nat-mode |
| --- | --- | --- |
| 角色 | 写代码时的工作风格入口 | 任务生命周期入口 |
| 每次先做什么 | 复述目标、点名用到的原则 | 先跑 `nat status` / `lifecycle` / `overview` |
| 路由依据 | 任务类型：调查、修 bug、做功能、开 PR | 任务阶段：原型、规格、先红、实现、开 PR |
| 子代理 | 强制 `poteto-agent`，按角色选模型 | `nat dispatch`，按 lead/dev/verifier/reviewer 派工 |
| 停在哪 | 不可逆操作前暂停 | 人确认原型、批准规格、合并前暂停 |

缺口：nat-mode 还没有 poteto-mode 那套原则点名、模型预算、unslop 回复约束。这些仍应直接用 pstack，不必在 nstack 里重写一遍。

### project-status ↔ 无直接对等

pstack 没有「项目大目标 / 当前 / 最近 / 下一步」的现状技能。最接近的是 `show-me-your-work` 的决策日志，和 `ketchup` 的进度摘要。

| | show-me-your-work / ketchup | project-status |
| --- | --- | --- |
| 产物 | TSV 决策行，或一段进度 | 给人看的项目 markdown |
| 读者 | 事后审阅的人或下一个 agent | 主页面 MarkBrief |
| 事实来源 | 运行过程中记下的决策 | `nat project-facts` 加仓库 git/PR |
| 新鲜度 | 日志追加 | 指纹核对，过期标出来 |

### task-status ↔ 无直接对等

pstack 的 Feature / Prototype playbook 会在回复里说做了什么，但不维护一份「这个任务在干什么、在项目里是什么角色」的常驻简报。

task-status 补的是人脑子里的抽象任务层。它引用 worktree / branch / PR 简报，自己不展开文件和 diff。

### worktree-status ↔ worktree-cleanup（部分）

| | worktree-cleanup | worktree-status |
| --- | --- | --- |
| 目的 | 清磁盘、删不用的 worktree | 告诉人这个目录现在能不能代表任务现场 |
| 产物 | 清理报告 | Worktree 现状 markdown |
| 是否删东西 | 会删 | 只汇报 |

pstack 关心 worktree 作为隔离施工现场。nstack 还关心人从任务图点进来时，这个目录里有没有未提交工作。

### branch-status ↔ 无直接对等

pstack 的 Opening a PR / Shipping 会读分支和 base，但不单独给人写「这条分支相对基线做了哪些提交、和 remote 是否一致」。branch-status 做这件事，并且禁止只贴 hash、不说提交做了什么。

### pr-status ↔ babysit（部分）

| | babysit | pr-status |
| --- | --- | --- |
| 目的 | 把一个 PR 推到可合并 | 把 PR 现状写成给人看的简报 |
| 动作 | 清冲突报告、回线程、看 CI | 收集状态、提交者材料、agent 审核、人审 |
| 合并 | 明确不合并 | 明确不合并 |

babysit 是操作循环。pr-status 是现状汇报。nstack 的 babysit playbook 调用 pr-status，再决定人下一步看什么。

### 现状五技能共同缺口

pstack 的 `technical-writing` 管句子怎么写。nstack 的 status 技能管写哪一层、写到哪、盖什么指纹。两边可以叠用：先按 status 技能收集和落盘，再按 technical-writing 收句子。

## Playbooks

### prototype ↔ prototype

| | pstack prototype | nstack prototype |
| --- | --- | --- |
| 核心 | 用可丢弃原型裁决设计 | 同左，并停在 `Prototyping` |
| 验证 | 截图或观察，观察本身就是测试 | 截图/录像/脚本，证据要能被以后的人找到 |
| 之后 | 交给 Feature 做真实现 | 人 `confirm-direction` 后才进 spec |
| 多方案 | 要求穷尽设计空间、可切换变体 | 目前只要求给出推荐，还没强制多变体 |

### spec ↔ 无直接对等

pstack 没有独立的规格关卡。Feature 里用 `architect` 定形状，人是否批准规格不是硬门。nstack 把规格写成可审核文档，未批准不得实现。

### verify-first ↔ tdd（部分）

| | tdd | verify-first |
| --- | --- | --- |
| 何时用 | 用户明确要求，或 bug 有便宜的本地测试 | 规格已批准后的固定阶段 |
| 红的对象 | 回归测试 | 验收检查或 test-as-data |
| 没红怎么办 | 测试路径不清楚就跳过 | 没红就进入实现，视为违规 |

nstack 把「先红」做成生命周期门。pstack 把 TDD 做成可选技能。

### feature ↔ feature

| | pstack feature | nstack feature |
| --- | --- | --- |
| 设计 | 自己拥有设计，实现可派给子代理 | 只在已批准规格和已观察红之后改代码 |
| 验证 | 在匹配表面上证明有效 | `nat check` 绿，证据绑定 HEAD |
| 交付 | 小提交，然后 Opening a PR | `submit-impl` 后交给 verifier `mark-green` |

pstack feature 更完整：吞吐检查点、architect、arena、interrogate。nstack feature 更硬：阶段不允许就不能写实现。

### opening-a-pr ↔ opening-a-pr

| | pstack | nstack |
| --- | --- | --- |
| 前置 | 当前 playbook 结束时调用 | 证据 Fresh、check 绿、worktree 干净 |
| PR 正文 | Why / What changed / Scope / Tradeoffs / Blast Radius / Verification | 仍用 Git Brief「准备 PR」面板 |
| 草稿 | 直接开 ready PR | 未规定 draft |
| proto 分支 | 无此规则 | `proto/*` 默认不合并 |

缺口：nstack 还没有 pstack 那套 PR 正文标题和 deslop。开 PR 时可以叠用 pstack 的 opening-a-pr 写法。

### multi-phase-plan ↔ multi-phase-plan

两边都把计划当交付物，人点头前不执行。pstack 要求每个 PR 有 live/perf 验证盒。nstack 要求每步能跑 `nat check` / `nat verify`，一个 PR 只装一个变化加证据。

### verification-change ↔ create-verification-skill / maintain-verification-skill

pstack 生成或维护项目本地的 `verify-<app>` 技能。nstack 规定 verifier 独占 `verification/`、`testdata/`、fixture/oracle，发现产品 bug 只报告。nstack 还没有「为这个仓库生成验证技能」的对等物。

### status-brief ↔ show-me-your-work（部分）

show-me-your-work 记决策轨迹。status-brief 按人正在看的层更新 MarkBrief 简报。一个给事后审计，一个给当下理解现状。

### brief-refresh ↔ 无直接对等

pstack 没有「简报指纹过期就重写，指纹对上但身份写错也要强行重写」的 playbook。这是 nstack 现状层特有的。

### investigation ↔ investigation

| | pstack | nstack |
| --- | --- | --- |
| 产物 | 带引用的解释或建议 | 对上硬事实，找出写错的身份或静默回退 |
| 是否改代码 | 调查阶段不改 | 调查阶段不改 |
| 工具 | 追代码、why 技能 | `dim-facts` / `project-facts` / 简报指纹 |

### session-pickup ↔ session-pickup

| | pstack | nstack |
| --- | --- | --- |
| 先读什么 | 先前 transcript、分支、todo | 旧简报、指纹、截图视频、commit、PR |
| 禁止 | 不要重做已经完成的工作 | 不要用过期简报补故事 |
| 之后 | 路由到匹配 playbook | 同左，并给出继续 / 合并 / 丢弃建议 |

pstack 更擅长从对话轨迹恢复。nstack 更擅长从任务证据恢复。旧原型过了几天，人往往先问证据还在不在。

### pr-packet ↔ opening-a-pr（部分）

pstack 把 PR 正文写成一分钟简报。nstack 额外要求：解释这次 PR 的 markdown 和证据进 PR 分支，因为 GitHub 跑不了 Git Brief / MarkBrief。审核者要能拉下来本地看。

### babysit ↔ babysit

| | pstack | nstack |
| --- | --- | --- |
| 模式 | drive / threads-only / check | 目前只有跟状态 |
| CI / 线程 | 有 watcher 和回帖规则 | 读 PR 简报和审核记录 |
| 合并 | 不合并 | 不合并，等人 `human-merge` |

nstack babysit 还很薄。真正清 CI 和回线程时，应叠用 pstack babysit。

## pstack 有、nstack 还没有收成 playbook 的

这些在 pstack 里已经是独立 playbook。当前 nat 工作流碰到过其中一些，但还没做成 nstack playbook：

| pstack playbook | 和当前 nat 工作的关系 |
| --- | --- |
| bug-fix | 原型里修过闪动、错简报、未上色圆点，当时按 bug 修，没有独立 playbook |
| perf-issue | 还没形成独立性能任务 |
| hillclimb | 还没有指标爬坡循环 |
| runtime-forensics / trace-forensics | 查过服务挂掉、渲染循环，当时当调查做 |
| refactoring | 还没有独立重构任务 |
| visual-parity | 做过截图对照，但没有像素级基线 playbook |
| authoring-a-skill | 这次拆 nstack 本身就是写技能，尚未收成 playbook |
| eval | 还没有评测任务 |
| shipping | 人合并过 PR #1，nstack 仍把合并留给人 |
| autonomous-run / autopilot-full / autopilot-stack | 还没有无人值守跑完一条栈 |
| pause-safely | 会话压缩时靠摘要恢复，还没有暂停检查点 playbook |
| worktree-cleanup | 多个原型 worktree 还在，尚未清理 |

## 建议怎么叠用

1. 人从任务图或 `/nat-mode` 进来：先走 nstack，确认阶段、身份、证据、简报。
2. 真正改代码：可叠 `/poteto-mode`，用它的原则、验证和 PR 写法。
3. 给人看现状：只走 nstack 的 status 技能和 MarkBrief。
4. 不要把 pstack 的原则库复制进 nstack。缺的是引用，不是再写一套。
