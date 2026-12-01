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

先准备支持本地 MCP Apps 会话视图的 ChatGPT/Codex 桌面版本、**Node.js 24+** 和 **Codex CLI**。在终端检查：

~~~sh
node --version
codex --version
~~~

Node 需为 v24 或更高版本，并在安装后保留；Codex CLI 用于注册和管理插件。从源码编译还需要 npm；下面的克隆命令需要 Git，也可下载源码 ZIP 后解压。

**下面三种方式任选一种，无需重复安装。**

| 方式 | 适合谁 | 需要做什么 |
| --- | --- | --- |
| [方法一：源码编译](#方法一从源码编译安装) | 想阅读、修改或自己构建源码 | 下载源码 → 安装依赖 → 构建 → 安装插件 → 验证 |
| [方法二：Release 插件包](#方法二下载-release-插件包安装) | 想直接使用，推荐 | 下载预构建 ZIP → 解压 → 安装 → 验证，无需 npm 构建 |
| [方法三：智能体协助](#方法三让智能体协助安装) | 想让 AI 帮忙执行安装 | 复制安装指令，让有本机终端权限的智能体代为完成前两种方式之一 |

### 方法一：从源码编译安装

在准备长期保留源码的父目录打开终端，依次运行：

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

`npm ci` 下载开发依赖，`build` 生成 `dist`，**`plugin:install` 才注册并安装插件**，`plugin:verify` 检查安装结果。逐条执行，确认每条命令成功后再继续。

如果已经下载或克隆源码，直接在含 `package.json`、`src`、`scripts` 的目录中从 `npm ci --ignore-scripts` 开始，无需再克隆。GitHub 的 Code → Download ZIP，以及 Release 自动生成的 `Source code (zip/tar.gz)` 都按此方式构建。

### 方法二：下载 Release 插件包安装

1. 打开 [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases)，选择要安装的版本，注意是否标为预发布。
2. 下载附件 **`agentus-trace-<版本>.zip`**，例如 `agentus-trace-0.1.4.zip`；这是已经构建的插件包。`Source code` 附件请按方法一使用。
3. 解压到准备长期保留的目录，在含 `scripts`、`dist` 的那一层打开终端，依次运行：

~~~sh
node scripts/install.mjs
node dist/verify-plugin.mjs
~~~

第一条注册并安装插件，第二条检查安装结果。此方式不需要 `npm install`、`npm ci`、`npm run build` 或 Python。

### 方法三：让智能体协助安装

把下面整段复制给具有本机终端、文件和下载权限的 Codex 或其他编程智能体；只有文字问答能力的聊天窗口无法代替你执行本机安装。

~~~text
请帮我在这台电脑安装 Agentus Trace，仓库：
https://github.com/ChenZHIHAO-dev/agentus-trace

先读取仓库当前 README 的快速入手说明，检查操作系统、Node.js 24+ 和 Codex CLI；缺少依赖时指出具体缺项和处理办法。
选择当前用户可写、能够长期保留的目录，并告诉我实际路径。优先使用 Releases 中的预构建 agentus-trace-<版本>.zip，说明选中版本及是否为预发布；不要把 Source code 当成预构建插件包。有 SHA256 文件时校验下载内容。
预构建包解压后，在含 scripts 和 dist 的目录依次运行 node scripts/install.mjs 和 node dist/verify-plugin.mjs。
若没有可用的预构建包，改为克隆源码，在仓库根目录依次运行 npm ci --ignore-scripts、npm run build、npm run plugin:install、npm run plugin:verify。每步成功后再继续；出错时给出失败步骤和原因。
当前安装器仍依赖下载目录中的 .local/install-marketplace，请保留安装所用的解压或源码目录，以及 Node 运行环境。
不要自动退出桌面应用或停止正在运行的 Agent。安装后告诉我版本、保留目录、插件缓存路径、验证结果，以及在 Codex 中打开“执行轨迹”的入口；区分独立验证通过和实际桌面入口已验证。
~~~

### 安装完成后，在 Codex 中打开

两种手动方式及智能体协助安装，最终都是同一个聊天内插件。看到“已安装v…：实际配置启动成功”表示独立检查通过。

首次安装后，待正在运行的任务完成，再完整退出并重新打开桌面；Windows 等主进程退出后再重开。然后进入：

**目标 Codex 聊天 → 右侧新建标签页（＋）→「打开」旁的「⋯」→「执行轨迹」。**

![新建标签页中的执行轨迹入口](docs/media/native-entry-menu.png)

看到“已绑定当前聊天”后即可查看。可将入口固定为快捷卡片，以后直接点击；日常不需要保留安装终端或运行 npm、demo、preview。

**当前安装后请保留源码／解压目录，尤其是其中的 `.local/install-marketplace`。** 桌面运行的是独立缓存，但插件市场仍注册在下载目录；原 ZIP 文件可删除。详见[文件保留与排查](docs/USAGE.md#安装后哪些文件要保留)，开发者可阅读[源码到插件的目录关系](docs/DEVELOPMENT.md#源码到插件的安装流程)。

## 数据与兼容范围

- 读取本机 Codex 已保存的消息、公开推理摘要和工具记录；普通云端 ChatGPT 聊天不在范围内。
- 过程/文件/异常视图基于最近最多 3000 条保留事件；累计 Token/回合统计独立于显示分页。缺失数据和候选关系会标明。
- 面板可见且未暂停时约每秒检查；隐藏/暂停停止周期读取，实际时效受日志落盘和读取耗时影响。
- Windows 原生入口和当前聊天真实记录已有使用确认；新版 UI 另有合成浏览器验证。macOS 桌面、多窗口与跨聊天恢复仍需独立实机验收，三平台 CI 验证构建和测试。

原始日志、数据库、模型与认证配置保持只读，真实记录不上传。

## 文档与许可

[使用与排查](docs/USAGE.md) · [开发说明与代码层级](docs/DEVELOPMENT.md) · [参与开发](CONTRIBUTING.md) · [Logo](docs/BRAND.md) · [源码](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

运行时为 TypeScript + Node.js，界面采用原生 DOM/CSS 与 MCP Apps 宿主桥。源码公开，原创材料采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方材料保留各自许可，见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)。
