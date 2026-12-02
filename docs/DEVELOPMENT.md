# 开发说明

[返回 README](../README.md) · [安装、更新与卸载](../README.md#快速入手) · [日常使用](USAGE.md)

## 源码到插件的安装流程

**安装当前 checkout 的入口是 `node scripts/install.mjs`，不是 `scripts/update.mjs`。** 下面的命令按源码根目录执行；使用脚本的绝对路径时，安装器也会通过 import.meta.url 找到源码根。

源码包存在src/cli.ts时，先通过当前Node运行npm-cli.js执行ci --ignore-scripts，再直接运行build.mjs；预构建包跳过此步。两种方式随后共用固定市场准备、CLI安装和实际MCP验证。根目录由import.meta.url确定，与终端当前目录无关。

| 阶段 | 负责文件 | 行为 |
| --- | --- | --- |
| 环境检查 | scripts/install-support.mjs | 检查CLI的--version；Windows支持exe、npm shim的JS入口及当前用户Store登记 |
| 源码构建 | scripts/install.mjs + build.mjs | 直接Node argv调用npm入口和构建，不经过PowerShell脚本或shell拼接 |
| 固定安装源 | scripts/install.mjs | 按白名单复制到CODEX_HOME/agentus-trace/marketplace，不复制私人文件 |
| 注册与安装 | 官方Codex CLI | 更新agentus-local来源并安装到宿主版本缓存，不直接改缓存/配置文件 |
| 验证与提示 | dist/verify-plugin.mjs | 独立启动安装MCP检查版本、入口和UI，验证成功后才打印整体成功 |

~~~text
下载源码/预构建包 → node scripts/install.mjs
                    ↓ 源码时自动依赖/构建
CODEX_HOME/agentus-trace/marketplace/       固定安装源
  .agents/plugins/marketplace.json
  plugins/agentus-trace/
                    ↓ Codex CLI注册和安装
CODEX_HOME/plugins/cache/agentus-local/agentus-trace/<版本>/
  .codex-plugin/plugin.json
  .mcp.json                               本机Node路径与相对cwd
  dist/                                   实际运行文件
~~~

安装成功后不依赖下载目录，但固定市场源、运行缓存、Node需保留。0.1.4的市场位于下载目录.local/install-marketplace，需新版重新注册成功后才可删除旧来源。--prepare-only仍只在下载目录准备.local/install-marketplace，不修改用户安装，不报告整体成功。

Windows CLI查找顺序为PATH、常规用户安装位置、Get-AppxPackage的当前用户OpenAI.Codex登记；路径按实际包信息获取，不写死版本，也不改PATH。npm shim转换为其已安装JS入口，所有子进程传argv，不拼cmd字符串。自定义位置可通过--codex指定。macOS使用PATH中的CLI；文件复制/市场目录/进程调用共用跨平台代码。

官方[插件打包说明](https://developers.openai.com/plugins/build/plugins#how-local-marketplaces-work)区分市场与安装缓存；CLI负责实际注册。新版回归包含合成CLI编排与真实MCP、移走下载目录后市场仍可读、无缓存错误提示及跨平台路径；原生桌面与macOS实机另验。

## 开发时怎样把修改装进桌面

以下命令均在自己的 Git 仓库根目录执行。首次克隆与预构建包用户命令见 [README](../README.md#快速入手)。

**同步远端源码，再安装：**

~~~sh
git pull --ff-only
node scripts/install.mjs
~~~

先确认 pull 成功；若有冲突或未提交修改，先处理 Git 提示。安装器不运行 git pull，也不替你合并改动。

**只安装本地修改：**

~~~sh
node scripts/install.mjs
~~~

这个操作会重新准备锁定依赖并构建当前源码，再更新固定安装源和 Codex 缓存。没有必要发布一个新版本才能测试本地修改。若同版本缓存被桌面占用，任务结束后完整退出并保持关闭，再重跑安装；不以强杀其他任务来处理占用。

**仅更新到公开发行版：**

~~~sh
node scripts/update.mjs
~~~

这条命令构建 `dist/update.mjs`，以 `--source` 读取当前固定安装源版本，然后查询 GitHub 的公开 Release；只有更高发布版才下载并安装。**它不会把当前 `src` 的改动安装进去，也不运行 git pull。** `--source` 表示从安装清单取得比较版本，不表示“使用本地源码安装”。

| 操作完成 | 改变了什么 | 尚未完成什么 |
| --- | --- | --- |
| git pull | 当前 Git checkout | 构建、安装、运行服务重新载入 |
| build | 当前 checkout 的 dist | 安装、运行服务重新载入 |
| install.mjs 验证成功 | 固定安装源与 CLI 管理的运行缓存 | 已打开桌面的旧服务重新载入 |
| update.mjs 安装并验证成功 | 已发布版本的安装副本 | 源码同步、未发布改动部署、旧服务重新载入 |

已运行服务不会因磁盘文件被覆盖而热更新。等任务结束，完整退出并等旧主进程结束，再打开轨迹。面板/服务版本来自运行中的构建；如果只改代码而没改版本号，要核对实际功能或文案，版本号相同不足以证明代码相同。

源码保留在自己的开发目录；固定安装源仅复制白名单材料和运行产物。卸载插件保留 checkout、node_modules、dist 和本地 Git 改动，详见[文件所有权](../README.md#安装到了哪里卸载删除什么)。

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
| 8 | [ui/viewer.ts](../src/ui/viewer.ts)、[ui/view-model.ts](../src/ui/view-model.ts)、[ui/trace-view.ts](../src/ui/trace-view.ts) | 怎样把DTO投影成轮次/三轨/检查器，并处理暂停与过期响应？ |

一次原生打开的调用链：点击“执行轨迹” → trace_open接收宿主_meta.threadId → 返回UI与绑定token → NativeTraceClient调用trace_timeline → TraceService → DAO增量读取 → Normalizer生成DTO → viewer渲染。点击某行时才调用trace_detail读取详情。

几个容易混淆的地方：

- threadId来自宿主；标题/目录仅显示。token只允许根聊天及经验证的明确子链，不能按任意UI输入读取其他聊天。
- revision表示内容更新，generation表示源文件被替换/截断；后者需要丢弃旧分页、选中项与在途响应。
- paused控制是否读取；follow控制是否自动滚动。阅读旧窗口时保留窗口，只更新已有事件和选中详情。
- 工具“未返回”不能用参数冒充结果；缺schema与本地预算省略分开表示。
- raw是有界可读投影；opaque加密字段不还原，工具arguments原字符串可在保留的raw中检查。

新增中文注释放在这些边界与状态转换处，不改变业务行为，也不逐行复述简单赋值。

## 命令

Node.js24+；Python3仅用于开发期发布检查和ZIP打包，产品运行时不依赖Python。新增scripts/install-support.mjs集中处理安装期命令定位；tests/installer.test.mjs保护真实打包安装与错误行为。

普通源码安装：

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
node scripts/install.mjs
~~~

手工构建/检查（均在源码根目录运行；Windows 的 npm.ps1 若被策略阻止，可将 npm 替换为 npm.cmd）：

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

## 更新器与版本检查

`src/updates/releases.ts` 读取固定仓库的发布元数据；`install-update.ts` 负责有限下载、SHA256、受限路径解压及复用安装器；`cli.ts` 是命令入口。前端通过只读 `trace_check_update` 查询；0.1.7新增app-only维护写工具 `trace_install_update`，仅用户点击后启动固定路径的一次性更新器。`trace_update_status`读取结果。参数只有已绑定令牌及发布版本，不接收命令或文件路径，不经过shell。更新进程独立、无父进程管道，不阻止MCP退出。面板打开时检查一次版本，普通轨迹刷新不检查版本。

构建生成独立 `dist/update.mjs`，fflate解压实现只打包进更新器。安装验证通过后将它复制到 `CODEX_HOME/agentus-trace/update.mjs`。以后即使删除下载目录也能更新。更新器临时解压发行包，调用包内 `scripts/install.mjs`，成功或失败均清理自有临时目录，不生成备份、常驻服务，不停止桌面或Agent。

`git pull` 只改变源码；构建/安装后才改变固定安装源与缓存。磁盘文件更新不会替换运行中的代码，因此面板/服务版本分别显示，待任务完成再重载核对。服务退出通过Repository级AbortController停止共享索引和元数据流，而非只取消正文。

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

## 紧凑面板布局

viewer.ts把来源详情置于页头、导航和工具区放在同一个可换行容器、底部统计与只读说明共行。execution-view.ts把当前状态呈现为单行，补充信息用原生details按需展开，并复用每聊天的展开状态Set；不改变事件/计时口径。styles.css以容器宽度排布，不靠缩小正文或移除控件压缩高度。

## 生命周期与重开排查

NativeTraceClient拥有PostMessageTransport。dispose唤醒并清除初始等待、阻止后续绑定/读数、AbortController取消已有请求；host teardown期间保留传输来回送确认，pagehide再关闭桥。握手迟到和主题通知在关闭后不写回。后端统一处理stdin end/close、SIGINT/SIGTERM和stdout EPIPE，释放reader并关闭MCP，不强杀宿主或其他任务。

tests/lifecycle.test.ts覆盖迟到握手、初始化等待、在途取消、真实App/AppBridge teardown确认和原始子进程管道关闭。关闭面板只释放该面板，不假定整个宿主共享服务也应结束。后端进程测试直接观察exit，不借SDK客户端自动强杀掩盖退出问题。

宿主主进程getConnection/createAppHost异常与本插件的EPIPE并非同一异常。修复生命周期缺口后仍要通过原生重开对照核实相关性；不做未经授权的自动重启、不改Electron包、不注入重开延时。真实宿主日志与个人截图只留本地。


## 桌面连接与退出边界

正常启动顺序为宿主启动本地app-server、初始化并注册local执行连接，再创建依赖它的AppView服务。轨迹UI通过宿主消息桥访问插件MCP服务；插件不创建/删除宿主的local连接。

关闭面板取消前端请求和定时器；宿主结束MCP管道后，插件取消读取并退出。更新安装是显式维护操作，短时更新器可完成后退出，不负责桌面激活或连接注册。面板退出和宿主退出是不同生命周期，不能在关掉单个面板时强杀其他连接共用的服务。

快速重开异常的候选宿主修复是：确认退出后立即门禁激活/恢复请求，将激活保留给可用的新实例；新建AppView等待连接就绪；连接缺失返回可恢复的IPC结果。必须覆盖取消退出后的恢复行为。仅延迟插件、吞掉异常或延长固定等待都不足以验证修复。Agentus Trace不注入或修改桌面程序；插件因果仍需启用/禁用对照。


## 统一管理入口

Windows的scripts/setup.ps1从固定GitHub仓库获取最新发行包（含预发布），核验SHA256后在系统临时目录运行dist/manage.mjs，结束后清理；不改变执行策略，恢复会话偏好。管理器支持install/update/uninstall/status和交互菜单，调用既有安装器或卸载核心。Agentus Trace.cmd将工作目录切到用户主目录后运行管理器，避免以Downloads目录作为进程工作目录。

scripts/uninstall-core.mjs复用官方插件CLI；仅对明确的文件共享/占用错误等待最多60秒，提示用户保持宿主关闭，不强杀进程。注册、缓存和固定安装源的所有权检查与验证仍保留。下载管理器不是常驻软件，实际插件仍由Codex从缓存加载。


## 轨迹阅读模型

normalizer为事件保存sequence（同一来源的首次记录位置）、稳定turnNumber/stepNumber，以及toolCallRecorded/toolResultRecorded/resultPreview。streaming item_started与item_completed通过同一scope内的item身份更新同一事件；迟到的started不能覆盖completed正文，原始引用仍保留。工具的协议镜像不后移已知调用开始时间。

view-model的mergeEventWindow优先使用同来源sequence；groupTurns只合并相邻的host/session+turn，旧回合再次出现显示续记，不搬回更早位置。traceBlocks只按相邻工具/辅助记录折叠，不生成推测的模型请求或父子关系。trace-view只负责这一阅读投影；viewer维护每聊天的选择/展开/分页状态和按需详情，不再把DOM分组逻辑继续堆进主挂载函数。

概览中的回合完成事件是时间点。event.durationMs在边界记录中表示整回合耗时，不能从完成时间再次向未来画跨度。累计Token/回合统计独立于分组和可见窗口；UI折叠不改变统计。


## 维护入口与文件所有权

Windows setup.ps1负责最新包下载/校验/临时解压，临时目录在finally清理，保存恢复ProgressPreference避免PowerShell进度渲染残片；manage.mjs 竖排菜单负责分发动作：已下载管理包高于当前安装版本时直接安装该包，否则调用查询远端的更新器；均使用已发布产物，不部署用户 checkout。scripts/update.mjs 是在源码目录运行的“发布版更新入口”，按需安装锁定依赖，构建当前 dist/update.mjs 并以 --source 读取安装版本，不再调用旧固定更新器。它不安装当前源码修改；本地开发使用 scripts/install.mjs。更新优先使用验证成功后复制的固定更新器，其内联版本来自已验证安装；没有固定更新器时包内入口按未验证安装处理，不把源码包VERSION当作安装版本。

安装只将白名单文件放入CODEX_HOME/agentus-trace/marketplace，由Codex CLI管理版本缓存。卸载只管理这两处及登记；从不追踪或自动删除任意源码/手动ZIP。npm依赖缓存属于用户环境。目录与用户命令统一见 README；源码开发和发行版更新的不同语义见本页“开发时怎样把修改装进桌面”。

概览默认按已加载事件索引排列；真实时间模式保留停顿。缩放仅改变DOM绘制宽度，选区仍使用同一轨道百分比，位置/倍率按聊天保存，不请求更多历史。Ctrl+滚轮和按钮提供缩放，横向滚动导航，适配重置。

发行列表短暂落后时，setup与新更新器从固定main/package.json读候选版本，再通过公开tag和完整资产复核；404/草稿不视为已发布。新下载管理器若包版本高于安装源版本，直接运行该已校验包的安装器，避免旧更新器再次落回旧发行列表。


## 更新交互与状态恢复

更新界面由TypeScript/DOM实现；TraceClient→MCP维护工具→jobs.ts启动固定Node更新器→install-update.ts下载SHA256验证→安装器/官方Codex CLI→验证→update-status.json。Python不参与产品更新链路。setup.ps1只是Windows下载入口，外层irm被拒时尚未进入脚本。

CLI按顺序保存阶段，完成前等待阶段写入结束，避免终态被旧进度覆盖。启动方不再spawn后写回旧running状态，短进程退出判定前复读终态。UI区分检查失败、状态读取失败与安装失败；成功状态配合安装清单恢复重开提醒，不自动关闭用户任务或宿主。

## 文档修订与插件发布分开

README、使用说明、开发说明的修订可以直接提交到 main，无需修改 package.json、锁文件或插件清单的版本，也不自动产生 Release。软件更新器只识别公开发布且资产完整的更高版本，不能把一次文档提交当成可安装更新。

本次修订仅更新文档；运行时版本维持 0.1.14。详细修订记录放 CHANGELOG，不在 README 累积每版开发过程。在线文档比既有 ZIP 内的说明新是正常现象，查看最新操作以仓库 main 文档为准。
