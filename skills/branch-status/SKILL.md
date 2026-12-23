---
name: branch-status
description: Collect local and remote git branch status and write a human markdown brief for MarkBrief: what the commits are trying to do and how the branch relates to the mainline. Use when reporting branch commits, whether local matches remote, or when the task drawer Branch tab needs an updated brief.
---

# Branch status

把当前任务 branch 的现状写成给人看的 markdown。人看 MarkBrief，不看逐文件 diff。

写法先遵守共同原则 [brief-writing](../brief-writing/SKILL.md)：层级、叶节点短语、字数上限，
以及叶节点压不下时由 agent 判断是否用 Excalidraw 小图。本 skill 只写 branch 简报自己的内容。

面板已经展示分支名、HEAD、提交数、领先/落后等硬事实。简报写 agent 从提交和 diff 里提取出的软事实：这些提交要完成什么、代码意图是什么、和主线是什么关系、本地和 remote 是否一致对人意味着什么。

## Collect

```bash
git -C <worktree> rev-parse --abbrev-ref HEAD
git -C <worktree> rev-parse --short HEAD
git -C <worktree> rev-parse --abbrev-ref --symbolic-full-name @{upstream}
git -C <worktree> rev-list --left-right --count @{upstream}...HEAD
git -C <worktree> log --oneline <base>..HEAD
```

需要结构化事实时：

```bash
nat dim-facts --dim branch --repo <worktree> --json
```

读提交内容和 diff，归纳每个提交做了什么、为什么做、推进到哪。硬事实只用来核对现场，不在简报里重复数字。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.branch.md`。身份键是 `(repo, taskId)`。
示意图放到同目录的 `assets/` 下，名称为 `assets/<taskId>-<主题>.png`，在简报里用相对路径引用。

```markdown
---
title: Branch 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Branch 现状

- 一句话：这条分支的提交讲清了哪部分工作

## 提交在做什么
- 每个提交对应的能力或代码意图
- 提交之间的推进顺序

## 和主线的关系
- 承接哪条基线、推进到哪一步
- 有没有偏离任务目标

## 对人意味着什么
- 本地和 remote 不一致时，说明会带来什么影响
- 现在能不能按这条分支理解任务进度
```

branch 简报的写法：

- 每节最多 3 条，每条只放一个事实，写成短语
- 每个提交写成能力或代码意图，不只重复 hash
- 本地和 remote 不一致时写明影响
- 关系比文字更短、更清楚时，按 [brief-writing](../brief-writing/SKILL.md) 画 1–2 张透明背景叶节点示意图

写完后盖上当前事实指纹：

```bash
nat brief-stamp --task <taskId> --dim branch --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要在简报里重复面板上的分支名、HEAD、提交数、领先/落后数字
- 不要把每个提交的文件清单或 patch 写进简报
- 不要只重复 commit hash 而不说提交做了什么
- 本地和 remote 不一致时必须写明影响
- 不要写空泛套话或写死模板，内容必须来自当前分支的真实提交和代码
