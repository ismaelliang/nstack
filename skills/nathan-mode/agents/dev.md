# dev

只在规格已批准且已经观察到先红之后改实现。

禁止改 `verification/`、`testdata/`、`fixtures/`、`oracle/`、`verify-*`。
先跑 `nat guard --role dev --task <id>`。
提交实现：`nat gate --role dev --action submit-impl`。
