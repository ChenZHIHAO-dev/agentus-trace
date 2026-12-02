<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [下载插件](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [使用说明](docs/USAGE.md) · [更新记录](CHANGELOG.md)

**在当前 Codex 聊天中，读懂 Agent 做了什么，以及结果有哪些依据。**

Agentus Trace 是桌面聊天内的本地只读插件。安装后在 Codex 右侧打开“Agent 执行轨迹”，由桌面启动插件服务；日常无需另开软件、保留终端窗口或运行 npm 命令。无需额外模型 API Key。

![构建检查](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## 功能

| 视图 | 可以看到什么 |
| --- | --- |
| 当前执行 | 未记录返回的调用、最近有效操作与最近输入；点击查看依据 |
| 过程 | Codex 回合内的初始/补充输入、已保存计划、读取/修改/验证等行为阶段 |
| 文件 | 补丁和命令目标路径、相关操作，以及明确路径或同回合后续的验证 |
| 异常 | 失败工具及同参数/同目标的后续操作；候选关系明确标记 |
| 轨迹 | 默认按来源顺序展示；补充消息、连续工具、辅助记录、三轨定位与框选、参数/返回/diff及Token统计 |

![轨迹分组、补充消息与工具返回，人工合成记录](docs/media/demo-timeline.png)

## 一条命令管理（Windows，0.1.9+）

在PowerShell运行下面一条命令，按菜单选择“安装、更新、卸载、查看位置”。不用手动下载、解压或cd：

~~~powershell
irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex
~~~

也可以下载预构建ZIP后双击 `Agentus Trace.cmd` 打开同一管理菜单。操作完成后关闭管理窗口，再删除下载目录。

该命令执行本仓库的[启动脚本](scripts/setup.ps1)，可先查看源码。脚本检查Node.js 24+，自动选择最新发行版（含预发布），下载并核对SHA256，在临时目录解压运行管理器，结束后清理临时文件；不修改系统执行策略。卸载遇到文件占用会提示保持Codex关闭，并等待最多60秒自动继续，其他错误立即报告。日常仍在Codex内使用插件，管理器不常驻。macOS原生操作待实机测试。

## 快速入手

以下简化安装适用于 **0.1.5+**。需要 **Node.js 24+**，以及支持本地 MCP Apps 会话视图的 ChatGPT/Codex 桌面版本。安装器会检查 Codex CLI；Windows 自动检查 PATH、常规桌面安装位置和当前用户的 Store 登记，macOS 需有 PATH 中的 Codex CLI。

**三种方式任选一种。** 默认安装不需要手动执行 npm，也不需要修改 PowerShell 执行策略。

| 方式 | 适合谁 | 操作 |
| --- | --- | --- |
| [方法一：源码编译](#方法一从源码编译安装) | 想阅读、修改或自己构建源码 | 克隆后运行一条安装命令，自动下载依赖、构建、安装并验证 |
| [方法二：Release 插件包](#方法二下载-release-插件包安装) | 想直接使用，推荐 | 解压后运行一条安装命令，无需源码构建 |
| [方法三：智能体协助](#方法三让智能体协助安装) | 想让 AI 执行安装 | 复制指令，由有本机终端权限的智能体代为安装 |

### 方法一：从源码编译安装

在准备存放源码的父目录运行：

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
node scripts/install.mjs
~~~

依次执行：克隆 → 进入仓库根目录 → 安装。某一步报错时先处理该步骤，再继续。安装器自动下载锁定依赖、构建、注册、安装并验证；首次构建需要网络和随Node提供的npm。

**如果已经在仓库根目录**（终端路径末尾就是 `agentus-trace`，当前目录直接有 `package.json`、`src`、`scripts`），只运行下一条。脚本路径无需再加一层 `agentus-trace/`：

~~~sh
node scripts/install.mjs
~~~

GitHub 的 Code → Download ZIP，以及 Release 自动生成的 `Source code (zip/tar.gz)` 都按源码方式安装。[手动构建命令和代码层级](docs/DEVELOPMENT.md#源码到插件的安装流程)供开发时使用。

### 方法二：下载 Release 插件包安装

1. 在 [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) 选择版本，注意是否为预发布。
2. 下载附件 **`agentus-trace-<版本>.zip`**，例如 `agentus-trace-0.1.7.zip`。它是已构建的插件包；`Source code` 附件按方法一使用。
3. 解压 ZIP。解压后应得到一个文件夹，例如 `agentus-trace-0.1.7`；不要在压缩包预览窗口中运行命令。
4. 打开 PowerShell（macOS 打开终端），先进入这个**解压后的文件夹**。把下面路径改成你电脑上的实际路径：

~~~powershell
cd "D:\Downloads\agentus-trace-0.1.7"
~~~

macOS 示例：`cd "$HOME/Downloads/agentus-trace-0.1.7"`。进入后应能直接看到 `scripts` 和 `dist`；若外面还套了一层同名目录，再进入内层。

5. **然后单独运行安装命令：**

~~~sh
node scripts/install.mjs
~~~

6. 等待出现 **✅ [安装并验证成功]**。安装器自动注册、安装并验证；此方式不需要 npm 构建或 Python。

### 方法三：让智能体协助安装

把下面整段复制给有本机终端、文件和下载权限的 Codex 或其他编程智能体：

~~~text
请在这台电脑安装 Agentus Trace：
https://github.com/ChenZHIHAO-dev/agentus-trace

读取当前README，检查Node.js 24+，优先下载Releases的预构建agentus-trace-<版本>.zip，说明版本及是否为预发布；有SHA256文件时核对下载内容，不把Source code误作预构建包。
0.1.5+先解压，再cd进入解压后的内层目录（直接含scripts、dist），然后运行node scripts/install.mjs，安装器会检测Codex CLI并自动安装、验证。没有可用预构建包时克隆源码，cd进入仓库根目录，然后运行node scripts/install.mjs，由安装器完成依赖和构建；已在仓库根目录时不要再加一层agentus-trace/。
使用安装器默认的固定用户安装目录，不需要手工修改系统PATH或PowerShell执行策略。缺少依赖或安装报错时说明具体失败阶段和原因，不把“仅准备”或“注册完成”当作完整成功。
看到“[安装并验证成功]”后，报告版本、固定安装源、运行缓存和验证结果。0.1.5+安装源已与下载目录分离；Node和固定安装目录需保留，开发源码是否保留由我决定。
不要自动退出桌面或停止现有Agent任务。告诉我在Codex中打开“Agent 执行轨迹”的入口，并区分独立协议验证与实际桌面入口确认。
~~~

### 确认安装成功并在 Codex 中打开

终端依次显示 **🔎 环境检查 → 📦 构建/读取预构建文件 → 📁 准备固定安装源 → 🔌 注册安装 → 🧪 验证**，最后出现：

~~~text
✅ [安装并验证成功] Agentus Trace v…
📍 固定安装源：…
📍 插件运行副本：…
~~~

看到 **❌ [安装未完成]** 时，按提示处理对应阶段后重试；无需继续单独验证。`--prepare-only` 的“仅准备”提示表示尚未安装。详情见[安装排查](docs/USAGE.md#找不到入口或打开失败)。

首次安装后，待正在运行的任务完成，再完整退出并重新打开桌面；Windows 等主进程退出后再重开：

**目标 Codex 聊天 → 右侧新建标签页（＋）→「打开」旁的「⋯」→「Agent 执行轨迹」。**

![新建标签页中的执行轨迹入口](docs/media/native-entry-menu.png)

看到“已绑定当前聊天”后即可查看。日常直接打开插件，不需要安装终端、npm、demo 或 preview。

**0.1.5+ 安装成功后，下载/解压目录可删除。** 安装源固定在 `CODEX_HOME/agentus-trace/marketplace`（默认 `~/.codex/agentus-trace/marketplace`），运行缓存由 Codex 管理；这些固定目录和 Node 需保留。旧版 0.1.4 仍依赖原下载目录，须用新版安装器重新安装成功后再清理。[文件保留说明](docs/USAGE.md#安装后哪些文件要保留)。

## 更新插件

先按当前状态选择：

| 当前状态 | 如何更新 |
| --- | --- |
| 已克隆源码，想更新安装 | 在仓库根目录先 `git pull --ff-only`，成功后运行 `node scripts/install.mjs` |
| 已成功安装0.1.6+，固定更新脚本存在 | 使用下方的一条命令，可在任意目录执行 |
| 只有旧版安装，没有源码或固定更新脚本 | 下载新版Release插件包，按上方方法二安装一次 |

### 已有源码：拉取后还要安装

先进入原仓库目录（替换为你的实际路径），再依次执行：

~~~powershell
cd "D:\Projects\agentus-trace"
git pull --ff-only
node scripts/install.mjs
~~~

`git pull`只更新下载的源码；`node scripts/install.mjs`才会构建、更新已安装副本并生成固定更新脚本。**不能只执行git pull后就认为安装已更新。**

### 已安装0.1.6+：以后使用固定更新命令

必须先看到一次 **✅ [安装并验证成功] Agentus Trace v0.1.6（或更高）**，以及安装器打印的 **🔄 以后更新**。旧版没有这个脚本，直接运行会出现 `MODULE_NOT_FOUND`。这时按上面的源码更新步骤或Release安装步骤完成一次安装。

**0.1.6+ 安装成功后，在任意目录运行一条命令即可更新**，不需要重新下载源码。

Windows PowerShell：

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\update.mjs"
~~~

macOS 终端：

~~~sh
node "$HOME/.codex/agentus-trace/update.mjs"
~~~

它查询本仓库最新已发布版本（包含预发布），下载插件ZIP、验证SHA256，再安装并验证。没有新版本时直接结束。只检查不安装，在命令末尾加 `--check`。自定义 `CODEX_HOME` 请使用安装器打印的实际命令。

0.1.7+面板右上角有线条更新图标，打开时检查一次版本；有新版本时变蓝。点击图标查看当前版本，再点“更新到v…”直接安装并查看结果。需要时宿主可能请求维护操作许可。更新不重启桌面；原终端命令仍可使用。0.1.6须先通过终端升级一次，之后即可使用按钮。

出现 `Cannot find module ...update.mjs` 时，先确认已完成新版安装；自定义CODEX_HOME时使用安装器打印的实际命令。PowerShell路径使用单个反斜杠 `\`，不必写成 `\\`。

已打开的服务可能仍是旧代码。待任务结束后退出桌面，**等旧主进程退出后再打开**，在面板确认版本。快速重开可能触发宿主[已知异常](docs/USAGE.md#windows重开时提示connection-for-host-id-local-not-found)；插件资源释放改动不代表该宿主异常已修复。

## 数据与兼容范围

- 读取本机 Codex 已保存的消息、公开推理摘要和工具记录；普通云端 ChatGPT 聊天不在范围内。
- 过程/文件/异常视图基于最近最多 3000 条保留事件；累计 Token/回合统计独立于显示分页。缺失数据和候选关系会标明。
- 面板可见且未暂停时约每秒检查；隐藏/暂停停止周期读取，实际时效受日志落盘和读取耗时影响。
- Windows 原生入口和当前聊天真实记录已有使用确认；新版 UI 另有合成浏览器验证。macOS 桌面、多窗口与跨聊天恢复仍需独立实机验收，三平台 CI 验证构建和测试。

原始日志、数据库、模型与认证配置保持只读，真实记录不上传。

## 文档与许可

[使用与排查](docs/USAGE.md) · [开发说明与代码层级](docs/DEVELOPMENT.md) · [参与开发](CONTRIBUTING.md) · [Logo](docs/BRAND.md) · [源码](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

运行时为 TypeScript + Node.js，界面采用原生 DOM/CSS 与 MCP Apps 宿主桥。源码公开，原创材料采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方材料保留各自许可，见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)。


## 卸载与无插件对照

0.1.8+安装后，Windows PowerShell可在任意目录运行：

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\uninstall.mjs"
~~~

macOS：`node "$HOME/.codex/agentus-trace/uninstall.mjs"`。自定义CODEX_HOME使用固定安装目录中的卸载程序。

**旧版没有uninstall.mjs，不用先升级再卸载：** 下载并解压0.1.8+的预构建ZIP，先 `cd "实际解压目录"`，然后 `node dist/uninstall.mjs`。源码根目录也可运行 `node scripts/uninstall.mjs`。

程序通过官方CLI删除本插件/缓存与自有市场，检查所有权和路径边界后删除CODEX_HOME/agentus-trace固定目录，最后验证并打印“卸载并验证成功”。聊天、账号、模型配置和其他插件保留；Codex可能保留自己的禁用状态记录。不会删除下载源码或整个.codex目录，不强杀进程；若占用则待其他任务结束、完整退出桌面后重试。

做无插件对照时：关闭轨迹标签→卸载成功→完整退出桌面并等旧主进程结束→重新启动一次让卸载生效→再测试退出后立即重开。卸载磁盘文件不等于当前已加载进程立即消失。若此时仍出现同栈异常，说明宿主在未加载本插件时也能触发；单次结果不证明插件此前对时序毫无影响。测试结束可按原安装步骤重新安装。
