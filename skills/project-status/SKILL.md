---
name: project-status
description: Write a human markdown brief for the current project: its goal, what happened recently, what is happening now, and what comes next. Use when reporting project status or when the main task-graph page needs an updated MarkBrief.
---

# Project status

把当前项目的现状写成给人看的 markdown。人看主页面上的 MarkBrief。

这份简报回答四件事：项目的大目标是什么，最近做了什么，当前在做什么，接下来要做什么。

这是最上层给人审方向的简报。从项目目标、需求和设计来写。commit、branch、PR、worktree 是底层硬事实，用来核对现场，写进任务或维度简报。项目简报里不出现 hash、分支名、PR 编号、未提交文件数。

MarkBrief 是为了降低理解成本。语言要简单，字数要少。一眼能看完。

## Collect

先读项目目标，再收集仓库级硬事实：

```bash
/home/lyc/nstack/bin/nat project-facts --repo <repo> --json
```

再读：

- 该项目的目标文件：`CHARTER.md`，或 `/home/lyc/nstack/data/project.md`
- 当前任务的任务简报，用来理解正在推进哪条需求
- 最近做成了哪些能力，原型停在哪一层设计

硬事实只用来判断：目标有没有推进、当前停在原型还是规格、最近做成了什么、设计上还缺什么。不要把核对用的编号抄进简报。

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

- 一句话：现在停在哪

## 大目标
- 要做成什么
- 人怎么用

## 最近做了什么
- 刚做成的一两件事

## 当前在做什么
- 现在推进什么
- 还在等什么

## 接下来要做什么
- 下一步先定什么
- 定完再做什么
```

写法：

- 每节最多 3 条
- 每条一句短话，尽量不超过 16 个字
- 用日常说法，少用术语
- 最近和当前不要重复同一件事
- MarkBrief 导图主要显示标题和列表。给人看的事实写成列表项。

写完后盖上当前事实指纹：

```bash
/home/lyc/nstack/bin/nat project-stamp --repo <repo>
```

打开主页面只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要写 commit hash、branch 名、PR 编号、未提交文件数
- 不要把「去看某个 worktree、某个 branch、某个 PR」写成下一步。人审阅项目时要看的是目标和设计上还缺什么
- 不要把文件列表、diff、代码贴进项目简报
- 不要用某一个任务的仓库细节代替整个项目的目标和进度
- 不要把未确认的原型写成已经进入规格或可合并
- 不要写长句、套话，或把同一件事换几种说法再写一遍
