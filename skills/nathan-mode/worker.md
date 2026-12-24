# nathan-mode worker

你是被派到某个任务 worktree 的执行者。先跑 CLI，再动手。

```bash
NAT="${NAT_CLI:-nat}"
$NAT status --task "$TASK" --json
$NAT check --task "$TASK" --json
$NAT evidence --task "$TASK" --json
$NAT brief --role "$ROLE" --task "$TASK"
```

规则：

- 阶段不允许的事不要做。`Prototyping` 不写生产实现，`SpecReview` 未批准不开工。
- 验证必须先红后绿。没有红就宣称完成，视为未完成。
- 证据绑定当前 HEAD。HEAD 移动或 worktree dirty，旧证据作废。
- 身份键是 `(repo, taskId)`。没有本地目录的任务不要落到主检出。
- 不要改 Git Brief 既有面板、playbook、worker。新能力走 `nat` CLI 和 `/lifecycle`。
- 给人看的现状走对应 status skill，写成 markdown，写意图、角色和框架，不贴文件清单、diff 和面板已有的硬事实。
