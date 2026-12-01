# 开发说明

## 源码到插件的安装流程

产品形态是桌面聊天内的插件。源代码、插件发行包、安装源、运行缓存分别承担不同职责。

| 阶段 | 操作 | 生成/使用的位置 | 是否已经安装 |
| --- | --- | --- | --- |
| 下载源码 | git clone 或 Source code ZIP | `src/`、`scripts/`、`tests/`、文档、package.json | 否 |
| 安装依赖 | npm ci --ignore-scripts | 下载目录的 `node_modules/` | 否 |
| 构建 | npm run build | 下载目录的 `dist/` | 否 |
| 安装 | npm run plugin:install | 准备 `.local/install-marketplace/`；注册后由 Codex 写入安装缓存与启用配置 | 是，命令成功后 |
| 验证 | npm run plugin:verify | 启动已安装缓存中的 MCP，检查版本、入口与 UI | 验证已安装结果 |
| 日常使用 | 在目标聊天打开“执行轨迹” | 桌面启动安装缓存中的 Node 服务，界面在宿主面板展示 | 使用已安装副本 |

源码到安装副本的目录示意：

~~~text
下载的源码目录/
├── src/                         开发源码
├── scripts/                     构建、安装、验证、打包工具
├── tests/                       永久测试
├── node_modules/                npm ci产生的开发/构建依赖
├── dist/                        build生成的运行文件
└── .local/install-marketplace/   当前安装器准备并注册的本地市场

CODEX_HOME（默认 ~/.codex）/
├── config.toml                  Codex记录市场来源与插件启用状态
└── plugins/cache/agentus-local/agentus-trace/<版本>/
    ├── .codex-plugin/plugin.json
    ├── .mcp.json                 安装时写入本机Node路径，cwd相对缓存根
    └── dist/                    实际运行文件，无需源码和node_modules
~~~

`npm ci` 只是依赖安装，`build` 只是编译；二者都不调用插件注册。`plugin:install` 通过 Codex CLI 注册市场并安装，`plugin:verify` 单独启动缓存检查，不代表原生菜单点击已验收。`--prepare-only` 仅准备市场目录，尚未注册安装。

预构建发行包已经包含 `dist` 和打包后的验证器。普通用户下载 Release 附件，直接运行 `node scripts/install.mjs` 与 `node dist/verify-plugin.mjs`，跳过依赖下载和构建；日常仍在桌面内使用同一个插件。

### 当前下载目录与缓存的依赖

当前安装器把市场放在下载目录的 `.local/install-marketplace`，Codex配置保留该来源路径。Node服务的运行入口在缓存内，所以无需打开源码或保留安装终端；市场管理却仍依赖下载目录。

隔离CODEX_HOME验证了两种结果：移开下载目录后，缓存的独立MCP验证通过；插件列表则因市场清单路径失效而报错。从另一个目录再次运行安装器能更新市场来源。当前可删除原压缩包，解压/源码目录应保留，不能仅凭缓存独立运行就承诺整目录可删。

官方[插件打包说明](https://developers.openai.com/plugins/build/plugins#how-local-marketplaces-work)区分市场与安装缓存；[CLI命令说明](https://learn.chatgpt.com/docs/developer-commands#codex-plugin-marketplace)说明市场注册和插件安装是不同操作。本文的具体路径和行为以本项目安装器及隔离CLI验证为准。

## 源码阅读路线

先完整走一次[使用流程](USAGE.md#已安装打开当前聊天的轨迹)，再按下面顺序读源码。初次阅读不需要从文件系统细节开始。下表文件位于克隆的源码目录；安装缓存只含运行产物，也可在[GitHub源码目录](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src)在线阅读。

| 顺序 | 文件 / 核心入口 | 读完要理解的问题 |
| --- | --- | --- |
| 1 | [core/contracts.ts](../src/core/contracts.ts) | 列表事件、按需详情、revision/generation分别表示什么？ |
| 2 | [cli.ts](../src/cli.ts) 的main | 同一套服务怎样装配成原生MCP、手动预览或固定demo？ |
| 3 | [host/codex/mcp-server.ts](../src/host/codex/mcp-server.ts) 的createTraceServer、ConversationBindings | 点击原生入口后，宿主threadId怎样换成受限token？ |
| 4 | [reader/trace-service.ts](../src/reader/trace-service.ts) 的readTimeline、readDetail | 怎样串行刷新、分页、缓存，并限制子会话访问？ |
| 5 | [adapters/codex/session-repository.ts](../src/adapters/codex/session-repository.ts) 的readIncremental | 怎样验证日志身份，只读新增字节，并保留UTF8半行？ |
| 6 | [adapters/codex/normalizer.ts](../src/adapters/codex/normalizer.ts) 的ingest、message、toolResponse | 怎样归并镜像消息、配对工具调用与结果，保留可读原始引用？ |
| 7 | [ui/main.ts](../src/ui/main.ts)、[ui/transport.ts](../src/ui/transport.ts) | 原生App桥与HTTP预览怎样共用TraceClient？ |
| 8 | [ui/viewer.ts](../src/ui/viewer.ts)、[ui/view-model.ts](../src/ui/view-model.ts) | 怎样把DTO投影成轮次/三轨/检查器，并处理暂停与过期响应？ |

一次原生打开的调用链：点击“执行轨迹” → trace_open接收宿主_meta.threadId → 返回UI与绑定token → NativeTraceClient调用trace_timeline → TraceService → DAO增量读取 → Normalizer生成DTO → viewer渲染。点击某行时才调用trace_detail读取详情。

几个容易混淆的地方：

- threadId来自宿主；标题/目录仅显示。token只允许根聊天及经验证的明确子链，不能按任意UI输入读取其他聊天。
- revision表示内容更新，generation表示源文件被替换/截断；后者需要丢弃旧分页、选中项与在途响应。
- paused控制是否读取；follow控制是否自动滚动。阅读旧窗口时保留窗口，只更新已有事件和选中详情。
- 工具“未返回”不能用参数冒充结果；缺schema与本地预算省略分开表示。
- raw是有界可读投影；opaque加密字段不还原，工具arguments原字符串可在保留的raw中检查。

新增中文注释放在这些边界与状态转换处，不改变业务行为，也不逐行复述简单赋值。

## 命令

Node.js24+；Python3仅用于开发期发布检查和ZIP打包，产品运行时不依赖Python。

从源码安装插件：

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

源码检查：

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

Windows Desktop 26.1120.6357.0（runtime 0.171.0-alpha.13.2）中，“新建标签页→打开旁⋯→执行轨迹”已实际打开并显示当前真实记录，宿主日志亦有ready/trace_open/后续读取证据。跨聊天切换、隐藏恢复、多窗口及macOS桌面需单独验收；CI只检查Node层，合成宿主不能代替这些验收。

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

这些项目拥有自己的客户端与运行时，不能用其tab/路由实现证明Codex允许任意UI注入。Windows当前聊天入口和metadata实传已有确认；A/B切换与完整生命周期仍单独验收。


## 框选与用量口径

[core/metrics.ts](../src/core/metrics.ts)只处理明确数值，不按字符估Token。token_usage_record的usage/turn_token_usage/thread_token_usage分别为请求、整轮和线程快照；token_count.info提供累计/最近用量与上下文窗口。统计按最新快照覆盖，不能把快照反复相加。对应官方定义见[TokenUsageRecord](https://github.com/openai/codex/blob/main/codex-rs/protocol/src/protocol.rs)。

每会话normalizer保留一份类型化metrics，TimelineDTO透传，因此翻到旧窗口仍显示最新全会话统计。换generation重建normalizer，统计同时清空；外来线程记录在进入scope前拒绝。

TaskComplete的duration_ms与time_to_first_token_ms是回合口径。只有同一轮的明确output_tokens与duration_ms齐全时计算回合均速，含工具/等待；普通日志没有纯生成区间，不能用duration-ttft作替代。

框选在ui/view-model的rangeEventIds按当前投影做区间相交；viewer使用指针捕获，绘制三轨覆盖层并高亮稳定ID，松开后冻结ID集合。拖动时不替换概览，普通追加保留集合；换源清除。清除/布局切换/单点查看与多选汇总分别处理，不为每个选中项批量请求详情。

去重遵守证据边界：同轮次、完整文本一致、互补来源，且有provider turn元数据时允许provider/runtime不同ID镜像归并；同源重复发送或不同明确ID缺少关联证据时仍保留。Reasoning.summary_text现在参与可读摘要归并；无call_id的独立返回显示实际工具名并标未关联，不按相邻位置配对。


## 回合与会话统计

[core/statistics.ts](../src/core/statistics.ts)只保存常数大小累加器，每个保留事件携带上次贡献，镜像、调用返回、计时修订只应用差额。详情按原有预算淘汰，来源统计不随分页归零；换generation重建统计。

Scope在已记录回合ID或开始边界首次出现时分配turnNumber；tool按明确callId分配同回合stepNumber。UI消费稳定编号，不用可见分组下标推算全局轮次。缺少证据保持未标识；执行中补充提问不自动拆轮。

TaskComplete的duration_ms/time_to_first_token_ms是回合口径；只对输出与计时齐全的回合计算加权均速。工具用时为明确时长或记录起止差的累计，可重叠，不用于反推模型耗时。统计栏使用原生details/summary，无图表依赖。

版本变化维护[CHANGELOG.md](../CHANGELOG.md)，README只留摘要，详细个人进度保持忽略。独立打包测试验证运行副本无需源码或node_modules；Node仍为运行依赖。


## 周期刷新与详情缓存

可见且未暂停时每秒检查，follow只控制滚动，不控制读数。refreshPinnedWindow更新已显示行，并只追加与窗口尾部连续的新事件，最多保留300行；断开或满额时使用新增提示。latestTailId独立于显示窗口跟踪尾部，即使总事件量达到3000保留上限也能提示新记录。

详情缓存另存版本标识，版本过期仍保留内容；每个键最多一个在途请求。迟到但同聊天/同generation的内容可先显示，较旧版本不覆盖更新的列表状态，再补读新版本。换源/聊天仍拒绝迟到结果；无变化时不重新读取详情。


## 执行过程与代码层级

| 文件/目录 | 职责 |
| --- | --- |
| src/core/contracts.ts | DTO、操作事实、证据引用与过程合同 |
| src/adapters/codex/activity.ts | 有限命令/补丁/计划语义提取，不执行输入脚本 |
| src/adapters/codex/normalizer.ts | 调用/返回归并、输入编号、明确回合边界与操作事实 |
| src/core/execution.ts | 纯投影：当前状态、输入分段、文件/验证及候选后续关联 |
| src/reader/trace-service.ts | 只读DAO编排、会话隔离、按revision缓存与摘要传输 |
| src/ui/execution-view.ts | 过程/文件/异常呈现；使用共享dom.ts控件 |
| src/ui/viewer.ts | 阅读状态、视图导航、证据详情、刷新生命周期 |
| src/core/version.ts | 从package.json取运行版本，构建时内联 |
| scripts/distribution.mjs | 安装和发行共用的公开文件白名单 |

核心运行语言为TypeScript，Node24承载MCP和文件读取，浏览器原生DOM/CSS负责显示。没有Python服务、C++编译层或大型图数据库。Python标准库只用于开发期公开边界测试及ZIP打包，不是插件运行依赖。

操作事实区分补丁、工具参数与命令目标；shell只识别有限的直白命令，复合脚本和JS编排保持整体。计划只读取已保存plan条目。用户补充只增加阅读分段，不改写Codex turnId。候选重试限制在同一输入分段，依据完整保留参数指纹或明确目标，不按相邻位置认定因果。

过程摘要每个来源版本计算一次；UI传sinceRevision，未变化时不重复传输摘要。列表有界，详情沿原有能力令牌按需读取；较早证据采用单个固定详情项，不强行拼进当前分页。

## 生成发行包

~~~sh
npm run package
~~~

输出在被忽略的.scratch/releases，仅按白名单打包，无个人Node路径、AGENTS、真实日志和本地规划。构建同时生成dist/verify-plugin.mjs，发行包安装/验证均无需node_modules。发布前审查ZIP文件列表、校验SHA256、执行独立目录验证并等待三平台CI；使用同一份文件作为release资产。
