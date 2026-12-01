# 更新记录 / Changelog

版本以 [package.json](package.json) 与插件清单为准；详细个人开发进度留在本地。

## 未发布 / Unreleased

- 快速入手完整列出源码构建、Release插件包、智能体协助三种路径，附中英文可复制安装指令及统一桌面打开步骤。
- 文档：README集中展示功能、预构建插件安装和日常使用，详细版本变化统一保留在本文件。
- 说明源码下载、npm依赖、构建、插件安装与验证各步骤的职责；区分Release附件与Source code源码包。
- 修正安装后目录保留说明：当前运行缓存可独立启动，但市场仍依赖下载目录，尚不支持安装后删除整个解压/源码目录。

English: streamline onboarding and clarify the source/build/install lifecycle and current local-marketplace dependency. No installer or runtime change.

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
