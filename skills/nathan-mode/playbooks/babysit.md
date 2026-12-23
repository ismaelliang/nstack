# babysit

**PR 开出之后，跟状态，不代替人合并。**

目标：看清 PR 现在卡在审核、冲突、还是已经合并。

1. 跑 [pr-status](../../pr-status/SKILL.md)，更新 PR 简报。
2. 读 PR 开闭、是否草稿、是否已合并、reviewer agent 反馈、人的反馈。
3. 已合并的任务在默认任务图上可能被藏起来。需要看它时打开「显示全部」。
4. 冲突、过期证据、dirty worktree 只报告，不擅自 rebase 或强推。
5. 人合并前：`nat gate --task <id> --action human-merge`
6. 已有 Git Brief「PR 审核」面板继续用。

**回复：** PR 现在卡在哪、有没有审核记录、人下一步要做什么。
