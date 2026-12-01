<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [下载 0.1.4](https://github.com/ChenZHIHAO-dev/agentus-trace/releases/tag/v0.1.4) · [使用说明](docs/USAGE.md)

**在当前 Codex 聊天中，读懂 Agent 做了什么，以及结果有哪些依据。**

本地只读的 MCP Apps 插件：查看用户输入、Agent 消息、工具调用、文件与验证记录。日常留在桌面应用里使用，无需额外模型 API Key，也不调用模型生成解释。

![构建检查](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## 0.1.4 更新

新增当前执行卡片、按输入分段的任务过程、文件与验证视图、补充消息标记，以及失败后的候选关联。采用原创 SVG Logo，提供预构建安装包。详细变化见 [CHANGELOG](CHANGELOG.md)。

![任务过程与证据详情，人工合成记录](docs/media/demo-process.png)

## 你可以看到什么

| 视图 | 内容 |
| --- | --- |
| 当前执行 | 未记录返回的调用、最近有效操作与最近输入；点击查看依据 |
| 过程 | Codex回合内的输入/补充分段、已保存计划、读取/修改/验证等行为阶段 |
| 文件 | 补丁和命令目标路径、相关操作、明确指定路径或同回合后续的验证 |
| 异常 | 失败工具及同参数/同目标的后续操作；候选关系明确标记 |
| 轨迹 | 原始事件顺序、三轨概览与框选、参数/结果/diff、Token与上下文统计 |

![文件与验证证据，人工合成记录](docs/media/demo-files.png)

## 安装

需要 **Node.js 24+**、可在终端运行的 **Codex CLI**，以及支持本地 MCP Apps 会话视图的 ChatGPT/Codex 桌面版本。

**直接使用：**从 [0.1.4 Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases/tag/v0.1.4) 下载 `agentus-trace-0.1.4.zip`，解压后在该目录运行：

~~~sh
node scripts/install.mjs
node dist/verify-plugin.mjs
~~~

发行包已经构建，安装时不需要下载源码、运行build或安装npm依赖。Node与Codex CLI仍需保留。安装后由桌面启动独立插件副本；源码目录只供开发和重新构建。

**从源码开发：**

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

## 在桌面里打开

**进入目标 Codex 聊天 → 右侧新建标签页（＋）→「打开」旁的「⋯」→「执行轨迹」。** 首页已有卡片时可直接点击，也可在菜单中固定卡片。

![Windows实际新建标签页菜单，不含聊天内容](docs/media/native-entry-menu.png)

首次安装或更新后，待正在运行的任务完成，再完整退出桌面。Windows需等ChatGPT主进程结束后重开，规避已报告的快速重开异常。日常直接打开插件入口，不需要运行demo、preview或npm start。

## 数据与验证范围

- 普通本机Codex日志提供消息、公开推理摘要、工具参数/返回等；不承诺完整内部推理或完整模型请求。
- 过程/文件/异常视图基于最近保留的最多3000事件，累计Token/回合统计独立于显示分页。范围和省略会标明。
- 补丁记录、命令目标和实际验证覆盖分开；同回合先后关系、疑似重试不当作确定因果。
- 可见且未暂停时约每秒检查。隐藏/暂停停止周期读取；时效仍受日志落盘和读取耗时影响。
- Windows原生入口与当前聊天真实记录已有使用确认；新版界面另做合成浏览器验证。macOS桌面、多窗口与跨聊天恢复仍需独立实机验收。三平台CI验证Node构建和测试。

普通云端ChatGPT聊天不在读取范围内。原始日志、数据库、模型和认证配置保持只读，真实记录不上传。

## 文档与源码

[使用与排查](docs/USAGE.md) · [开发说明与代码层级](docs/DEVELOPMENT.md) · [参与开发](CONTRIBUTING.md) · [Logo](docs/BRAND.md) · [源码](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src)

运行时为TypeScript + Node.js，界面采用原生DOM/CSS与MCP Apps宿主桥；Python仅用于开发期边界测试和生成ZIP，无C++运行依赖。

源码公开，原创材料采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方材料保留各自许可。参考项目及实际复用说明见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)。
