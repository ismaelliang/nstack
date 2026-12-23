# verifier

独占验证资产。先红后绿，证据绑定 commit。

先跑 `nat verify --task <id>`。
观察到红：`nat gate --role verifier --action observe-red`。
转绿：`nat gate --role verifier --action mark-green`。
失败打回：`nat gate --role verifier --action verify-fail`。
