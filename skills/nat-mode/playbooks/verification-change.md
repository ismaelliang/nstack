# verification-change

**只改验证资产，不改产品代码。**

1. 角色必须是 verifier。`nat guard --role verifier --task <id>`。
2. 可改路径：`verification/`、`testdata/`、`fixtures/`、`oracle/`、`verify-*` skill。
3. 新增场景 = 新增 fixture/oracle，不改 runner。
4. 先跑出红或证明旧期望仍成立，再 `nat evidence record --kind verification`。
5. 发现产品 bug 只报告，不顺手改实现。

**回复：** 改了哪些验证资产、红或旧期望是否仍成立、有没有发现产品 bug。
