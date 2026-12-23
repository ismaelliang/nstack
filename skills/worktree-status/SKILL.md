---
name: worktree-status
description: Collect the live local worktree directory status and write a human markdown brief for MarkBrief: what the uncommitted work is trying to do and what it means. Use when reporting worktree status, uncommitted work, or when the task drawer Worktree tab needs an updated brief.
---

# Worktree status

把当前任务 worktree 的本地现状写成给人看的 markdown。人看 MarkBrief，不看文件列表和代码 diff。

写法先遵守共同原则 [brief-writing](../brief-writing/SKILL.md)：层级、叶节点短语、字数上限，
以及叶节点压不下时由 agent 判断是否用 Excalidraw 小图。本 skill 只写 worktree 简报自己的内容。

面板已经展示路径、分支、未提交文件数等硬事实。简报写 agent 从这些改动里提取出的软事实：这批未提交改动想做什么、做到哪一步、和任务是什么关系、会不会让证据过期。

## Collect

在该任务的 worktree 路径上收集事实，不要用别的仓库凑数：

```bash
git -C <worktree> rev-parse --show-toplevel
git -C <worktree> rev-parse --abbrev-ref HEAD
git -C <worktree> status --porcelain -uall
```

需要结构化事实时：

```bash
nat dim-facts --dim worktree --repo <worktree> --json
```

读完改动内容，归纳这批改动在做什么、是完整一段还是半成品、属于任务的哪一部分。硬事实只用来核对现场，不在简报里重复数字和路径。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.worktree.md`。身份键是 `(repo, taskId)`。
示意图放到同目录的 `assets/` 下，名称为 `assets/<taskId>-<主题>.png`，在简报里用相对路径引用。

用这个结构：

```markdown
---
title: Worktree 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Worktree 现状

- 一句话：这批本地改动代表任务推进到哪

## 这批改动在做什么
- 按工作内容归纳意图，不逐条罗列文件
- 哪些是完整一段，哪些还是半成品

## 和任务的关系
- 对应任务里的哪部分目标
- 和任务主线是否一致

## 对人意味着什么
- 证据是否可能过期
- 下一步该确认什么
```

worktree 简报的写法：

- 每节最多 3 条，每条只放一个事实，写成短语
- 按工作内容归纳意图，不逐条罗列文件
- 分清哪些是完整一段，哪些还是半成品
- 关系比文字更短、更清楚时，按 [brief-writing](../brief-writing/SKILL.md) 画 1–2 张透明背景叶节点示意图

写完后盖上当前事实指纹：

```bash
nat brief-stamp --task <taskId> --dim worktree --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要在简报里重复面板上的路径、分支名、修改/未跟踪数量
- 不要把完整文件列表、diff、代码贴进简报
- 不要把验证截图文件名当成现状汇报
- 不要改 Git Brief 面板源码
- 不要写空泛套话或写死模板，内容必须来自当前 worktree 的真实改动和代码
