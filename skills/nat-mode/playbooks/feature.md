# feature

**只在已批准规格和已观察红之后实现。**

目标：按规格把实现做绿。

1. `nat brief --role dev --task <id>`
2. 只改任务 worktree，不改主检出。
3. 实现后跑 `nat check --task <id> --json`。
4. 绿了再 `nat evidence record --task <id> --kind green`
5. `nat gate --task <id> --action submit-impl` 然后交给 verifier `mark-green`
6. 需要给人看现状时，走 [status-brief](status-brief.md)。

不要升级无关的 1-to-n 面板。

**回复：** 做了什么、检查是否绿、证据是否绑定当前 HEAD、还差哪一步关卡。
