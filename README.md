# MCP-ChromeBase 0.3.1

在 Chrome 中运行本地 MCP 模块，通过 OpenAI Secure MCP Tunnel 接收工具调用，把选定的视图投放到 ChatGPT 网页。无需额外后台程序、入站端口、npm 或构建步骤。

## 从 0.2 升级

1. 在原目录更新源码。进入 `chrome://extensions`，重新加载原扩展，确认新权限。新装时启用开发者模式，选择「加载已解压的扩展程序」，指向 **extension/**。Chrome 122 或更高版本。
2. 更新会结束旧连接。旧版本没有保存密钥，第一次需要重新输入。保留同一浏览器配置和扩展 ID，模块首次启用时会读取旧版 `lab.v1/<id>` 棋盘，后续写入新的 IndexedDB。旧数据保留，不做双向同步。
3. 在「模块」启用装甲兵棋，本地读盘确认回合。此时远端还没有操作权限。旧模块若依赖 DOM 或其他扩展 API，需要按下文迁移。

## 授权和自动恢复

在侧栏或扩展选项页打开「授权」。

1. 首次设置本地管理口令。管理操作每次解锁 5 分钟，关掉管理页面即上锁。管理口令与运行密钥相互独立。此版本没有口令找回功能。
2. 使用 [独立 Tunnel](https://platform.openai.com/settings/organization/tunnels) 和[受限运行密钥](https://platform.openai.com/settings/organization/api-keys)，仅授予 Tunnels Read + Use。不要和其他客户端共用 ID。直接填在扩展内，选择不晚于平台有效期的本地失效时间。不要发到对话、源码或日志中。
3. 需要重启免输入时勾「加密保存在本机，重启后可用」。不勾选时只保留在后台内存，后台被回收也会丢失。替换或清除凭据会撤销原会话。
4. 填写项目与配置名，勾选允许远端调用的具体工具，保存配置。首次联调建议只选 `armor__state`。要允许拉烟再加 `armor__smoke`，要过回合再加 `armor__advance`。本地操作按钮独立于远端工具表。
5. 可临时取消某些工具，设置会话时长。需要恢复时勾「在有效期内重启自动连接」，点「签发并连接」。到期取本地密钥截止时间与会话截止时间中较早的一个。重启不会续期。新会话会取代原会话。
6. 等状态显示已连接，在 ChatGPT 的私有自定义 MCP 服务器中选择同一 Tunnel。若更换了工具集合，请刷新 ChatGPT 的工具列表。首次只调用一次 `armor__state`，在「记录」核对工具、会话和结果。

**一个 Tunnel 对应一个当前授权会话。** 使用这个连接的所有上游对话共享权限。项目名、网页标签和聊天路径不构成上游身份。需要区分对话权限时不要共享同一个连接。

关侧栏不会主动断开。点「撤销会话」可立即停止接单和自动恢复。「清除」只删除本地凭据，需要吊销平台密钥时还应在平台操作。临时网络故障会退避，授权失败停止自动重试。浏览器退出、休眠和扩展被禁用时无法接单，重启恢复依赖 Chrome 唤醒扩展。

## 网页显示

棋盘读取当前聊天区的 CSS 背景色，深底配白框，浅底配黑框。切换主题无需重新投放。侧栏和选项页独立跟随浏览器的明暗偏好。

装甲兵棋首次启用即展示中盘 Demo：红方在上、蓝方在下，前线各 6 格、后方各 2 个维修位。方形棋子包含顶视立绘、编号、烟幕余量、血条、星级、勋章及橙/紫/红三种异常图标；右侧网页投放目标宽度为 430 CSS px，窄屏自动适配。Demo 的伤害、等级和维修状态是展示样例，当前仅拉烟和回合推进可操作，不修改已有战斗状态。模块内容变更后需重新启用并按需审核授权。

打开目标 ChatGPT 标签页，通过侧栏选择要显示的单个模块，再选择右侧、左侧、最新回复下方、浮窗或网页全屏，点「投到 ChatGPT」。只在首次投放时按需申请 `https://chatgpt.com/*` 权限。拖标题可移动，右上角可折叠、放大或关闭。投放的是实时视图，跟随最新状态，不保存历史回合截图。

只向被选中的文档发送展示数据。切换对话、刷新目标页或后台重启后请重新投放。自动恢复 Tunnel 不会自动打开网页或将上次的画面发送到别的对话。不要把不希望显示在网页上的内容放在模块视图中。

装甲棋盘使用宿主内置 SVG 渲染器，模块只提供受限的 `kind: 'armor-board'` 和 `board: {r, b}` 结构化数据，每方固定 6 个前线格、2 个维修格；未知字段、非白名单状态和非法编号均不进入渲染器。原通用 `cells` 展示仍兼容。

## 自定义模块

把 **examples/counter/** 整个复制到 **extension/module/**，点「重新扫描」。若未出现，重新加载扩展。目录名以小写字母开头，限 40 个小写字母、数字、短横线。清单 `module.json` 中的 `id` 与目录同名，`api` 为 1，`title` 为显示名。

- 入口 `index.mjs` 是单文件、自包含的 ES 模块。以行首的简单命名声明（如 `export const tools`）导出 `initial`、`tools` 和可选的 `view(snapshot)`。沙箱通过 classic Worker 运行这些声明，不支持 import、转导出、默认导出和顶层 await。入口和清单各限 1 Mi 字符，返回的 JSON 限 256 Ki 字符。每次独立运行，不能依赖上次调用的 JS 全局变量。
- 工具声明包含 name、description、inputSchema、run(args, state, context)。可选 label、example、readOnly。模块自己检查参数，读取 `state.read()` 的副本，用 `state.write(value)` 提交候选状态。宿主复查权限后才保存。只读工具不允许写入。超时会销毁工作线程。
- 用 `view` 返回可序列化的 `{title,detail,columns,cells}`。单元格为 `{text,tone,highlight}`，tone 可用 r 或 b。宿主按文本绘制，不接受页面脚本、HTML 或任意资源地址。旧版 `render(root, state)` 不再执行。
- 修改清单、入口或执行适配器后，旧授权不会自动接受新包。重新加载扩展、停用旧绑定、审核新版本后启用，保存配置新版本，再签发会话。
- 沙箱用来隔离运行时能力。请自行检查来源和解压路径，勿让模块包覆盖扩展根文件。一个工具可以更改所属模块的状态，也可以将结果返回给其调用者。请核对工具语义再授权。

## 运行边界

- 遵循 [ToolHub V2 架构草案](https://github.com/STanJK/MCP-ToolHub/blob/24f85ab0c3352f2a58f3d2ad7c4b705d8cd38911/docs/ARCHITECTURE.md)。项目组织配置，授权取模块能力、配置版本和会话限制的交集。编辑配置不扩张旧会话，停用关联模块会撤销会话。保留最近 100 条工具调用审计，省略参数、输出、密钥及任意未知工具名。
- 本地密钥引用固定为 `core/tunnel-main/control-plane-api-key`。每次保存产生新的不可导出 AES-256-GCM 密钥和随机 IV，校验 Tunnel ID、版本和期限。密钥与密文保存在同一个扩展来源的 IndexedDB 内。管理口令只保护管理操作，未用来解密运行密钥。持久化适合个人受控环境，无法防护已被控制的浏览器、扩展宿主或本机账户。不需要自动恢复时建议保持临时模式。
- Service Worker 负责管理、授权、存储与 Tunnel。Offscreen Document 负责加载独立来源的沙箱和一次性 Worker，模块拿不到扩展 API、后台密钥或网页 DOM。管理页面仅接受本地交互，网页只接收展示数据。模块状态按模块 ID 在本地共享，项目或配置不是独立存档。
- 目前只支持 main 通道、最终 JSON-RPC 响应和通知确认。最近 256 个请求 ID 在当前连接内去重。断线或超时后先读盘，避免重复操作。暂不提供跨连接的恰好一次语义、上游逐会话令牌、流式进度或额外 OAuth 层。

## 验证

Node.js 22+ 在仓库根目录执行 `node --test tests/*.test.mjs`。浏览器测试使用独立临时目录、模拟控制面和固定网页，不读个人浏览器数据。安装 Playwright 及 Chromium 后执行 `node tests/chromium.mjs`。运行时没有第三方依赖。

参考 [Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)、[传输协议](https://github.com/openai/tunnel-client/blob/master/docs/protocol.md)、[Chrome 沙箱](https://developer.chrome.com/docs/extensions/reference/manifest/sandbox) 和 [Offscreen API](https://developer.chrome.com/docs/extensions/reference/api/offscreen)。
