# 开发说明

## 命令

Node.js24+；Python3仅用于开发期发布检查，产品运行时不依赖Python。

~~~sh
npm ci --ignore-scripts
npm run typecheck
npm test
python -B -m unittest discover -s tests -v
npm run check
npm run plugin:verify
~~~

npm test先构建真实产物再跑测试。npm run check合并类型、构建、协议、读取、归一化和发布边界测试。

## 分层

| 模块 | 职责 |
| --- | --- |
| core/contracts.ts | DTO：身份、摘要、详情、分页、revision/generation、只读客户端 |
| adapters/codex/session-repository.ts | DAO：允许目录内定位、metadata验证、明文增量和压缩读取 |
| adapters/codex/normalizer.ts | 规范化消息、工具配对、状态、公开推理、明确子任务和原始引用 |
| reader/trace-service.ts | 同源读取串行化、4会话LRU、分页详情，无后台watcher |
| host/codex/mcp-server.ts | 原生入口、宿主身份、绑定令牌、只读工具与UI资源 |
| host/codex/preview-server.ts | 回环预览和人工选择，不冒充宿主绑定 |
| ui/transport.ts | MCP Apps/预览桥，不解析日志 |
| ui/viewer.ts和view-model.ts | 中文轨迹、并行跨度、阅读状态和窗口化 |

core无IO。不要为DTO/DAO建立仅转发参数的冗余类。

revision是内容更新，generation是源文件替换/截断。新generation必须清空旧事件、详情和分页游标；普通追加也应更新已展开工具的结果。

## 读取和预算

列表只读取有限候选头；可选session_index.jsonl仅取最多2MiB尾部/最近2000条用于显示标题，10秒缓存，不参与身份验证；打开指定日志才流式遍历正文。明文保留byte cursor和UTF8半行，无变化零正文读取，追加最多额外检查128字节指纹。压缩变化需回放，2MiB单记录和256MiB单次解压上限。

每会话3000事件/8MiB详情；服务最多4会话，UI事件窗口300、详情缓存4。未知、缺结果、截断和证据投影均可见。不能把时间空隙叫思考时长，也不能把静态JS声明当已执行。

宿主是否池化跨窗口进程尚未验收；不要将服务内共享宣传为全局单进程。

## 验证

永久测试使用合成fixture和临时目录，覆盖身份、工具乱序/跨回合复用、半行、替换、压缩、分页、预算、MCP绑定、预览权限和并行跨度。stdio测试启动真实构建服务；独立打包测试直接使用公开.mcp.json的args/cwd，不人为展开占位符。

Windows真实读取烟测只报告数量、类别、耗时、增量字节和内存，不保存/上传原始对话。公开截图只使用demo。

CI检查Node层；真实桌面入口、聊天切换、隐藏恢复和进程实例数需各平台单独验收，不得把合成宿主测试写成桌面通过。

## 分发和贡献

npm run build生成dist/server.mjs、dist/viewer.html和打包依赖的完整许可。安装副本不需要node_modules，仍需Node24。

npm run plugin:install -- --prepare-only只准备白名单安装产物。正常安装再注册本地marketplace。源码不上传个人marketplace或安装时的绝对Node路径。

长期开发工具放scripts，永久测试放tests，一次性实验放被忽略的.scratch；详细个人研究/进度不随Git发布。README两语保持能力、状态和授权一致。

提交前审阅暂存内容并跑路径守卫。首次纳入钩子保留可执行位，本地启用：

~~~sh
git config --local core.hooksPath .githooks
~~~

借第三方代码须登记固定commit、原/目标路径、修改并保留版权许可。原创部分的非商业授权不取消依赖原有权利。


## 原生接入与UI约定

legacy .codex-plugin/plugin.json + .mcp.json使用args ./dist/server.mjs和cwd .。此加载路径不会展开${PLUGIN_ROOT}；新portable manifest的展开规则不能混用。入口只做可信绑定并返回UI，读取错误在面板内呈现。

使用MCP Apps SDK的applyDocumentTheme、applyHostStyleVariables与applyHostFonts接收宿主样式；不依赖ChatGPT内部DOM或未公开组件。紧凑按钮/线性图标为独立实现，颜色、字体、边框优先使用宿主变量。

三轨概览、轮次ledger和右侧inspector共享稳定event ID。sourceTypes、channel、model、usage、metadata只来自实际记录。model是已保存上下文，不能宣称每次请求配置完整；schema只读当时记录；TTFT与吞吐缺证据时不计算。

可借鉴的具体模块（学习交互与数据结构，未复制实现）：

- [DeepSeek TrajectoryTable](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/TrajectoryTable.tsx)：紧凑行、分组和检查器。
- [DeepSeek timeline](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/client/ui-trajectory/src/client/timeline.ts)：输入/模型/工具三轨与序列/时间投影。
- [OpenCode projection](https://github.com/anomalyco/opencode/blob/095d8634f8ffb5041b74726b4fe7c0f76efb7c5d/packages/session-ui/src/timeline-next/projection.ts)：先构建turns，再构建稳定rows。
- [OpenCode Code Mode](https://github.com/anomalyco/opencode/blob/095d8634f8ffb5041b74726b4fe7c0f76efb7c5d/packages/session-ui/src/timeline-next/codemode.ts)：从运行时metadata得到子工具，不能从JS声明推断执行。
- [官方legacy加载器](https://github.com/openai/codex/blob/ccf9be8cc458bd6b8336fe84d68d8893f2691a5e/codex-rs/codex-mcp/src/plugin_config.rs#L254)：相对cwd基于插件安装根解析。

这些项目拥有自己的客户端与运行时，不能用其tab/路由实现证明Codex允许任意UI注入。真实宿主菜单、metadata实传、A/B切换和生命周期验收单独记录。
