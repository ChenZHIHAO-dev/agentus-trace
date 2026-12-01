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

The simplified installer below requires **0.1.5+**, **Node.js 24+**, and ChatGPT/Codex desktop supporting local MCP Apps conversation views. It checks the Codex CLI automatically. Windows checks PATH, the regular desktop install location and the current user's Store registration; macOS requires the CLI on PATH.

**Choose one method.** Default installation needs no manual npm commands or PowerShell execution-policy changes.

| Method | Who it is for | Steps |
| --- | --- | --- |
| [1. Build from source](#method-1-build-and-install-from-source) | Reading, modifying or building the source | Clone, then one installer command handles dependencies, build, installation and verification |
| [2. Release plugin archive](#method-2-install-a-release-plugin-archive) | Direct use, recommended | Extract and run one installer command; no source build |
| [3. Agent-assisted installation](#method-3-ask-a-coding-agent-to-install) | Delegating setup to AI | Copy the prompt below to an agent with local terminal access |

### Method 1: Build and install from source

Run in the parent folder where you want the source:

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
node ./agentus-trace/scripts/install.mjs
~~~

The second command points directly to the cloned script: no cd step is required, and installation does not depend on the terminal's working directory. It downloads locked dependencies, builds, registers, installs and verifies. A first source build needs network access and npm supplied with Node.

If you already have the source, run this in the folder containing package.json, src and scripts:

~~~sh
node scripts/install.mjs
~~~

GitHub's Code → Download ZIP and automatic Release `Source code` archives use this source-build path. [Manual build commands and code layout, Chinese](docs/DEVELOPMENT.md#源码到插件的安装流程) are available for development.

### Method 2: Install a Release plugin archive

1. Choose a version under [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases), noting whether it is a prerelease.
2. Download **`agentus-trace-<version>.zip`**, such as `agentus-trace-0.1.5.zip`. It is prebuilt; use method 1 for `Source code` assets.
3. Extract it, open a terminal in the folder containing scripts and dist, and run:

~~~sh
node scripts/install.mjs
~~~

Registration, installation and verification run automatically. No npm build or Python is needed.

### Method 3: Ask a coding agent to install

Copy this prompt to Codex or another coding agent with local terminal, file and download access:

~~~text
Please install Agentus Trace on this computer:
https://github.com/ChenZHIHAO-dev/agentus-trace

Read the current README and check Node.js 24+. Prefer the prebuilt agentus-trace-<version>.zip from Releases, report the version and prerelease status, and verify its SHA256 when supplied. Do not confuse Source code assets with prebuilt archives.
For 0.1.5+, extract and run node scripts/install.mjs. The installer detects the Codex CLI, installs and verifies. If no usable prebuilt archive exists, clone the source and run node ./agentus-trace/scripts/install.mjs; the installer handles dependencies and the build.
Use the installer's default fixed user directory. Manual system PATH or PowerShell policy changes are unnecessary. Report the exact failed stage and cause if setup fails; preparation or registration alone is not overall success.
After [安装并验证成功], report the version, persistent marketplace source, plugin cache and verification result. With 0.1.5+, installation is independent of the download folder; keep Node and the fixed install directories. Leave development-source retention to me.
Do not quit desktop or stop running Agents automatically. Explain where to open Execution Trace in Codex, distinguishing protocol verification from a confirmed native desktop launch.
~~~

### Confirm success and open in Codex

The installer shows five stages: **🔎 environment → 📦 source build/prebuilt files → 📁 persistent source → 🔌 registration/install → 🧪 verification**, ending with:

~~~text
✅ [安装并验证成功] Agentus Trace v…
📍 固定安装源：…
📍 插件运行副本：…
~~~

If it prints **❌ [安装未完成]**, address the reported stage and rerun. Separate verification is unnecessary after an installation failure. The prepare-only message means installation has not occurred. See [troubleshooting, Chinese](docs/USAGE.md#找不到入口或打开失败).

After first installation, let running tasks finish before fully quitting and reopening desktop. On Windows, wait for the main process to exit. Open:

**The intended Codex chat → new tab (+) in its right panel → ⋯ beside “打开” → “执行轨迹”.**

![Confirmed Windows native launch menu](docs/media/native-entry-menu.png)

Wait for “已绑定当前聊天”. Daily use needs no installation terminal, npm, demo or preview command.

**With 0.1.5+, the download/extracted folder may be removed after successful installation.** The source is kept at CODEX_HOME/agentus-trace/marketplace (default ~/.codex/agentus-trace/marketplace); Codex manages the runtime cache. Keep those fixed directories and Node. Version 0.1.4 still depends on its original download folder: reinstall successfully with the newer installer before removing it. See [file retention, Chinese](docs/USAGE.md#安装后哪些文件要保留).

## Data and compatibility

- Reads saved local Codex messages, public reasoning summaries and tool records; ordinary cloud ChatGPT history is outside its scope.
- Process/file/issue summaries cover up to 3000 retained events. Cumulative Token/turn counters are independent of the visible page. Missing data and candidate relationships are identified.
- Visible, unpaused panels check about once per second. Hidden/paused panels stop periodic reads; freshness depends on log persistence and read latency.
- The Windows native entry and real current-chat records have been confirmed; new UI behavior has separate synthetic browser validation. macOS desktop, multiple windows and cross-chat restoration need independent device checks. Three-platform CI covers the build and tests.

Original logs, databases, model and authentication settings remain read-only. No trace uploads.

## Documentation and license

[Usage](docs/USAGE.md) · [Development and code layout](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Source](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

Runtime: TypeScript + Node.js, native DOM/CSS and the MCP Apps bridge. Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices and references](THIRD_PARTY_NOTICES.md).
