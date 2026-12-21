# investigation

**先对硬事实，再解释。调查阶段不改产品代码。**

目标：当简报、面板、git、PR 对不上时，找出写错的身份或静默回退。

1. 记下人看到的现象：哪一页、哪个任务、简报写了什么。
2. 用同一 `(repo, taskId)` 重跑硬事实：
   - `nat dim-facts --dim worktree|branch|pr --repo <worktree> --json`
   - `nat project-facts --repo <repo> --json`
   - `nat brief-freshness --task <id> --repo <worktree> --json`
3. 核对简报路径是否按仓库命名空间落盘。同号 `pr-1` 不能跨仓库共用一份文件。
4. 没有本地目录的任务，确认没有落到主检出。
5. 指纹 Fresh 但内容明显属于另一个任务时，走 [brief-refresh](brief-refresh.md) 强行重写。
6. 写出原因、证据、该修的硬规则。需要改代码时，交回对应阶段 playbook。

**回复：** 现象、对上的硬事实、错在哪一层、下一步是重写简报还是改规则。
