---
name: project-status
description: Write a human markdown brief for the current project: its goal, what is happening now, what happened recently, and what comes next. Use when reporting project status or when the main task-graph page needs an updated MarkBrief.
---

# Project status

把当前项目的现状写成给人看的 markdown。人看主页面上的 MarkBrief。

这份简报回答四件事：项目的大目标是什么，当前在做什么，最近做了什么，接下来要做什么。

任务、worktree、branch、PR 的细节分别写进对应简报。项目简报只引用它们，不展开文件清单和代码 diff。

## Collect

先读项目目标，再收集仓库级硬事实：

```bash
/home/lyc/nstack/bin/nat project-facts --repo <repo> --json
```

再读：

- `/home/lyc/nstack/data/project.md`：大目标
- 当前任务的任务 / Worktree / Branch / PR 简报
- 最近提交、已开或已合并的 PR、worktree 是否还有未提交改动

记下：仓库名、当前分支、HEAD、未提交数量、最近提交各自做了什么、PR 开闭和合并、人现在要确认什么。

## Write

`orca-plugin` 写到 `task-window/briefs/project.md`。其他项目写到 `task-window/briefs/projects/<repo-name>.md`。

```markdown
---
title: 项目现状
markmap:
  initialExpandLevel: 3
  maxWidth: 360
---

# 项目现状

- 一句话：这个项目现在停在哪

## 大目标
- 这个项目要做成什么
- 人用什么面板管理任务
- 硬、软、人三层分别看什么

## 当前在做什么
- 当前分支和任务
- 还停在哪个阶段
- 未提交工作属于哪一类

## 最近做了什么
- 最近几次提交各自完成了什么
- 最近合并或还开着的 PR

## 接下来要做什么
- 人现在要看什么、确认什么
- 确认之后下一步是什么
```

MarkBrief 导图主要显示标题和列表。给人看的事实写成列表项。

写完后盖上当前事实指纹：

```bash
/home/lyc/nstack/bin/nat project-stamp --repo <repo>
```

打开主页面只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要把文件列表、diff、代码贴进项目简报
- 不要用某一个任务的细节代替整个项目的目标和进度
- 不要把未确认的原型写成已经进入规格或可合并
