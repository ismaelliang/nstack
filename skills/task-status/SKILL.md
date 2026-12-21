---
name: task-status
description: Write a human markdown brief for the abstract task itself: what it is doing, its role in the project, and current status. Use when reporting task status or when the task drawer Task tab needs an updated MarkBrief.
---

# Task status

把抽象的「任务」本身写成给人看的 markdown。人看 MarkBrief。

这份简报回答三件事：这个任务在干什么，它在整个项目上下文里是什么角色，现在停在哪。

硬层事实仍是文件、检查、验证证据、commit、branch、PR。那些细节分别写进 worktree、branch、PR 简报。任务简报只引用它们，不展开文件清单和代码 diff。

## Collect

先看任务在项目里的位置，再读三个维度的硬事实：

```bash
/home/lyc/nstack/bin/nat dim-facts --dim worktree --repo <worktree> --json
/home/lyc/nstack/bin/nat dim-facts --dim branch --repo <worktree> --json
/home/lyc/nstack/bin/nat dim-facts --dim pr --repo <worktree> --json
```

再读任务图和生命周期：任务标题、nat 阶段、git 阶段、PR 号。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.task.md`。身份键是 `(repo, taskId)`。

```markdown
---
title: 任务名
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# 任务名

## 这个任务在干什么
- 这个任务在干什么
- 现在要裁决什么

## 在项目里的角色
- 它属于哪条产品线或哪次原型
- 任务图上怎么识别它
- 和更早任务、其他仓库的关系

## 三层怎么看
- 硬层有哪些已经存在的东西
- 软层有哪几份 markdown 简报
- 人在详情页先看哪一张 MarkBrief

## 现状
- nat 阶段
- git / PR 阶段
- 已提交的工作和还在 worktree 里的工作分别是什么

## 下一步
- 人现在要看什么、确认什么
```

MarkBrief 导图主要显示标题和列表。给人看的事实写成列表项。

写完后盖上当前事实指纹：

```bash
/home/lyc/nstack/bin/nat brief-stamp --task <taskId> --dim task --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要把文件列表、diff、代码贴进任务简报
- 不要用 worktree、branch、PR 的细节代替「这个任务在干什么」
- 不要把未确认的原型写成已经进入规格或可合并
