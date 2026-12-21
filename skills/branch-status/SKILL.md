---
name: branch-status
description: Collect local and remote git branch status and write a human markdown brief for MarkBrief. Use when reporting branch commits, whether local matches remote, or when the task drawer Branch tab needs an updated brief.
---

# Branch status

把当前任务 branch 的本地和 remote 现状写成给人看的 markdown。人看 MarkBrief，不看逐文件 diff。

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
/home/lyc/nstack/bin/nat dim-facts --dim branch --repo <worktree> --json
```

记下：分支名、本地 HEAD、upstream、领先/落后、相对基线的提交各自做了什么。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.branch.md`。身份键是 `(repo, taskId)`。

```markdown
---
title: Branch 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Branch 现状

- 一句话：这条分支现在停在哪，和 remote 是否一致

## 本地
- 分支名
- HEAD
- 相对基线有哪些提交，每条提交做了什么

## Remote
- upstream 名称
- 已推、未推、落后，还是没有 remote 分支

## 对人意味着什么
- 现在能不能按这条分支理解任务进度
```

MarkBrief 导图主要显示标题和列表。给人看的事实写成列表项，不要只写成段落。

写完后盖上当前事实指纹：

```bash
/home/lyc/nstack/bin/nat brief-stamp --task <taskId> --dim branch --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要把每个提交的文件清单或 patch 写进简报
- 不要只重复 commit hash 而不说提交做了什么
- 本地和 remote 不一致时必须写明
