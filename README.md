<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [下载插件](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [使用说明](docs/USAGE.md) · [更新记录](CHANGELOG.md)

**在当前 Codex 聊天中，读懂 Agent 做了什么，以及结果有哪些依据。**

Agentus Trace 是桌面聊天内的本地只读插件。安装后在 Codex 右侧打开“Agent 执行轨迹”，由桌面启动插件服务；日常无需另开软件、保留终端窗口或运行 npm 命令。无需额外模型 API Key。

![构建检查](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

<p align="center">本地只读 · 当前聊天绑定 · 无额外模型调用</p>

## 功能

| 视图 | 可以看到什么 |
| --- | --- |
| 当前执行 | 未记录返回的调用、最近有效操作与最近输入；点击查看依据 |
| 过程 | Codex 回合内的初始/补充输入、已保存计划、读取/修改/验证等行为阶段 |
| 文件 | 补丁和命令目标路径、相关操作，以及明确路径或同回合后续的验证 |
| 异常 | 失败工具及同参数/同目标的后续操作；候选关系明确标记 |
| 轨迹 | 默认按来源顺序展示；补充消息、连续工具、辅助记录、三轨定位与框选、参数/返回/diff及Token统计 |

![轨迹分组、补充消息与工具返回，人工合成记录](docs/media/demo-timeline.png)

## 快速入手

需要 **Node.js 24+** 和支持本地MCP Apps会话视图的Codex桌面端。日常插件不需要另开软件。macOS原生仍待实机验收。

### Windows：同一条命令管理所有版本（推荐）

在PowerShell粘贴运行，**无需cd、下载ZIP或保留源码**：

~~~powershell
irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex
~~~

| 输入数字并回车 | 做什么 |
| --- | --- |
| **[1] 安装 / 重新安装** | 首次使用、已卸载后重新安装，安装最新发布版 |
| **[2] 更新** | 旧版没有按钮、没有update.mjs也可用；查询远端并更新运行副本 |
| **[3] 卸载** | 删除本插件登记、运行缓存和固定安装目录，保留开发源码 |
| **[4] 查看位置** | 打印安装版本、固定安装目录和缓存路径 |
| **[0] 退出** | 不更改安装 |

同一入口适用于源码装过、ZIP装过、旧版及未安装的电脑。它读取最新发布（含预发布），下载→校验SHA256→临时解压→打开菜单→清理自己的临时目录。菜单前的下载不是已经安装。[启动脚本可先审阅](scripts/setup.ps1)。

### 备选：下载预构建ZIP

1. 从[Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases)下载`agentus-trace-<版本>.zip`，不是自动生成的`Source code`。
2. 解压。Windows双击其中的 **Agentus Trace.cmd**，选数字操作。
3. macOS或命令行用户，先`cd "实际解压目录"`，再单独运行`node scripts/install.mjs`。macOS需PATH中的Codex CLI。
4. 等待出现 **✅ [安装并验证成功]**。关闭管理窗口后，下载ZIP/解压目录可自行删除。

### 备选：从源码编译安装

在准备存放源码的父目录依次运行：

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
node scripts/install.mjs
~~~

安装器自动准备锁定依赖、构建、安装和验证，无需另执行npm命令。Code → Download ZIP以及Release中的Source code也属于源码：解压后进入直接含`package.json`、`src`、`scripts`的目录，运行最后一条即可。

## 安装到了哪里？卸载删除什么？

默认数据根是`~/.codex`；自定义`CODEX_HOME`时以安装器打印的实际路径为准。

| 目录/文件 | 作用 | 卸载后 |
| --- | --- | --- |
| `~/.codex/agentus-trace/marketplace/` | 固定安装源 | 删除 |
| `~/.codex/agentus-trace/update.mjs`、`uninstall.mjs` | 固定维护入口 | 随安装根目录删除 |
| `~/.codex/plugins/cache/agentus-local/agentus-trace/<版本>/` | Codex启动的运行副本 | 通过Codex CLI删除 |
| 系统临时目录下本次`agentus-setup-*`/`agentus-update-*` | 自动下载、校验和解压 | 正常结束或失败时清理本次目录 |
| 你手动下载的ZIP、解压目录、Git源码及其中node_modules/dist | 你管理的下载/开发文件 | **保留，不扫描或自动删除** |
| Node、npm缓存、聊天、账号、其他插件 | 运行环境及用户数据 | 保留 |

Windows默认安装根例子：`C:\Users\你的用户名\.codex\agentus-trace`，运行缓存位于同一`.codex`的`plugins/cache`下。**安装路径不取决于你在哪个终端目录运行命令。**

仅为安装下载的源码在新版安装成功后可自行删除；继续开发则保留。旧版0.1.4需先用统一入口升级、确认固定安装源后再删原目录。被终端作为当前目录占用的下载文件夹，先在那个终端`cd ~`或关闭终端，再自行删除。

## 如何更新？先区分插件与源码

| 目标 | 操作 |
| --- | --- |
| 更新插件，不改源码 | Windows统一命令选 **[2]**，所有旧版均可从这个入口迁移 |
| 已安装且有更新图标 | 蓝色图标/提示条→查看更新→更新到指定版本；后台自动下载校验安装，成功后显示重开步骤 |
| 源码目录里更新插件到最新发布 | 在含该脚本的新源码根目录运行`node scripts/update.mjs`；`--check`仅检查。旧源码没有脚本时用统一入口，或先git pull |
| 同步开发源码并安装自己构建的版本 | 在原Git仓库`git pull --ff-only`，成功后`node scripts/install.mjs`；有本地改动/冲突时自行处理，不自动覆盖 |
| 源码来自ZIP，没有Git记录 | 下载新源码到你选择的位置，再运行安装器；不要对非Git目录git pull |

固定更新器存在时也可在任意目录运行：Windows `node "$env:USERPROFILE\.codex\agentus-trace\update.mjs"`；macOS `node "$HOME/.codex/agentus-trace/update.mjs"`。自定义数据根用安装器打印的命令。脚本不存在时不反复运行这个路径，Windows改用统一入口。

更新不会自动git pull、删除你的源码或重启Codex。安装成功与桌面仍加载旧服务是两件事：待任务结束，完整退出并等旧主进程结束，再打开面板核对面板/服务版本。Windows快速重开异常见[排查说明](docs/USAGE.md#windows重开时提示connection-for-host-id-local-not-found)。

更新期间按钮禁用，阶段和结果在面板显示。安装成功会持续提示“待重新载入”，关闭再打开面板仍可看到；等其他任务结束再完整退出并重开。不会替你重启Codex。状态读取失败不等于安装失败，检查失败也不表示“已经最新”。

若最外层`irm ... | iex`直接报403，启动脚本尚未运行；可以尝试上面的Release ZIP双击方式。API限流与代理/网关拒绝需要根据具体响应判断，插件内会显示失败阶段，不能承诺换入口即可绕过网络限制。

## 在Codex中打开

**目标聊天 → 右侧新建标签页（＋）→「打开」旁的「⋯」→「Agent 执行轨迹」。**

![原生入口](docs/media/native-entry-menu.png)

确认“已绑定当前聊天”。日常不用运行安装器、demo或preview。独立协议验证成功不等于已经验证你的桌面入口。

## 卸载

Windows统一命令选 **[3]**。没有旧版卸载器也可直接用，不必先升级。源码中可运行`node scripts/uninstall.mjs`；预构建包内可运行`node dist/uninstall.mjs`；固定入口存在时可运行安装器打印的卸载命令。

卸载只管理上表的插件安装数据，不删除任意源码或下载目录。文件占用时，等任务结束、完整退出Codex并**保持关闭**，卸载窗口最多等待60秒自动继续，不强杀进程。只有出现 **✅ [卸载并验证成功]** 才算完成。旧服务仍可能在当前桌面进程中，待完整退出后才卸载生效。

## 让智能体帮忙

~~~text
请安装或更新Agentus Trace：https://github.com/ChenZHIHAO-dev/agentus-trace
先读取当前README，检查Node.js 24+。Windows优先使用README的统一管理入口，按我的目标选安装、更新或卸载。不要把Source code当成预构建包，不自动删除开发源码、改写Git改动、退出Codex或停止Agent任务。报告最终验证结果、版本、固定安装源和运行缓存；区分协议验证与桌面入口验收。若报错，说明具体阶段，不把注册完成当作安装完成。
~~~

## 数据与兼容范围

- 读取本机 Codex 已保存的消息、公开推理摘要和工具记录；普通云端 ChatGPT 聊天不在范围内。
- 过程/文件/异常视图基于最近最多 3000 条保留事件；累计 Token/回合统计独立于显示分页。缺失数据和候选关系会标明。
- 面板可见且未暂停时约每秒检查；隐藏/暂停停止周期读取，实际时效受日志落盘和读取耗时影响。
- Windows 原生入口和当前聊天真实记录已有使用确认；新版 UI 另有合成浏览器验证。macOS 桌面、多窗口与跨聊天恢复仍需独立实机验收，三平台 CI 验证构建和测试。

原始日志、数据库、模型与认证配置保持只读，真实记录不上传。

## 文档与许可

[使用与排查](docs/USAGE.md) · [开发说明与代码层级](docs/DEVELOPMENT.md) · [参与开发](CONTRIBUTING.md) · [Logo](docs/BRAND.md) · [源码](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

运行时为 TypeScript + Node.js，界面采用原生 DOM/CSS 与 MCP Apps 宿主桥。源码公开，原创材料采用 [PolyForm Noncommercial 1.0.0](LICENSE)。第三方材料保留各自许可，见 [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)。


