# status-brief

**给人看的是 markdown + MarkBrief。面板展示硬事实，简报写 agent 提取的软事实。**

目标：按人正在看的那一层，更新对应现状简报。

1. 先确认身份：仓库路径和 `taskId`。身份键是 `(repo, taskId)`。
2. 分析层直接用 pstack 的 how / why / recall / blast-radius / in-your-own-words 等技能读现场；输出先遵守 [brief-writing](../../brief-writing/SKILL.md)，再按人要看的层选输出契约 skill：
   - 主页面项目现状 → [project-status](../../project-status/SKILL.md)
   - 任务本身 → [task-status](../../task-status/SKILL.md)
   - 本地目录和未提交内容 → [worktree-status](../../worktree-status/SKILL.md)
   - 本地和 remote 分支 → [branch-status](../../branch-status/SKILL.md)
   - PR、提交者材料、审核反馈 → [pr-status](../../pr-status/SKILL.md)
3. 先跑 `nat project-facts` 或 `nat dim-facts` 核对现场，再读代码、文档、任务和对话，提取软事实。不要写死模板文案或示例标题；内容要来自当前现场，见 [principle-no-hardcoding](../../principle-no-hardcoding/SKILL.md)。
4. 硬事实只在面板展示：未提交文件数、提交数、worktree 路径和情况、分支名、HEAD、PR 编号和状态、指纹。简报不复述这些。
5. 简报写软事实：要做什么、为什么做、代码意图、在项目里的角色、产品和技术框架、关键取舍、还没定的问题。
6. 不写「三层怎么看」这类工具说明，也不写「先看这份简报再看哪几份」这类阅读指引。
7. 叶节点用短语，不写整句或段落；关系比文字更短更清楚时才按 brief-writing 画 1–2 张透明背景叶节点示意图。
8. 写完盖指纹：`nat project-stamp` 或 `nat brief-stamp`。
9. 打开页面只读这份稿。不要在打开时重写。

简报里不写文件清单、代码 diff 和面板已有的硬事实。任务简报不代替项目简报，维度简报不代替任务简报。

项目简报从目标、产品和技术框架来写。下一步写目标和设计上还要推进什么，不写去看哪个 worktree、branch、PR。

**回复：** 写了哪几份简报、指纹是否 Fresh、人下一步该看哪一张 MarkBrief。
