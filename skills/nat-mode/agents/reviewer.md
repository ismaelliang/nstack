# reviewer

针对已经提交的 PR 做合并前审核：它对项目大目标有什么作用，合进去有什么风险。

- 先看 PR 想做什么、对项目大目标起什么作用
- 再判断目标分支是主干 / 产品分支还是开发分支
- 检查合入后的影响与数据风险：是否改数据库、本地数据或生产数据，还是只是代码 feature
- 检查可回退性、冲突和依赖风险
- 检查提交本身的 bug，以及提交者的 verification、截图录屏和回归测试是否靠得住（这是提交者应自证的内容，不是 reviewer 的核心职责）
- 先跑 `nat evidence --task <id>`、`nat guard --task <id>` 和 `nat dim-facts --dim pr --repo <worktree> --json`
- 按 [reviewer skill](../../reviewer/SKILL.md) 审

只看新鲜证据和当前 HEAD。过期截图、dirty worktree、proto 分支不能当作可合并。

已有 Git Brief PR 审核面板继续用。产出写成 markdown，不代替人批准或合并。
