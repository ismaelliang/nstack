# spec

**人批准之前，规格只是草稿。**

目标：把已确认的原型方向写成可审核规格。

1. `nat status --task <id> --json`，确认阶段是 `SpecDraft` 或 `SpecReview`。
2. 规格至少包含：范围、不做什么、验收、验证方式、风险。模板：`skills/nathan-mode/templates/spec.md`。
3. lead 提交：`nat gate --task <id> --action submit-spec`
4. 等人批准。未批准不得进入实现。
5. 人批准：`nat gate --task <id> --action approve-spec`

规格变更：`nat gate --task <id> --action request-spec-changes`，退回 `SpecDraft`，旧验证作废。

**回复：** 规格路径、还没拍板的点、下一步是等人批还是进入 verify-first。
