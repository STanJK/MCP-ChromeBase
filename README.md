# MCP-ChromeBase 0.2.0

一个自用的 Chrome MV3 扩展。把可信模块放进 `extension/module/`，从侧栏本地调用，也可以手动接入 OpenAI Secure MCP Tunnel。直接加载源码即可运行，无需 npm 构建、本地 HTTP 端口或单独运行 tunnel-client。

**当前是实验版。** 已用模拟 Chrome API 和模拟 Tunnel 服务测试，尚未验证真实侧栏、网络权限或 ChatGPT 端到端调用。先用空闲的测试 Tunnel 和自带模块验收。

## 连接 ChatGPT

1. 在 Chrome 122+ 打开 `chrome://extensions`，开启开发者模式，选择「加载已解压的扩展程序」，指向仓库的 `extension/`。从旧版升级时点「重新加载」，确认允许扩展访问 `https://api.openai.com`。
2. 在 [Platform 的 Tunnel 管理页](https://platform.openai.com/settings/organization/tunnels) 选择或创建独立 Tunnel，确认组织和 ChatGPT 工作区关联正确。使用仅具备 **Tunnels Read + Use** 的受限运行密钥。创建或编辑 Tunnel 需要 Read + Manage。不要与正在运行的 ToolHub 或其他客户端共用 Tunnel ID。
3. 点扩展图标，在加载任何模块之前展开「选择模块并连接」，勾选「装甲兵棋」。将 Tunnel ID 和运行密钥直接填进扩展，点「连接并共享所选模块」。如果已经在本地启用了模块，先点「重新载入后配置」。密钥无需写入文件、聊天或命令行。
4. 保持侧栏打开，等状态显示「已连接」。首次空轮询可能需要十几秒。到 ChatGPT 添加私有自定义 MCP 服务器，连接方式选 **Tunnel**，选择同一个 ID。内置 MCP 没有额外 OAuth 层。请按工作区权限限制访问，避免将该连接开放给无关人员。
5. 先让 ChatGPT **只调用一次 `armor__state` 读取棋盘**。核对侧栏「调用记录」中的远端工具名和返回的回合数。再调用 `armor__smoke`，参数为 `{"unit":"r02"}`，确认 R02 高亮。不要只凭「已连接」判断成功，该状态只代表轮询有响应。
6. 点「断开」停止接单。关闭或刷新扩展页面也会断开，重连需要重新输入密钥。侧栏在切换标签时若被卸载，可以改用扩展的「详情 → 扩展程序选项」并让该页保持打开。请只打开一个模块台页面。

### 排错

| 现象 | 检查项 |
| --- | --- |
| HTTP 401 / 403 | 密钥是否有效，运行密钥和操作人是否拥有对应组织的 Tunnels Read + Use 权限 |
| 轮询 HTTP 404 | 检查完整的 Tunnel ID 和所选组织 |
| 轮询网络错误 | 检查扩展站点访问权限、网络或代理能否直连 `api.openai.com:443` |
| 已连接但没有工具 | 确认插件指定同一 Tunnel，关闭占用同一 ID 的其他客户端，重新发现工具 |
| 回传失败或超时 | 先读盘确认动作是否已生效，再决定是否重试 |

## 只在本地试用

1. 解压，保留目录结构。在 Chrome 122 或更高版本打开 `chrome://extensions`，开启开发者模式。
2. 选择「加载已解压的扩展程序」，指向包含 `manifest.json` 的 **extension** 目录。点击扩展图标打开侧栏。也可以从「详情 → 扩展程序选项」在独立标签页打开。测试时只用一个窗口和一个面板。
3. 启用「装甲兵棋」，点「列出工具」。展开下方 JSON-RPC 记录，应有 `armor__smoke`、`armor__advance`、`armor__state` 三个工具。
4. 保持默认 R02，点「拉烟」。它会高亮。点一次「下一回合」应保留烟幕，再点一次应消失。只做了各六个前线单位和烟幕计时，未实现完整对局。
5. 把压缩包里 **examples/counter** 整个目录复制到 **extension/module/** 下。确认 `extension/module/counter/module.json` 与 `index.mjs` 在同一层。点「重新扫描」，然后启用两个模块，再列出工具，应多出 `counter__add`。点「加一」只改变计数器。停用计数器再列出工具，应恢复为三个。
6. 若新目录未出现，在扩展管理页点该扩展的重新加载按钮，然后重新打开侧栏。侧栏枚举异常时，可用扩展选项页复测，区分目录问题和页面环境问题。页面重开或重新扫描后需再次启用模块，回合及计数会保存在本地。

## 模块约定

以 `examples/counter` 为模板。目录名为小写字母开头的短 ID，可包含数字和短横线，最多 40 字符。清单 `module.json` 的 id 与目录同名，api 为 1，title 为显示名。扫描时只读取清单。手动启用后才在扩展页面导入固定入口 `index.mjs`。

- `initial` 提供可 JSON 序列化的默认状态。工具通过 `state.read()` 读副本，`state.write(value)` 保存。
- `tools` 是工具数组。每项提供 name、description、inputSchema 和 run(args, state, {signal})，可选 label 和 example。宿主将工具名拼成 `模块ID__工具名`。每个工具自行校验参数。本版支持无参数按钮、单字段枚举选择器和 JSON 编辑框。
- 可选的 `render(root, snapshot)` 在启用和调用后绘制模块视图。未提供时显示状态 JSON。

## 实现范围

- `extension/tunnel.mjs` 使用固定的 OpenAI HTTPS 地址。对 `/v1/tunnels/{id}/poll` 发起 12 秒长轮询，接收 `main` 通道的 JSON-RPC，向 `/response` 回传结果。按顺序处理命令，回传时使用各命令原始的分片令牌。退避重试只复用已生成的响应。连接内记住最近 256 个请求 ID，重启后不保证去重。
- `extension/worker.js` 管理单个连接。只把 JSON-RPC 和截止时间交给侧栏。密钥在连接时经过扩展内部端口，输入框在模块导入前清空并移除。扩展不将密钥写入本地存储、源文件或调用记录。浏览器开发者工具仍可能显示网络请求头，不要分享包含凭据的抓包或截图。
- `extension/panel.mjs` 和 `extension/core.mjs` 在侧栏执行工具，更新棋盘。连接期间只能共享本次选中的模块，其全部工具均可被远端调用，包括改动状态的工具。异步模块应遵守取消信号。已发生的操作不会自动撤销。
- 仅加载可信模块。模块和宿主共享扩展权限，模块可以访问本地状态和获准的网络地址。目录划分和界面停用不提供安全沙箱。不要向他人分发带有自己的凭据的版本。
- 支持 `initialize`、初始化通知、`ping`、`tools/list`、`tools/call` 及会话终止确认。只返回最终结果，未实现流式进度、多通道、OAuth、mTLS 或无人值守常驻。浏览器休眠或后台被回收可能断线。

## 开发验证

在仓库根目录用 Node.js 22+ 执行 `node --test tests/*.test.mjs`。测试不访问真实 Tunnel，不需要密钥。覆盖目录发现、工具注册、远端请求刷新棋盘、分片路由、鉴权失败、退避重试、重复投递、超时与断开。

参考 [OpenAI 配置指南](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)、[官方传输协议](https://github.com/openai/tunnel-client/blob/master/docs/protocol.md)、[OpenAPI](https://github.com/openai/tunnel-client/blob/master/docs/openapi.json)、[Chrome 跨域请求](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) 和 [Service Worker 生命周期](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle)。
