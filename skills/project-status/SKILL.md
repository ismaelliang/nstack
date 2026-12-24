---
name: project-status
description: Write a human markdown brief for the current project: its goal, product and technical framework, the role of each piece, and what needs a decision next. Use when reporting project status or when the main task-graph page needs an updated MarkBrief.
---

# Project status

把当前项目的现状写成给人看的 markdown。人看主页面上的 MarkBrief。

## 分析技能（直接用 pstack）

- [how](../how/SKILL.md)：项目结构和产品/技术框架怎么工作
- [why](../why/SKILL.md)：目标、取舍和决策的理由，引用真实记录
- [recall](../recall/SKILL.md)：最近的工作上下文和现在走到哪
- [in-your-own-words](../in-your-own-words/SKILL.md)：用一句话说清项目要解决什么

写法先遵守共同原则 [brief-writing](../brief-writing/SKILL.md)：层级、叶节点短语、字数上限，
以及叶节点压不下时由 agent 判断是否用 Excalidraw 小图。本 skill 只写项目简报自己的内容。

这份简报回答四件事：项目的大目标是什么，产品和技术框架是什么，各部分在项目里是什么角色，接下来要定什么。

面板已经展示仓库硬事实：未提交文件数、提交数、worktree 和分支情况、PR 情况。这些不要写进简报。项目简报写 agent 从代码、文档、任务和对话里提取出的软事实：项目要做什么、代码意图、各部分在整体里的角色、产品和技术框架层面的东西。

## 分析

先按上面 pstack 技能的查法读现场：项目目标文件、README/文档、代码结构、任务简报和近期记录。用 `nat project-facts --repo <repo> --json` 核对仓库硬事实，但硬事实只用来校验身份，不抄进简报。

简报只写软事实：目标有没有推进、停在原型还是规格、做出了哪些产品能力、技术框架怎么分层、各部分是什么角色、设计上还缺什么。

## Write

默认宿主项目写到 `task-window/briefs/project.md`。其他项目写到 `task-window/briefs/projects/<repo-name>.md`。
示意图放到简报同目录的 `assets/` 下，名称为 `assets/<repo>-<主题>.png`，在简报里用相对路径引用。

```markdown
---
title: 项目现状
markmap:
  initialExpandLevel: 3
  maxWidth: 360
---

# 项目现状

- 一句话：项目现在是什么状态

## 大目标
- 要做成什么
- 人怎么用

## 产品与技术框架
- 产品由哪几块组成、人怎么用
- 技术框架怎么分层、关键取舍是什么

## 各部分在做什么
- 每条线、每个任务在项目里的角色和意图
- 哪些方向已定，哪些还在探索

## 接下来要定什么
- 下一步先定什么
- 定完再推进什么
```

项目简报的写法：

- 每节最多 3 条，每条只放一个事实，写成短语
- 用日常说法，少用术语
- 写意图、角色和框架，不写提交记录或状态流水账
- 不写「三层怎么看」这类工具说明
- 关系比文字更短、更清楚时，按 [brief-writing](../brief-writing/SKILL.md) 画 1–2 张透明背景叶节点示意图

写完后盖上当前事实指纹：

```bash
nat project-stamp --repo <repo>
```

打开主页面只读这份旧稿。指纹对不上就标过期，不要在打开时重写。

## Do not

- 不要复述面板上的硬事实：未提交文件数、提交数、worktree 路径和情况、分支名、PR 编号和情况、commit hash、指纹
- 不要把「去看某个 worktree、某个 branch、某个 PR」写成下一步。人审阅项目时要看的是目标和设计上还缺什么
- 不要把文件列表、diff、代码贴进项目简报
- 不要用某一个任务的仓库细节代替整个项目的目标和框架
- 不要把未确认的原型写成已经进入规格或可合并
- 不要写长句、套话，或把同一件事换几种说法再写一遍
- 不要用示意图代替整节正文，也不要在图里塞长句或重复正文
- 不要写死模板文案（例如“以仓库文档和现有实现为准”“当前工作围绕上面几条目标展开”），内容必须来自当前仓库的真实代码和文档
