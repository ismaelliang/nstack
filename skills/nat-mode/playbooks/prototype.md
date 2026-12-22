# prototype

**产出是决定和证据。原型本身可丢弃。**

目标：用可丢弃的原型回答一个设计问题。

1. 写清这个原型要裁决的问题。没有问题就不要做原型，改走 [feature](feature.md) 或 [investigation](investigation.md)。
2. `nat status --task <id> --json`，确认阶段是 `Prototyping`。没有任务就先记下来，不要假装已经进入规格。
3. 在隔离目录做最小可看/可跑的东西。原型也不写死：数据、标题、路径、端口、状态都来自真实来源，按真实流程走通；只能临时占位的地方明确记成缺口。见 [principle-no-hardcoding](../../principle-no-hardcoding/SKILL.md)。
4. 自己截图、录像或跑脚本，把观察记下来。证据放在任务能找到的地方。
5. 给出推荐。人确认方向之前，停在 `Prototyping`。
6. 人确认后：`nat gate --task <id> --action confirm-direction`
7. 需要给人看现状时，走 [status-brief](status-brief.md)。

禁止：用写死的数据或假流程冒充原型走通；把原型直接推进 `PRReview` 或合并。`proto/*` 分支默认不合并。

**回复：** 裁决了什么问题、看到了什么证据、推荐哪条方向、原型路径。说清楚原型可丢弃。
