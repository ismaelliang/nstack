---
name: worktree-status
description: Collect the live local worktree directory status and write a human markdown brief for MarkBrief. Use when reporting worktree status, uncommitted work, local path, or when the task drawer Worktree tab needs an updated brief.
---

# Worktree status

把当前任务 worktree 的本地目录现状写成给人看的 markdown。人看 MarkBrief，不看文件列表和代码 diff。

## Collect

在该任务的 worktree 路径上收集事实，不要用别的仓库凑数：

```bash
git -C <worktree> rev-parse --show-toplevel
git -C <worktree> rev-parse --abbrev-ref HEAD
git -C <worktree> status --porcelain -uall
```

需要结构化事实时：

```bash
/home/lyc/nstack/bin/nat dim-facts --dim worktree --repo <worktree> --json
```

记下：路径、当前分支、修改/新增/删除/未跟踪各有多少、这些改动属于哪一类工作。窗口是否打开如果已知，一并写上。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.worktree.md`。身份键是 `(repo, taskId)`。

用这个结构：

```markdown
---
title: Worktree 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# Worktree 现状

- 一句话：这个目录现在能不能代表任务现场

## 目录
- 路径
- 当前分支
- 对应窗口开没开

## 未提交
- 修改、未跟踪各多少
- 按工作内容归纳，不逐条罗列文件

## 对人意味着什么
- 证据是否可能过期
- 下一步该看什么
```

MarkBrief 导图主要显示标题和列表。给人看的事实写成列表项，不要只写成段落。

写完后盖上当前事实指纹：

```bash
/home/lyc/nstack/bin/nat brief-stamp --task <taskId> --dim worktree --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要把完整文件列表、diff、代码贴进简报
- 不要把验证截图文件名当成现状汇报
- 不要改 Git Brief 面板源码
