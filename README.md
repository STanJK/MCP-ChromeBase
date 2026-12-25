# MCP 模块台 · 本地实验 0.1.0

这个原型只验证一件事。解压一份模块后，扩展能否发现它、按需注册工具，并把一次调用反映到侧栏里。自用开发版，直接运行 ES 模块，无需 npm、构建步骤或本地服务。

## 在 Chrome 中试用

1. 解压，保留目录结构。在 Chrome 122 或更高版本打开 `chrome://extensions`，开启开发者模式。
2. 选择「加载已解压的扩展程序」，指向包含 `manifest.json` 的 **extension** 目录。点击扩展图标打开侧栏。也可以从「详情 → 扩展程序选项」在独立标签页打开。测试时只用一个窗口和一个面板。
3. 启用「装甲兵棋」，点「列出工具」。展开下方 JSON-RPC 记录，应有 `armor__smoke`、`armor__advance`、`armor__state` 三个工具。
4. 保持默认 R02，点「拉烟」。它会高亮。点一次「下一回合」应保留烟幕，再点一次应消失。只做了各六个前线单位和烟幕计时，未实现完整对局。
5. 把压缩包里 **examples/counter** 整个目录复制到 **extension/module/** 下。确认 `extension/module/counter/module.json` 与 `index.mjs` 在同一层。点「重新扫描」，然后启用两个模块，再列出工具，应多出 `counter__add`。点「加一」只改变计数器。停用计数器再列出工具，应恢复为三个。
6. 若新目录未出现，在扩展管理页点该扩展的重新加载按钮，然后重新打开侧栏。侧栏枚举异常时，可用扩展选项页复测，区分目录问题和页面环境问题。页面重开或重新扫描后需再次启用模块，回合及计数会保存在本地。

## 模块约定

以 `examples/counter` 为模板。目录名为小写字母开头的短 ID，可包含数字和短横线，最多 40 字符。清单 `module.json` 的 id 与目录同名，api 为 1，title 为显示名。扫描时只读取清单。手动启用后才在扩展页面导入固定入口 `index.mjs`。

- `initial` 提供可 JSON 序列化的默认状态。工具通过 `state.read()` 读副本，`state.write(value)` 保存。
- `tools` 是工具数组。每项提供 name、description、inputSchema 和 run(args, state)，可选 label 和 example。宿主将工具名拼成 `模块ID__工具名`。每个工具自行校验参数。本版支持无参数按钮、单字段枚举选择器和 JSON 编辑框。
- 可选的 `render(root, snapshot)` 在启用和调用后绘制模块视图。未提供时显示状态 JSON。

## 边界与复测

- 仅加载自己信任的代码。模块和宿主在同一扩展上下文，存储按名称区分，没有安全隔离。停用只注销工具并清空视图，重新载入页面才会销毁原页面的执行环境。
- 扩展只申请 sidePanel 权限，没有站点授权、页面注入、网络传输或密钥输入。面板内的请求走本地 JSON-RPC 分发函数，只实现了部分 MCP 方法。当前无法从 ChatGPT 调用，也没有验证后台存活或多窗口协调。
- 开发者可用 Node.js 22+ 在本目录运行 `node --test tests/*.test.mjs`。测试会在临时目录复制模块，并用替身模拟 Chrome 文件目录 API 和 DOM。实际的扩展安装、目录刷新与侧栏显示仍需在 Chrome 验收。
- 参考 [Chrome Runtime](https://developer.chrome.com/docs/extensions/reference/api/runtime#method-getPackageDirectoryEntry)、[Side Panel](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)、[Secure MCP Tunnel 协议](https://github.com/openai/tunnel-client/blob/master/docs/protocol.md)。
