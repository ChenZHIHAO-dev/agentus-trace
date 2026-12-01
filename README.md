<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [下载插件](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [使用说明](docs/USAGE.md) · [更新记录](CHANGELOG.md)

**在当前 Codex 聊天中，读懂 Agent 做了什么，以及结果有哪些依据。**

Agentus Trace 是桌面聊天内的本地只读插件。安装后在 Codex 右侧打开“执行轨迹”，由桌面启动插件服务；日常无需另开软件、保留终端窗口或运行 npm 命令。无需额外模型 API Key。

![构建检查](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## 功能

| 视图 | 可以看到什么 |
| --- | --- |
| 当前执行 | 未记录返回的调用、最近有效操作与最近输入；点击查看依据 |
| 过程 | Codex 回合内的初始/补充输入、已保存计划、读取/修改/验证等行为阶段 |
| 文件 | 补丁和命令目标路径、相关操作，以及明确路径或同回合后续的验证 |
| 异常 | 失败工具及同参数/同目标的后续操作；候选关系明确标记 |
| 轨迹 | 消息与工具事件、三轨概览与拖动框选、参数/结果/diff、Token 与上下文统计 |

![任务过程与证据详情，人工合成记录](docs/media/demo-process.png)

## 快速入手

### 1. 准备环境

- 支持本地 MCP Apps 会话视图的 ChatGPT/Codex 桌面版本。
- **Node.js 24+**：运行插件服务，安装后仍需保留。
- **Codex CLI**：用于安装、更新和管理插件；在终端运行 `codex --version` 应能看到版本。

### 2. 下载并安装插件

在 [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) 选择发布版本，下载附件 **`agentus-trace-<版本>.zip`**（例如 `agentus-trace-0.1.4.zip`）。这是已构建的插件发行包；GitHub 自动生成的 `Source code (zip/tar.gz)` 是开发源码包。

将插件 ZIP 解压到准备保留的目录，用终端进入解压后含有 `scripts`、`dist` 的那一层，依次运行：

~~~sh
node scripts/install.mjs
node dist/verify-plugin.mjs
~~~

第一条注册并安装插件，第二条检查安装结果。看到“已安装v…：实际配置启动成功”表示独立检查通过。预构建包无需 `npm install`、`npm ci` 或 `npm run build`。

**当前安装后请保留解压目录。** 桌面运行的是独立插件缓存，但本地市场仍注册在解压目录的 `.local/install-marketplace`；删掉整个目录会影响插件列表和后续管理。原 ZIP 压缩文件可删除。目录关系见[安装后哪些文件要保留](docs/USAGE.md#安装后哪些文件要保留)。

### 3. 在当前聊天中打开

待正在运行的任务完成后，完整退出并重新打开桌面；Windows 等主进程退出后再重开。然后进入：

**目标 Codex 聊天 → 右侧新建标签页（＋）→「打开」旁的「⋯」→「执行轨迹」。**

![新建标签页中的执行轨迹入口](docs/media/native-entry-menu.png)

看到“已绑定当前聊天”后即可查看。可将菜单中的入口固定为快捷卡片，以后直接点击；不需要运行 demo 或 preview。[完整操作与排查](docs/USAGE.md)。

## 下载的是源码？

源码供开发、修改或自行构建。需依次完成依赖安装、构建、插件安装和验证；仅运行 `npm ci` 或 `npm run build` 尚未安装插件。具体命令和每步产生的文件见[源码安装与目录关系](docs/DEVELOPMENT.md#源码到插件的安装流程)。

## 数据与兼容范围

- 读取本机 Codex 已保存的消息、公开推理摘要和工具记录；普通云端 ChatGPT 聊天不在范围内。
- 过程/文件/异常视图基于最近最多 3000 条保留事件；累计 Token/回合统计独立于显示分页。缺失数据和候选关系会标明。
- 面板可见且未暂停时约每秒检查；隐藏/暂停停止周期读取，实际时效受日志落盘和读取耗时影响。
- Windows 原生入口和当前聊天真实记录已有使用确认；新版 UI 另有合成浏览器验证。macOS 桌面、多窗口与跨聊天恢复仍需独立实机验收，三平台 CI 验证构建和测试。

原始日志、数据库、模型与认证配置保持只读，真实记录不上传。

## 文档与许可

[使用与排查](docs/USAGE.md) · [开发说明与代码层级](docs/DEVELOPMENT.md) · [参与开发](CONTRIBUTING.md) · [Logo](docs/BRAND.md) · [源码](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

运行时为 TypeScript + Node.js，界面采用原生 DOM/CSS 与 MCP Apps 宿主桥。源码公开，原创材料采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方材料保留各自许可，见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)。
