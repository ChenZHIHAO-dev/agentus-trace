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

Prepare ChatGPT/Codex desktop with local MCP Apps conversation views, **Node.js 24+**, and the **Codex CLI**. Check them in a terminal:

~~~sh
node --version
codex --version
~~~

Keep Node installed after setup. The CLI registers and manages the plugin. Source builds also require npm; the clone command below requires Git, or you can download and extract a source ZIP.

**Choose one of the three methods below; do not install all three.**

| Method | Who it is for | Steps |
| --- | --- | --- |
| [1. Build from source](#method-1-build-and-install-from-source) | Reading, modifying or building the source yourself | Download → dependencies → build → install plugin → verify |
| [2. Release plugin archive](#method-2-install-a-release-plugin-archive) | Direct use, recommended | Download prebuilt ZIP → extract → install → verify, no npm build |
| [3. Agent-assisted installation](#method-3-ask-a-coding-agent-to-install) | Delegating setup to an AI | Give an agent with local terminal access the prompt below to perform method 1 or 2 |

### Method 1: Build and install from source

Open a terminal in the parent folder where you intend to keep the source, then run:

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

npm ci downloads development dependencies, build generates dist, **plugin:install registers and installs the plugin**, and plugin:verify checks the result. Continue only after each command succeeds; address a failure before running the next step.

If you already have the source, start with npm ci --ignore-scripts in the folder containing package.json, src and scripts. Do not clone again. GitHub's Code → Download ZIP and automatic Release `Source code (zip/tar.gz)` downloads use this source-build path.

### Method 2: Install a Release plugin archive

1. Open [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases), choose a version and check whether it is a prerelease.
2. Download **`agentus-trace-<version>.zip`**, such as `agentus-trace-0.1.4.zip`. This is the prebuilt plugin asset. Use method 1 for `Source code` assets.
3. Extract it into a folder you intend to keep. Open a terminal in the extracted folder containing scripts and dist, then run:

~~~sh
node scripts/install.mjs
node dist/verify-plugin.mjs
~~~

The first command registers and installs the plugin; the second checks it. This method needs no npm install, npm ci, build step or Python.

### Method 3: Ask a coding agent to install

Copy the complete prompt below to Codex or another coding agent with local terminal, file and download access. A text-only chat cannot perform installation on your computer.

~~~text
Please install Agentus Trace on this computer. Repository:
https://github.com/ChenZHIHAO-dev/agentus-trace

Read the current README quick start first. Check the OS, Node.js 24+ and Codex CLI; identify missing dependencies and how to resolve them.
Choose a writable folder under my user account that I can keep, and report its path. Prefer the prebuilt agentus-trace-<version>.zip from Releases. Report the selected version and whether it is a prerelease; do not mistake Source code assets for a prebuilt plugin. Verify the downloaded archive against its SHA256 file when provided.
For a prebuilt archive, extract it and run node scripts/install.mjs followed by node dist/verify-plugin.mjs in the folder containing scripts and dist.
If no usable prebuilt archive exists, clone the source and run npm ci --ignore-scripts, npm run build, npm run plugin:install and npm run plugin:verify in the repository root. Continue only after each step succeeds; report the failed step and cause if it does not.
The current installer still depends on .local/install-marketplace under the download folder. Keep the extracted/source folder and the Node runtime.
Do not quit desktop or stop running Agents automatically. Finish by reporting the version, folder to keep, installed plugin cache path, verification result and the desktop entry for Execution Trace. Distinguish independent protocol verification from a confirmed native desktop launch.
~~~

### After installation: Open in Codex

Both manual methods and agent-assisted setup install the same in-chat plugin. A message starting “已安装v…：实际配置启动成功” confirms that the independent check passed.

After first installation, let running tasks finish before fully quitting and reopening desktop. On Windows, wait for its main process to exit before relaunching. Open:

**The intended Codex chat → new tab (+) in its right panel → ⋯ beside “打开” → “执行轨迹”.**

![Confirmed Windows native launch menu](docs/media/native-entry-menu.png)

Wait for “已绑定当前聊天”. Pin the entry as a shortcut card for later use. Daily use needs no installation terminal, npm, demo or preview command.

**Keep the extracted/source folder with the current installer, especially .local/install-marketplace inside it.** Desktop runs a separate cached copy, but the local marketplace remains registered in the download folder. The ZIP itself may be deleted. See [file retention and troubleshooting, Chinese](docs/USAGE.md#安装后哪些文件要保留) and the [source-to-plugin directory workflow, Chinese](docs/DEVELOPMENT.md#源码到插件的安装流程).

## Data and compatibility

- Reads saved local Codex messages, public reasoning summaries and tool records; ordinary cloud ChatGPT history is outside its scope.
- Process/file/issue summaries cover up to 3000 retained events. Cumulative Token/turn counters are independent of the visible page. Missing data and candidate relationships are identified.
- Visible, unpaused panels check about once per second. Hidden/paused panels stop periodic reads; freshness depends on log persistence and read latency.
- The Windows native entry and real current-chat records have been confirmed; new UI behavior has separate synthetic browser validation. macOS desktop, multiple windows and cross-chat restoration need independent device checks. Three-platform CI covers the build and tests.

Original logs, databases, model and authentication settings remain read-only. No trace uploads.

## Documentation and license

[Usage](docs/USAGE.md) · [Development and code layout](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Source](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

Runtime: TypeScript + Node.js, native DOM/CSS and the MCP Apps bridge. Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices and references](THIRD_PARTY_NOTICES.md).
