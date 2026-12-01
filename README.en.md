<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [Download plugin](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [Usage guide, Chinese](docs/USAGE.md) · [Changelog](CHANGELOG.md)

**Follow what your Agent does, with inspectable evidence, inside the current Codex conversation.**

A local, read-only desktop plugin. Open “执行轨迹” in the Codex chat's right panel; desktop starts its plugin service. Daily use needs no separate application, terminal window or npm command. No additional model API key is required.

![Checks](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## Features

| View | What it shows |
| --- | --- |
| Current activity | Outstanding recorded calls, latest meaningful operation and latest input |
| Process | Codex turns, initial/supplemental inputs, recorded plans and behavior-based stages |
| Files | Patch/command targets, operations, explicit-path or subsequent same-turn checks |
| Issues | Failed tools and candidate same-request/same-target follow-ups |
| Trace | Messages and tool events, range-selectable overview, arguments/results/diffs and Token/context statistics |

![Process view and evidence inspector, synthetic records](docs/media/demo-process.png)

## Quick start

### 1. Prepare the environment

- ChatGPT/Codex desktop supporting local MCP Apps conversation views.
- **Node.js 24+** to run the plugin service; keep it installed.
- **Codex CLI** for installation, updates and plugin management. Check it with `codex --version`.

### 2. Download and install

Choose a release under [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) and download its **`agentus-trace-<version>.zip`** asset, such as `agentus-trace-0.1.4.zip`. This is the prebuilt plugin archive. GitHub's automatic `Source code (zip/tar.gz)` downloads are developer source archives.

Extract the plugin ZIP into a folder you intend to keep. Open a terminal in the extracted folder containing `scripts` and `dist`, then run:

~~~sh
node scripts/install.mjs
node dist/verify-plugin.mjs
~~~

The first command registers and installs the plugin; the second checks the installation. A message starting “已安装v…：实际配置启动成功” confirms the independent check passed. The prebuilt archive needs no npm install, npm ci or build step.

**Keep the extracted folder with the current installer.** Desktop runs a separate cached plugin, but its local marketplace remains registered under `.local/install-marketplace` in that folder. Deleting the folder breaks marketplace listing and subsequent management. The original ZIP file may be deleted. See [which files to keep, Chinese](docs/USAGE.md#安装后哪些文件要保留).

### 3. Open in your chat

Let running tasks finish, then fully quit and reopen desktop. On Windows, wait for its main process to exit before relaunching. Open:

**The intended Codex chat → new tab (+) in its right panel → ⋯ beside “打开” → “执行轨迹”.**

![Confirmed Windows native launch menu](docs/media/native-entry-menu.png)

Wait for “已绑定当前聊天”. Pin the entry as a shortcut card for later use. Daily use needs no demo or preview command. See the [full usage and troubleshooting guide, Chinese](docs/USAGE.md).

## Downloaded source instead?

Source is for development, modifications or building the plugin yourself. Install dependencies, build, install the plugin and verify in sequence. Running only npm ci or npm run build does not install the plugin. See the [source-to-plugin workflow, Chinese](docs/DEVELOPMENT.md#源码到插件的安装流程) for commands and generated files.

## Data and compatibility

- Reads saved local Codex messages, public reasoning summaries and tool records; ordinary cloud ChatGPT history is outside its scope.
- Process/file/issue summaries cover up to 3000 retained events. Cumulative Token/turn counters are independent of the visible page. Missing data and candidate relationships are identified.
- Visible, unpaused panels check about once per second. Hidden/paused panels stop periodic reads; freshness depends on log persistence and read latency.
- The Windows native entry and real current-chat records have been confirmed; new UI behavior has separate synthetic browser validation. macOS desktop, multiple windows and cross-chat restoration need independent device checks. Three-platform CI covers the build and tests.

Original logs, databases, model and authentication settings remain read-only. No trace uploads.

## Documentation and license

[Usage](docs/USAGE.md) · [Development and code layout](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Source](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

Runtime: TypeScript + Node.js, native DOM/CSS and the MCP Apps bridge. Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices and references](THIRD_PARTY_NOTICES.md).
