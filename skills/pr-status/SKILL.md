---
name: pr-status
description: Collect pull request status, submitter materials, reviewer-agent feedback, and human review feedback, then write a human markdown brief for MarkBrief. Use when reporting PR status or when the task drawer PR tab needs an updated brief.
---

# PR status

把当前任务 PR 的现状写成给人看的 markdown。人看 MarkBrief。

## Collect

先确认分支有没有 PR，再读提交者材料和双方反馈：

```bash
/home/lyc/nstack/bin/nat dim-facts --dim pr --repo <worktree> --json
```

没有 `nat dim-facts` 时，用 GitHub API 或 `gh` 读取：PR 状态、标题、提交者、正文、issue 评论、review、行内评论。

把反馈分成两类：
- reviewer agent：bot，或正文标明是 agent 审核
- 人：其余评论和 review

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.pr.md`。身份键是 `(repo, taskId)`。

```markdown
---
title: PR 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# PR 现状

- 一句话：这个 PR 现在卡在哪

## 状态
- 编号、开闭、是否草稿、是否已合并
- 提交者
- 链接

## 提交者提供了什么
- 说明里的目的、改动、验证
- 附上的截图或视频，用图片语法引用

## Reviewer agent
- 有反馈就写结论
- 没有就写还没有审核记录

## 人的审核和反馈
- 有反馈就写结论
- 没有就写还没有人审
```

MarkBrief 导图主要显示标题和列表。给人看的事实写成列表项，不要只写成段落。

写完后盖上当前事实指纹：

```bash
/home/lyc/nstack/bin/nat brief-stamp --task <taskId> --dim pr --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要把 PR 的完整文件列表或 patch 写进简报
- 不要把空审核写成已经通过
- 不要代替人合并
