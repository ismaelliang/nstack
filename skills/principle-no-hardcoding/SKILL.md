---
name: principle-no-hardcoding
description: >-
  Apply when building or extending any prototype, demo, or UI. Never hardcode
  data, titles, paths, ports, states, or copy; make the prototype run through
  the real flow end to end.
disable-model-invocation: true
---

# 不要写死

原型可以丢弃，但运行路径必须是真的。

- 数据从真实来源读：文件、git、CLI、API、配置。不要用假数组、示例标题、写死的状态糊弄。
- 交互走真实流程：页面读真实简报、调真实接口、改真实文件，能从头走到尾。
- 不做假分支：按钮和入口要么真的工作，要么明确标成未做，不要硬编码一个看起来成功的返回。
- 标题、路径、端口、项目名、任务名都来自现场；拿不到就报错或显式标缺口。
- 写死只允许是发现缺口后的临时占位，并在同一次工作里换成真实来源，或明确记成未完成。
- 原型可丢弃不等于可以假跑。给人演示和取证时，用真实流程和真实输出。

自检：

- 删掉手写的常量，页面和流程还能不能跑通？
- 换一个项目、任务或目录，标题和数据会跟着变吗？
- 点「重新生成」后，内容来自当前事实，还是来自写好的模板？
