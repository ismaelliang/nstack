# status-brief

**给人看的是 markdown + MarkBrief。硬事实先收集，再写成软层简报。**

目标：按人正在看的那一层，更新对应现状简报。

1. 先确认身份：仓库路径和 `taskId`。身份键是 `(repo, taskId)`。
2. 按人要看的层选 skill：
   - 主页面项目现状 → [project-status](../../project-status/SKILL.md)
   - 任务本身 → [task-status](../../task-status/SKILL.md)
   - 本地目录和未提交内容 → [worktree-status](../../worktree-status/SKILL.md)
   - 本地和 remote 分支 → [branch-status](../../branch-status/SKILL.md)
   - PR、提交者材料、审核反馈 → [pr-status](../../pr-status/SKILL.md)
3. 先跑 `nat project-facts` 或 `nat dim-facts`，再写 markdown。
4. 给人看的事实写成列表项。MarkBrief 导图主要显示标题和列表。语言要简单，字数要少。
5. 写完盖指纹：`nat project-stamp` 或 `nat brief-stamp`。
6. 打开页面只读这份稿。不要在打开时重写。

简报里不写文件清单和代码 diff。任务简报不代替项目简报，维度简报不代替任务简报。

项目简报从目标、需求和设计来写。commit hash、branch 名、PR 编号留给对应维度简报。下一步写目标和设计上还要推进什么。

**回复：** 写了哪几份简报、指纹是否 Fresh、人下一步该看哪一张 MarkBrief。
