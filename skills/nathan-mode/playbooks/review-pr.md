# review-pr

**PR 已提交时，用 reviewer 审这个 PR 该不该合：目标价值、目标分支、合入影响、可回退性和验证。**

1. 写清对象：哪个仓库、哪个任务、哪个 PR，目标分支是主干 / 产品分支还是开发 / 试验分支。
2. 收集硬事实：`nat status`、`nat guard`、`nat evidence`、`nat dim-facts --dim pr`，再看 PR 正文、diff、截图、录像和 MarkBrief。
3. 读项目 / 任务大目标，按 [reviewer](../../reviewer/SKILL.md) 审：
   - 这个 PR 对项目大目标起什么作用，产品设计和方案是否成立
   - 目标分支是什么，合并范围和冲突 / 依赖风险
   - 合入后是否影响数据库、本地数据或生产数据，还是纯代码 feature
   - 是否可回退，有没有不可逆改动
   - 实现有没有 bug；提交者的 verification、截图录屏和回归测试是否靠得住（这不是核心职责）
4. 写成 markdown，用 MarkBrief 给人看。
5. 停在 PRReview；审核不代替人批准或合并，也不在审核里直接改代码。

**回复：** 审了哪个 PR、目标分支和最大风险、MarkBrief 看哪份、人现在要决定什么。
