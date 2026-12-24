# brief-refresh

**过期就重写。指纹对上但内容写错了，也要能强行重写。**

目标：让简报重新对齐当前硬事实。

1. 核对新鲜度：
   - 项目：`nat project-freshness --repo <repo> --json`
   - 任务：`nat brief-freshness --task <id> --repo <worktree> --json`
2. 过期，或人点了「重新生成」，就按 [status-brief](status-brief.md) 重写对应 markdown：分析用 pstack 的 how / why / recall / blast-radius 等技能，输出遵守 [brief-writing](../../brief-writing/SKILL.md) 和对应 status 输出契约，不要把面板上的硬事实抄回去。不要用写死的模板文案冒充重写。
3. 不要只重盖指纹。指纹只能证明简报和当时事实一致，不能证明身份键写对了。
4. 重写后再次核对新鲜度，必须是 `Fresh`。
5. 决策点需要留底时：`nat brief-snapshot --task <id> --reason <why>`。

打开页面本身不触发重写。定时器也不默认重写。

**回复：** 哪些简报过期、是否强行重写、重写后的指纹、有没有留下快照。
