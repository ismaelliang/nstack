# verify-first

**没有先红，就不能进入实现。**

目标：在写实现之前，先让验证失败一次。

1. `nat status --task <id> --json`，确认 `specApproved=true` 且阶段是 `VerifyFirst`。
2. 把验收写成可跑的检查或 test-as-data case。新 case 只加 fixture/oracle，不改 runner。
3. 跑 `nat check --task <id> --json`，必须看到红。
4. `nat evidence record --task <id> --kind red`
5. `nat gate --task <id> --action observe-red`

没有红就进入实现，视为流程违规。

**回复：** 哪条检查先红了、红的原因、证据路径。
