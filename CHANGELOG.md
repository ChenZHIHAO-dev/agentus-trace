# 更新记录 / Changelog

版本以 [package.json](package.json) 与插件清单为准；详细个人开发进度留在本地。

## 文档修订（未发布插件版本）

- 重写中英文 README：保留一条命令、Git/源码 ZIP、预构建 ZIP 三种安装方式，逐项说明执行目录、下载内容、文件位置、更新与卸载命令。
- 澄清 install.mjs 安装当前源码；update.mjs 和面板按钮只更新公开发行版，git pull / build 不等于安装。
- 同步使用、开发与贡献说明，补充旧版迁移、macOS 路径、卸载保留文件及更新结果判断。
- 本次仅提交文档，运行时仍为 0.1.14；不创建 0.1.15 Release，也不触发软件更新通知。

## 0.1.14

- 新版提示条、蓝色图标、后台阶段、重复启动锁定、失败重试与浏览器备用下载；安装成功持续提示重新载入，并在重开旧面板时恢复。
- 区分普通403、API限流、连接失败、版本复核未完成与状态查询失败，失败不再误报“已是最新”。
- 修复启动方覆盖worker终态和进程退出瞬间误判失败的状态竞争；阶段写入按顺序完成。
- 补齐中英文README、使用与开发说明；产品运行/更新仍为TypeScript与Node，PowerShell仅负责Windows入口。

## 0.1.13

- 源码更新入口始终构建当前更新器，查询已安装版本再更新公开发行版；避免交回旧版固定更新器。首次按需准备依赖，不git pull或改写开发源码。

## 0.1.12

- 修正公开发行列表落后于标签时仍选择旧版的问题：通过固定仓库源码版本找到候选，再复核公开tag；未发布源码不当作发行版。
- 新下载管理器使用已校验的新包升级旧安装，不依赖旧更新器再次选到同一个旧版本；本地旧管理器仍可查询远端。

## 0.1.11

- 统一中英文README、使用/开发说明中的安装、旧版迁移、源码与运行副本更新、卸载和目录保留规则；删除互相冲突的旧流程。
- 管理菜单改竖排[数字]+图标，明确回车输入；打印安装根与输入目录，卸载说明源码保留。PowerShell下载阶段明确进度并抑制原生进度残片。
- 新增源码scripts/update.mjs入口；旧本地管理器更新也查询远端，以验证成功后的固定更新器版本判断，缺少固定入口时迁移安装。
- 概览默认按记录紧凑排列；时间模式保留真实停顿，增加Ctrl+滚轮/按钮缩放、横向滚动和适配窗口，不改变加载/保留上限。

## 0.1.10

- 修正轨迹顺序：同一来源按记录位置合并，迟到旧回合显示“续记”，不同会话的同名回合隔离；回合编号和累计统计不随分组变化。
- 修正显式消息ID的流式更新：开始/完成更新同一事件，迟到的开始镜像不覆盖完整回复；工具镜像保留最早已知调用时间。
- 默认打开轨迹，补充消息、Agent进展/答复和工具步骤可见；连续工具可展开，辅助记录默认折叠，告警、失败和边界保留。
- 工具行展示参数→结果摘要，详情区分调用/返回证据。概览单选/框选切回轨迹并展开目标，刷新保留详情滚动。
- 回合结束耗时不再误画成未来时间区间；低高度窗口收起重复状态文字，保持阅读空间。
- 保留一条命令及双击管理入口；Windows PowerShell 5.1联网校验修正随此源码包交付。macOS原生仍待实机验收。

English: source-ordered trace groups, in-place streaming messages, explicit tool pairing, compact auxiliary records and reliable overview navigation; turn completion is a point, not a future span.

## 0.1.9

- 联网启动脚本修正Windows PowerShell 5.1对二进制校验文件的处理与BOM兼容；补充正常校验、错误拒绝和临时目录清理测试。一条命令读取main上的修正脚本，已发布ZIP不替换。

- 新增Windows一条命令统一管理入口，自动下载、SHA256验证、临时解压、菜单安装/更新/卸载/查看位置并清理。无手动cd，无常驻管理软件，不改变执行策略。
- 卸载只针对明确的Windows文件占用错误等待最多60秒并自动继续，提示用户保持Codex关闭；无需反复运行，其他错误直接报告。
- 分离卸载逻辑与CLI入口，保留已有脚本兼容性；源码、固定安装源、宿主缓存、临时下载的角色分别说明。

## 0.1.8

- 新增独立卸载程序：官方CLI移除插件/缓存与自有市场，验证所有权后清理固定安装目录；明确成功/占用提示，保留聊天和其他插件。支持从发行包运行，用于无插件重开对照。

- 三个统计弹层、来源/更新弹层及当前执行详情支持点击外部、焦点移出、窗口失焦/隐藏和Escape关闭；弹层内部操作保持展开，销毁时移除监听。
- 更新图标改为独立绘制的向下箭头与底框；最新版本显示主题线条，有更新时显示蓝底白图标，保留文字/无障碍状态。
- 新增宿主连接生命周期说明与脱敏反馈草稿（本地），未改宿主客户端、未把退出竞态宣称为已修复。MacBook Pro原生仍待测。

English: dismissible popovers and a conventional install-update icon with blue/white available state. Desktop restart diagnosis remains open.

## 0.1.7

- 入口与标题改为“Agent 执行轨迹”。底部上下文环图按实际比例绘制，缺失时不伪造进度；回合统计使用仪表盘图标，显示模型请求次数与明确标注的回合输出均速。
- 修复统计弹层按整个栏定位导致偏离按钮的问题：按对应按钮锚定，随侧栏宽度变化重新计算，并约束可见边界。
- 移除常驻状态栏中的“每秒检查、固定阅读位置”等实现性说明。
- 新增独立线条更新图标；面板打开时检查一次版本，有新版本时图标呈蓝色。点击查看版本并直接更新，维护写工具仅对已绑定面板开放。
- 更新复用SHA256验证与安装器，短时更新进程不持有MCP父进程的管道；面板显示成功/失败，保留终端更新作为兼容入口，不自动重启桌面。
- MacBook Pro原生使用由用户后续测试，本版仍标待测。退出重开问题等待受控A/B，不宣称已修复。

English: proportional context ring, gauge-style session statistics, Agent trace naming and explicit in-panel self-update with a blue new-version indicator. macOS native validation remains pending.

## 未发布 / Unreleased

- 安装说明统一为git clone → cd仓库根目录 → node scripts/install.mjs；已有源码的更新明确先pull再安装，旧版迁移说明放在固定更新命令之前，补充两类MODULE_NOT_FOUND的处理。
- CI的macOS任务改用官方macos-15-intel镜像，避开macos-latest ARM64运行器容量不足导致未启动即取消；保留相同测试，不将取消视为通过。

English: clearer source/update prerequisites and macOS Intel CI runner selection after ARM64 allocation failures. Runtime remains 0.1.6.

## 0.1.6

- 新增固定更新指令：安装验证后保留CODEX_HOME/agentus-trace/update.mjs，删除源码/下载目录仍能更新。选择最新已发布版本（含预发布），只升级不降级，--check只检查。
- 更新器下载预构建ZIP与SHA256，校验后限定路径解压，再复用安装器；失败明确报告，临时目录自动清理，无常驻服务或版本备份。fflate仅打包进更新器。
- 来源弹层新增面板/服务版本、手动检查更新与复制命令。只在点击后访问GitHub，不发送聊天，不在MCP中安装或自动重启桌面。
- 修复服务退出仍可能继续共享目录索引/首条元数据读取的问题，统一取消共享扫描和正文，增加扫描/明文/压缩中止回归。
- README中英文分开“解压、cd进入实际目录、运行安装、确认成功”，区分旧版首次迁移与以后单命令更新。
- 两台Windows复测支持快速重开与退出时序相关，等待旧实例退出可规避。目标宿主同步createAppHost异常发生在插件页面执行之前；仍无禁用插件A/B，不把资源释放测试当作宿主弹窗已解决。

English: persistent one-command updater, SHA256-verified prebuilt installation, manual in-panel version checks, explicit extraction/cd/install steps, and cancellation of scans/metadata reads during shutdown. The upstream desktop quick-relaunch exception remains unverified as fixed.

## 0.1.5

- 补齐生命周期：面板关闭取消600ms初始等待、阻止迟到握手继续绑定、取消在途读取；宿主teardown确认返回前保留消息桥，pagehide再关闭传输。后端在EOF/关闭/信号时清理读取，响应管道断开EPIPE不再产生未处理异常。
- 生命周期回归包含真实MCP Apps SDK关闭确认与不依赖宿主强杀的进程退出测试。这些修复针对插件自身缺口，不将宿主“Connection for host ID local not found”弹窗宣称为已解决，原生重开对照仍需实机验收。
- 顶部改为紧凑横排：来源与完整ID移入页头展开框，当前状态变为单行执行栏；输入详情按需展开，导航/搜索优先同排，底部统计合并，改善笔记本高度下的阅读空间。来源与状态展开支持键盘和Esc，明暗主题、窄屏与框选保持可用。
- 安装统一为node scripts/install.mjs：源码自动下载锁定依赖并构建，预构建包直接安装；随后自动验证实际MCP副本。
- Windows直接使用Node运行npm入口，避免npm.ps1策略限制和cmd字符串拼接；按脚本位置定位仓库，避免在父目录构建导致缺锁文件。
- Codex检测支持PATH原生exe、npm shim入口、常规Windows用户安装及Store当前用户登记，不要求照抄WindowsApps版本或修改PATH；自定义CLI可用--codex指定。
- 兼容旧CLI同名市场换源：仅迁移本插件的标准单插件市场，通过官方移除/注册命令保留运行缓存；含其他插件的同名市场不自动移除。
- 正式市场源迁到CODEX_HOME/agentus-trace/marketplace，由官方CLI注册并管理运行缓存。成功安装后下载目录可删除；旧0.1.4须重新安装迁移后再清理来源。
- 新增带编号/emoji和文字的阶段提示、实际安装路径；仅验证通过才报告“安装并验证成功”。失败报告当前阶段和原因、返回非零退出码，不再抛出未捕获的缺文件堆栈。
- README聚焦功能与三种快速入手方式，智能体指令同步为单命令；Windows环境问题放到命中时阅读的排查表。
- 新增安装器回归：路径/Store/shim、无CLI/无缓存、仅准备、独立预构建安装及移开下载目录后的市场/真实MCP验证。没有新增运行依赖、常驻安装服务或桌面注入。

English: one-command source/prebuilt installation with automatic verification, Windows CLI discovery, persistent marketplace source and clear success/failure stages. PowerShell policy and system PATH remain unchanged.

## 0.1.4

- 新增当前执行卡片，显示未记录结束的调用、最近输入和有效记录；明确的exec/wait运行句柄用于排除已续读完成的旧调用。
- 新增“过程 / 文件 / 异常”视图，按用户输入分段并保留原Codex回合；有保存计划时直接展示，否则按工具行为分类。
- 文件视图关联读取、补丁/命令目标和验证事件。命令显式路径与同回合后续验证分开，不推定覆盖或当前磁盘状态。
- 用户补充消息独立标记。失败后同参数/同目标操作只给候选关联，并可跳转原始依据。
- 较早证据可直接打开详情，无需先翻到当前百条窗口；摘要按revision缓存，无变化时省去重复传输。
- 原创SVG Logo用于界面、favicon和GitHub；整理双语README、贡献入口和品牌说明。
- 提供白名单预构建ZIP及独立打包验证器，终端安装无需npm依赖或源码构建。Node24与Codex CLI仍为运行依赖。
- 运行版本统一取package.json，构建时校验插件清单版本；不增加模型调用、数据库或C++依赖。

English: execution/process/file/issue views with evidence-based relationships, direct navigation outside the visible page, revision caching, original SVG branding and prebuilt installation.

## 0.1.3

- 修复固定阅读位置时只更新旧行、不接收新尾部的问题；新增记录提示保留阅读位置。详情保留旧内容异步刷新，避免慢响应被持续更新饿死。

- 输入、模型、工具概览支持正反向拖选、多条记录联动高亮、清除和Esc。
- 回合按Codex已记录边界固定编号，分页、筛选和折叠不重新从1编号；概览明确显示当前窗口的回合范围。同一执行回合可接收多条补充提问，不按提问拆轮；缺边界时保持未标识。
- 明确工具调用按同回合编号为工具步骤，调用与返回只计一次。无调用ID的孤立返回保留显示，不计额外调用。
- 底部会话统计、Token用量和上下文占用可分别展开。来源累计统计独立于分页，详情淘汰不重置计数。
- Token展示累计/最近请求、缓存读取/写入、未命中缓存输入、输出、推理子集和上下文比例；累计快照不反复相加。
- 展示已记录的回合/工具累计耗时、首Token平均延迟和加权回合均速。纯生成TPS与上下文分类拆分缺失时保持未记录。
- 统一Agent文案，归并消息互补镜像，保留真实重复提问和来源引用。
- 补充Windows实际入口、源码与安装副本的关系、更新及桌面重开异常说明。

English: stable Codex turn/tool-step numbering, range selection, compact session/Token/context statistics, pagination-independent counters and documented timing semantics.

## 0.1.1

- 修正Windows legacy插件配置相对工作目录，解决未展开占位符导致的os error267；完善原生入口与安装验证。

## 0.1.0

- 首版只读Codex日志解析、会话绑定、MCP Apps轨迹面板和可选本地合成预览。
