---
name: pr-status
description: Collect pull request status, submitter materials, reviewer-agent feedback, and human review feedback, then write a human markdown brief for MarkBrief: what the PR is trying to solve and where it is blocked. Use when reporting PR status or when the task drawer PR tab needs an updated brief.
---

# PR status

把当前任务 PR 的现状写成给人看的 markdown。人看 MarkBrief。

## 分析技能（直接用 pstack）

- [why](../why/SKILL.md)：PR 想解决什么、取舍和分歧的理由，引用真实记录
- [how](../how/SKILL.md)：改动涉及的结构和运行方式
- [blast-radius](../blast-radius/SKILL.md)：改动范围之外可能影响什么

写法先遵守共同原则 [brief-writing](../brief-writing/SKILL.md)：层级、叶节点短语、字数上限，
以及叶节点压不下时由 agent 判断是否用 Excalidraw 小图。本 skill 只写 PR 简报自己的内容。

面板已经展示 PR 编号、开关、草稿、合并状态和链接。简报写 agent 从 PR 说明、diff、评论和 review 里提取出的软事实：这个 PR 要解决什么、提交者怎么证明、双方反馈的核心分歧、现在卡在哪。

## 分析

先按上面 pstack 技能的查法读现场：PR 标题、正文、diff、issue 评论、review 和行内评论。用 `nat dim-facts --dim pr --repo <worktree> --json` 核对 PR 硬事实，但硬事实只用来校验现场，不抄进简报。

把反馈分成两类：reviewer agent（bot，或正文标明是 agent 审核）和人（其余评论和 review）。

简报只写软事实：这个 PR 要解决什么、提交者怎么证明、双方反馈的核心分歧、现在卡在哪。

## Write

写到 `task-window/briefs/dims/<repo>/<taskId>.pr.md`。身份键是 `(repo, taskId)`。
示意图放到同目录的 `assets/` 下，名称为 `assets/<taskId>-<主题>.png`，在简报里用相对路径引用。

```markdown
---
title: PR 现状
markmap:
  initialExpandLevel: -1
  maxWidth: 360
---

# PR 现状

- 一句话：这个 PR 想解决什么、现在卡在哪

## 要解决什么
- 提交者想达成什么、实现上的取舍
- 改动范围意味着什么

## 提交者怎么证明
- 说明里的验证方式
- 附上的截图或视频，用图片语法引用

## Reviewer agent
- 有反馈就写结论和主要分歧
- 没有就写还没有审核记录

## 人的审核和反馈
- 有反馈就写结论和主要分歧
- 没有就写还没有人审

## 对人意味着什么
- 要拍板什么、下一步该看什么
```

PR 简报的写法：

- 每节最多 3 条，每条只放一个事实，写成短语
- 写清提交者想达成什么、怎么证明，以及双方反馈的结论和分歧
- 空审核不能写成已经通过
- 关系比文字更短、更清楚时，按 [brief-writing](../brief-writing/SKILL.md) 画 1–2 张透明背景叶节点示意图

写完后盖上当前事实指纹：

```bash
nat brief-stamp --task <taskId> --dim pr --repo <worktree>
```

打开详情只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要在简报里重复面板上的 PR 编号、开关状态、链接等硬事实
- 不要把 PR 的完整文件列表或 patch 写进简报
- 不要把空审核写成已经通过
- 不要代替人合并
- 不要写空泛套话或写死模板，内容必须来自当前 PR / 分支的真实现场
