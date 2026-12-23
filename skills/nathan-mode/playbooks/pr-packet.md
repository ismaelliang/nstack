# pr-packet

**审核者要能在本地拉下 PR，跑验证，打开 MarkBrief。GitHub 页面本身跑不了 Git Brief。**

目标：把给人看的硬 markdown 和证据放到 PR 分支上。

1. 确认证据 Fresh，worktree 干净。
2. 把解释这次 PR 的简报、截图、视频、验证说明提交进 PR 分支。这些文件进 git。
3. PR 正文只写封面：目的、改了什么、本地怎么验证、简报和证据的路径。
4. 本地当前稿、过期稿、决策点快照继续留在任务台本地目录，不把整份历史塞进 PR。
5. 已有 Git Brief「准备 PR」面板继续用来整理材料。本 playbook 不替换它。
6. 开 PR 仍走 [opening-a-pr](opening-a-pr.md)。

**回复：** PR 里有哪些可拉取的 markdown 和证据、审核者本地怎么打开、正文封面写了什么。
