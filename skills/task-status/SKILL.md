---
name: task-status
description: Write a human markdown brief for the abstract task itself: what it is trying to do, its code intent, its role in the project, and what needs a decision. Use when reporting task status or when the task drawer Task tab needs an updated MarkBrief.
---

# Task status

把抽象的「任务」本身写成给人看的 markdown。人看 MarkBrief。

## 分析技能（直接用 pstack）

- [how](../how/SKILL.md)：这部分代码和运行时怎么工作
- [why](../why/SKILL.md)：这个任务为什么做、关键取舍从哪来，引用真实记录
- [recall](../recall/SKILL.md)：最近的工作上下文、做到哪、卡在哪

写法先遵守共同原则 [brief-writing](../brief-writing/SKILL.md)：层级、叶节点短语、字数上限，
以及叶节点压不下时由 agent 判断是否用 Excalidraw 小图。本 skill 只写任务简报自己的内容。

这份简报回答三件事：这个任务要做什么，它在整个项目里是什么角色，实现意图和技术框架是什么。

面板已经展示硬事实：未提交文件数、提交数、worktree 路径和状态、分支、PR 状态、指纹。这些不要写进简报。简报写 agent 从代码、文档、任务和对话里提取出的软事实：要做什么、代码意图、项目角色、产品和技术框架层面的东西。

## 分析

先按上面 pstack 技能的查法读现场：任务标题和生命周期、代码、文档、相关提交和 PR。用 `nat dim-facts --dim worktree|branch|pr --repo <worktree> --json` 核对维度硬事实，但硬事实只用来校验身份，不抄进简报。

简报只写软事实：要实现的能力、为什么现在做、在项目里的位置、代码层面的做法和取舍、还没定的问题。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.task.md`。身份键是 `(repo, taskId)`。
示意图放到同目录的 `assets/` 下，名称为 `assets/<taskId>-<主题>.png`，在简报里用相对路径引用。

```markdown
---
title: 任务名
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# 任务名

- 一句话：这个任务在做什么

## 要做什么
- 这个任务想达成什么
- 为什么现在做

## 在项目里的角色
- 属于哪条产品线或哪次原型
- 和上下游任务、其他仓库是什么关系

## 代码意图与技术框架
- 实现上打算怎么做、为什么这么做
- 关键取舍和约束，落在哪个模块或层
- 现在做到哪一层设计（原型 / 规格 / 实现）

## 还要裁决
- 设计上还没定、需要人拍板的问题
```

任务简报的写法：

- 每节最多 3 条，每条只放一个事实，写成短语
- 写意图、角色和框架，不写文件清单、diff、代码片段
- 任务图上的名字是「未提交的本地改动 · N 个文件」这类自动计数时，从当前改动和文档归纳出具体任务名，不要照抄占位名
- 不写「三层怎么看」这类工具说明，也不写「先看这份简报再看哪几份」这类阅读指引
- 关系比文字更短、更清楚时，按 [brief-writing](../brief-writing/SKILL.md) 画 1–2 张透明背景叶节点示意图

写完后盖上当前事实指纹：

```bash
nat brief-stamp --task <taskId> --dim task --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要复述面板上的硬事实：未提交文件数、提交数、worktree 路径、分支名、HEAD、PR 编号和状态、指纹
- 不要把文件列表、diff、代码贴进任务简报
- 不要把「三层怎么看」或阅读步骤写成任务内容
- 不要把未确认的原型写成已经进入规格或可合并
- 不要写空泛套话或写死模板，内容必须来自当前 worktree 的真实改动和代码
