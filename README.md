<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [下载插件](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [详细使用说明](docs/USAGE.md) · [更新记录](CHANGELOG.md)

**在当前 Codex 聊天中，读懂 Agent 做了什么，以及结果有哪些依据。**

Agentus Trace 是 Codex 桌面聊天内的本地只读插件。安装后打开右侧“Agent 执行轨迹”，由桌面启动服务。日常无需另开软件、保留终端窗口或运行 npm 命令，也无需额外模型 API Key。

![构建检查](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## 功能

| 视图 | 可以看到什么 |
| --- | --- |
| 当前执行 | 未记录返回的调用、最近有效操作与最近输入；点击查看依据 |
| 过程 | Codex 回合内的初始/补充输入、已保存计划、读取/修改/验证等行为阶段 |
| 文件 | 补丁、命令目标路径、相关操作及后续验证 |
| 异常 | 失败工具及同参数/同目标的后续操作；候选关系明确标记 |
| 轨迹 | 按来源顺序查看消息、工具参数/返回/diff、公开推理摘要；支持框选和 Token 统计 |

![轨迹分组、补充消息与工具返回，人工合成记录](docs/media/demo-timeline.png)

## 快速入手

三种方式选择一种即可，**最终都安装为 Codex 内的同一个插件**。

需要 **Node.js 24+**、支持本地 MCP Apps 会话视图的 **Codex 桌面端**。源码构建还需要 npm，Git 克隆需要 Git；安装器自动执行依赖安装与构建。Windows 会自动查找桌面 CLI；macOS 需 `codex` CLI 在 PATH 中，原生桌面效果仍待 Mac 实机验收。

| 你希望怎样使用 | 选择 |
| --- | --- |
| Windows，只想安装使用，不管理源码 | [一条命令](#方式一windows一条命令安装) |
| 想阅读、修改源码，或安装 Git 最新代码 | [源码安装](#方式二源码安装windowsmacos) |
| 自己下载文件，或一条命令遇到网络问题 | [预构建 ZIP](#方式三下载预构建-zipwindowsmacos) |

### 方式一：Windows一条命令安装

在 **PowerShell 的任意目录**运行，不需要先下载源码或 `cd`：

~~~powershell
irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex
~~~

下载并校验预构建包后显示菜单。**输入一个数字，再按回车**：

| 选项 | 用途 |
| --- | --- |
| **[1] 📦 安装 / 重新安装** | 首次安装、已卸载后重装 |
| **[2] 🔄 更新** | 更新到 GitHub 发布版，旧版没有按钮/更新脚本也可使用 |
| **[3] 🗑️ 卸载** | 删除本插件安装数据，保留你的源码与手动下载文件 |
| **[4] 📍 查看位置** | 查看固定安装源版本和实际目录 |
| **[0] 退出** | 退出管理器 |

选 **[1]**，等待 **✅ [安装并验证成功]**，然后按[打开插件](#在codex中打开)操作。

**它下载了什么？** 下载的是 Release 中已构建的插件 ZIP 和 SHA256 校验文件，临时放在系统临时目录的 `agentus-setup-*` 中；不是 Git 源码仓库。菜单退出时清理本次临时目录，安装后保留的目录见[文件位置](#安装到了哪里卸载删除什么)。不在 Downloads 留一份源码，不创建常驻管理软件。[可先审阅启动脚本](scripts/setup.ps1)。

若 `irm` 本身报 403，启动脚本还没运行。可尝试方式三从浏览器下载；若网络也拦截 Release 下载，仍需先解决访问问题。macOS 使用下面的源码或 ZIP 方式。

### 方式二：源码安装（Windows/macOS）

**第一次安装：** 在你希望保存源码的父目录打开终端，依次执行：

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
node scripts/install.mjs
~~~

例如在 `D:\Projects` 中克隆，源码就在 `D:\Projects\agentus-trace`；在 Mac 的 `~/Projects` 中克隆，则位于 `~/Projects/agentus-trace`。这里的 `cd agentus-trace` 是进入刚克隆的目录，只进入一次。

安装器自动准备锁定依赖、构建 `dist`、复制运行文件、调用 Codex CLI 安装并验证。源码保留在你选择的位置，**不会整个搬进 `.codex`**。

**以后拉取最新源码并安装：** 先进入同一个 Git 仓库根目录，再执行：

~~~sh
git pull --ff-only
node scripts/install.mjs
~~~

例如 Windows 先运行 `cd "D:\Projects\agentus-trace"`，macOS 先运行 `cd "$HOME/Projects/agentus-trace"`；路径换成你真实的仓库位置。第一条成功后再执行第二条。有本地改动或冲突时先处理 Git 提示，安装器不会替你覆盖修改。

**安装自己刚改的代码：** 在源码根目录直接运行 `node scripts/install.mjs`，无需先拉取或发布版本。`git pull` 只更新源码，单独构建只更新本地 `dist`，两者都不等于已安装。

**源码中的 `scripts/update.mjs` 是什么？** 它构建更新器并更新到 **GitHub 已发布版本**，不会安装当前 checkout 的修改。要用当前源码，执行上面的 `install.mjs`。完整区别见[更新说明](#如何更新先区分插件与源码)。

GitHub 的 **Code → Download ZIP** 或 Release 自动生成的 **Source code** 也属于源码。解压后进入直接含 `package.json`、`src`、`scripts` 的目录，运行 `node scripts/install.mjs`。这种目录没有 Git 历史，不能 `git pull`；以后下载新源码、解压并重新安装。

### 方式三：下载预构建 ZIP（Windows/macOS）

1. 从 [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) 下载资产 **`agentus-trace-<版本>.zip`**，不是 `Source code`。
2. 解压到你选择的位置。Windows 可直接双击 **Agentus Trace.cmd**，在菜单输入 **1** 并回车。
3. 或打开终端，先进入解压目录，再运行安装器。下面以 `0.1.14` 为例，**路径和版本换成实际下载的内容**。

Windows PowerShell：

~~~powershell
cd "D:\Downloads\agentus-trace-0.1.14"
node scripts/install.mjs
~~~

macOS 终端：

~~~sh
cd "$HOME/Downloads/agentus-trace-0.1.14"
node scripts/install.mjs
~~~

`cd` 后应直接看到 `scripts`、`dist`。不要在 ZIP 预览窗口中运行。预构建包跳过依赖下载与构建；等待 **✅ [安装并验证成功]**。关闭安装窗口后，ZIP 和解压目录可自行删除。

## 安装到了哪里？卸载删除什么？

**终端当前目录只决定你在哪里执行脚本，不决定插件安装位置。** 三种方式最终都使用 Codex 数据根：默认 Windows 为 `$env:USERPROFILE\.codex`，macOS 为 `$HOME/.codex`。设置过 `CODEX_HOME` 时，以安装器打印的实际路径为准，后续操作使用同一数据根。

~~~text
.codex/
├── agentus-trace/                       插件固定安装根
│   ├── marketplace/                    固定安装源：运行产物、公开文档和清单
│   ├── update.mjs                      更新到发布版的固定入口
│   ├── uninstall.mjs                   卸载的固定入口
│   └── update-status.json              面板更新任务状态（执行更新后可能出现）
└── plugins/cache/agentus-local/agentus-trace/<版本>/
                                        Codex 加载的运行副本
~~~

固定安装源和运行副本各有用途，日常请保留；运行副本包含打包文件，不依赖源码的 `node_modules`。

| 文件归谁管理 | 安装/更新后 | 卸载后 |
| --- | --- | --- |
| 上图中的本插件固定安装根、插件登记及缓存 | 保留，用于运行和维护 | 由卸载器移除并验证 |
| 自动下载的 `agentus-setup-*` / `agentus-update-*` | 正常结束或报错返回时清理本次临时目录 | 不扫描删除其他临时目录 |
| 你手动克隆的源码、下载的 ZIP、解压目录及其中 `node_modules/dist` | 留在你选择的位置；只为安装而下载的可自行删除 | **保留，由你决定是否删除** |
| Node、npm 缓存、聊天、账号、其他插件 | 保留 | 保留 |

强行结束安装进程或断电可能来不及清理临时目录。旧版 **0.1.4** 还依赖原下载目录的 `.local/install-marketplace`，先成功迁移到固定安装源，再删除原目录。详见[文件保留说明](docs/USAGE.md#安装后哪些文件要保留)。

## 如何更新？先区分插件与源码

| 目标 | 应该执行什么 | 执行位置 |
| --- | --- | --- |
| 安装自己刚修改的代码 | `node scripts/install.mjs` | 当前源码根目录 |
| 拉取 Git 最新源码并安装 | `git pull --ff-only` 成功后，再 `node scripts/install.mjs` | 原 Git 仓库根目录 |
| 源码目录中更新到 GitHub 发布版 | `node scripts/update.mjs`；只检查加 `--check` | 含该脚本的源码根目录 |
| 普通用户更新到 GitHub 发布版 | 面板“更新到 v…”；或 Windows 管理命令选 **[2]** | 面板内；或任意 PowerShell 目录 |
| 下载新预构建包更新 | 解压新包，双击管理器选 **[1]**，或 `node scripts/install.mjs` | 新包的解压根目录 |

**旧版本没有更新按钮、找不到 `update.mjs`？** Windows 直接重跑方式一的命令，选 **[2]**；macOS 下载最新预构建 ZIP 并安装，或更新源码后运行安装器。不需要先成功执行旧脚本。

固定更新器存在时，可以从**任意终端目录**更新发布版：

Windows PowerShell：

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\update.mjs"
~~~

macOS：

~~~sh
node "$HOME/.codex/agentus-trace/update.mjs"
~~~

自定义 `CODEX_HOME` 请复制安装器打印的真实命令。**这就是面板的备用更新命令：用于发布版更新，不会拉取/安装开发源码。**

右上角点击图标只展开信息，点击“检查更新”只检查；出现新版后，需再点 **“更新到 v…”** 才开始下载、校验和安装。`无需更新` 表示没有更高发布版，不表示你的本地修改已部署。主分支更新说明或代码也不等于已经发布新插件。

安装后，磁盘文件可能已更新，但当前桌面仍运行旧服务。**等任务结束 → 完整退出 Codex → 等旧主进程结束 → 再打开轨迹，核对面板/服务版本。** 同版本开发修改需核对改动效果，不能只看版本号。若文件被占用，保持桌面关闭后重跑安装。检查失败、安装失败、安装成功待载入的区别见[更新按钮排查](docs/USAGE.md#更新按钮和备用命令怎样使用)。

## 在Codex中打开

**目标聊天 → 右侧新建标签页（＋）→「打开」旁的「⋯」→「Agent 执行轨迹」。**

![原生入口](docs/media/native-entry-menu.png)

首次安装/更新后按上面的步骤重开桌面。确认“已绑定当前聊天”，即可查看真实记录；日常不用运行安装器、demo 或 preview。安装器不会替你重启桌面或停止 Agent 任务。

## 卸载

等任务结束，完整退出 Codex 并**保持关闭**，再任选一种方式：

- **Windows 一条命令：** 重跑方式一的管理命令，输入 **[3]**。
- **有源码目录：** 进入源码根目录，运行 `node scripts/uninstall.mjs`。
- **有预构建 ZIP 解压目录：** 双击 `Agentus Trace.cmd` 选 **[3]**；或进入该目录运行 `node dist/uninstall.mjs`。
- **不想再下载：** 固定卸载器存在时，从任意目录运行下面的命令。

Windows PowerShell：

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\uninstall.mjs"
~~~

macOS：

~~~sh
node "$HOME/.codex/agentus-trace/uninstall.mjs"
~~~

等待 **✅ [卸载并验证成功]**。遇到文件占用时会等待最多 60 秒，不强杀进程；未成功则保持桌面关闭后再试。完成后固定卸载器也被删除，重复运行原路径会找不到文件。你的源码和手动下载文件仍保留，可按上表自行清理。

## 让智能体帮忙

~~~text
请帮我安装/更新/卸载 Agentus Trace：https://github.com/ChenZHIHAO-dev/agentus-trace
先读取当前 README，确认我的目标是使用发布版，还是构建我本地的源码修改。检查 Node.js 24+，说明命令在哪个目录运行、下载哪些文件、固定安装源和运行缓存放在哪里。使用发布版可走 Windows 统一管理命令或预构建 ZIP；使用当前源码则运行 node scripts/install.mjs，不用 update.mjs 代替。保留我的开发改动、源码和手动下载文件，不退出 Codex 或停止任务。最终报告验证结果、安装版本和实际目录，并说明何时需要重开桌面。
~~~

## 数据与兼容范围

- 读取本机 Codex 已保存的消息、公开推理摘要和工具记录；普通云端 ChatGPT 聊天不在范围内。
- 过程/文件/异常视图基于最近最多 3000 条保留事件；累计 Token/回合统计独立于显示分页。缺失数据和候选关系会标明。
- 可见且未暂停时约每秒检查本地日志，实际显示取决于落盘与读取耗时。
- Windows 当前聊天入口与真实记录已有使用确认；macOS 原生桌面、多窗口与跨聊天恢复仍需独立实机验收。三平台 CI 覆盖构建和测试。

原始日志、数据库、模型与认证配置保持只读，真实记录不上传。

## 文档与许可

[使用与排查](docs/USAGE.md) · [开发说明与代码层级](docs/DEVELOPMENT.md) · [参与开发](CONTRIBUTING.md) · [Logo](docs/BRAND.md) · [CHANGELOG](CHANGELOG.md)

运行时为 TypeScript + Node.js，界面采用原生 DOM/CSS 与 MCP Apps 宿主桥。源码公开，原创材料采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方材料保留各自许可，见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)。
