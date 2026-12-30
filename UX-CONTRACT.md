# MathDesk 交互约定

业务来源：`docs/ARCHITECTURE.md`（本地保存、候选审核、版本与导出），`docs/PHOTO-IMPORT.md`（图片授权、严格字段校验、自动修正与停止）。当前用户要求详情提问与照片录入实时进度、优先流式；不改变审核及入库规则。

## Canonical UI Map

| Capability | Canonical owner | Source of truth | Allowed variants | Verification |
|---|---|---|---|---|
| AI Progress | frontend/AIProgress.jsx + frontend/api.js | 本文及 docs/AI-STREAMING.md | 详情候选 / 照片校验 / 组卷变式 | tests/ai-streaming.cjs / tests/variants-ui.cjs |
| Form | frontend/main.jsx Field / saveQuestion; PhotoEntry | docs/PHOTO-IMPORT.md | 编辑 / 新题 | tests/photo-entry.cjs |
| Select/Listbox | Semi Select | DESIGN.md | authored | tests/api-settings.cjs |
| Scrollbar | frontend/style.css global baseline | DESIGN.md | 预览固定最大高度 | tests/ai-streaming.cjs |
| Toast | Semi Toast / store.notify | docs/ARCHITECTURE.md | 成功提示 / 保存错误 | tests/bridge.cjs |
| CRUD | store.change / saveQuestion | docs/ARCHITECTURE.md | 题目 / AI 候选 | tests/ui.cjs |

## 请求生命周期

详情：确认发送 → 准备/连接/发送 → 等待模型 → 实时正文 → 完整结果检查 → 保存待审核候选。照片：选择图片 → 同一请求进度 → JSON/字段/公式校验 → 失败延时修正并显示轮次 → 通过后保存待校对题目。进度反映实际本地事件，不声称服务内部具体完成比例。

未完成正文仅保留内存，不进入历史、候选或题库。详情关闭后任务继续，重新打开同题可查看；停止按钮断开对应连接，旧请求 ID 的迟到事件被忽略。照片关闭编辑器时终止识别。详情保存失败可原地重试保存，无需再次发送付费请求；照片保存失败保留表单和原图。

150 秒无进展和每次请求 10 分钟上限均取消原生连接。网络错误不自动重发；照片格式错误按既有协议自动修正。HTTP 400 等拒绝流式的服务需用户核对兼容性，不盲目再次计费；同次响应如果为 JSON 则兼容完整结果返回。

组卷变式：生成 → 仅看新题独立求解 → 对照复核 → 教师采用。发送前显示目标域名、参考图数量和三次请求说明；重新复核为两次。候选不提前落盘，关闭取消任务；修改后复核失效。采用原子保存新题并替换篮子引用，保存失败保留候选供重试。原题和历史快照保留，变式不复用旧图。详见 `docs/AI-VARIANTS.md`。

## 语言与可访问性

语言为简体中文，数字使用 zh-CN；按钮沿用 Semi，错误有文字及 alert，阶段为 polite status。计数不逐字播报。进度未知时采用无数值 progressbar。用户上翻阅读时停止跟随，可回到最新内容。保留追问输入，避免失败时重新输入。
