<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [Download plugin](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [Usage guide, Chinese](docs/USAGE.md) · [Changelog](CHANGELOG.md)

**Follow what your Agent does, with inspectable evidence, inside the current Codex conversation.**

A local, read-only desktop plugin. Open “Agent 执行轨迹” in the Codex chat's right panel; desktop starts its plugin service. Daily use needs no separate application, terminal window or npm command. No additional model API key is required.

![Checks](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## Features

| View | What it shows |
| --- | --- |
| Current activity | Outstanding recorded calls, latest meaningful operation and latest input |
| Process | Codex turns, initial/supplemental inputs, recorded plans and behavior-based stages |
| Files | Patch/command targets, operations, explicit-path or subsequent same-turn checks |
| Issues | Failed tools and candidate same-request/same-target follow-ups |
| Trace | Source-ordered messages, supplemental inputs, collapsible tools/auxiliary records, overview navigation, paired results and Token/context statistics |

![Trace groups, supplemental inputs and paired tool results, synthetic records](docs/media/demo-timeline.png)

## One-command manager (Windows, 0.1.9+)

Run in PowerShell, then choose Install, Update, Uninstall, or Status:

~~~powershell
irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex
~~~

Alternatively, double-click `Agentus Trace.cmd` in a prebuilt archive to open the same menu. Close the manager before deleting its downloaded folder.

This executes the project-owned bootstrap. You can [inspect it first](scripts/setup.ps1). It checks Node.js 24+, downloads the latest release (including prereleases), verifies SHA256, extracts into a temporary directory and cleans up afterward. It leaves system execution policy unchanged. A sharing violation during uninstall waits up to 60 seconds for you to fully quit Codex; keep Codex closed until completion. The plugin remains an embedded tool, not a separate always-running app. macOS native management remains pending.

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
cd agentus-trace
node scripts/install.mjs
~~~

Run in order: clone, enter the repository root, then install. Resolve a failed step before continuing. The installer downloads locked dependencies, builds, registers, installs and verifies. A first source build needs network access and npm supplied with Node.

**If you are already in the repository root** (with package.json, src and scripts directly visible), run only the command below. Do not add another agentus-trace/ prefix:

~~~sh
node scripts/install.mjs
~~~

GitHub's Code → Download ZIP and automatic Release `Source code` archives use this source-build path. [Manual build commands and code layout, Chinese](docs/DEVELOPMENT.md#源码到插件的安装流程) are available for development.

### Method 2: Install a Release plugin archive

1. Choose a version under [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases), noting whether it is a prerelease.
2. Download **`agentus-trace-<version>.zip`**, such as `agentus-trace-0.1.7.zip`. It is prebuilt; use method 1 for `Source code` assets.
3. Extract the ZIP into a folder, for example `agentus-trace-0.1.6`. Do not run commands inside an archive preview.
4. Open PowerShell (Terminal on macOS). First enter the **extracted folder**, replacing this example with its actual location:

~~~powershell
cd "D:\Downloads\agentus-trace-0.1.7"
~~~

On macOS: `cd "$HOME/Downloads/agentus-trace-0.1.7"`. You should now see `scripts` and `dist` directly. If extraction added an outer folder, enter the inner one.

5. **Then run the installation command separately:**

~~~sh
node scripts/install.mjs
~~~

6. Wait for **✅ [安装并验证成功]** (installed and verified). Registration and verification are automatic. No npm build or Python is needed.

### Method 3: Ask a coding agent to install

Copy this prompt to Codex or another coding agent with local terminal, file and download access:

~~~text
Please install Agentus Trace on this computer:
https://github.com/ChenZHIHAO-dev/agentus-trace

Read the current README and check Node.js 24+. Prefer the prebuilt agentus-trace-<version>.zip from Releases, report the version and prerelease status, and verify its SHA256 when supplied. Do not confuse Source code assets with prebuilt archives.
For 0.1.5+, extract the ZIP, cd into the extracted folder containing scripts/dist, then run node scripts/install.mjs. The installer detects the Codex CLI, installs and verifies. If no usable prebuilt archive exists, clone the source, cd into the repository root, then run node scripts/install.mjs; the installer handles dependencies and the build.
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

**The intended Codex chat → new tab (+) in its right panel → ⋯ beside “打开” → “Agent 执行轨迹”.**

![Confirmed Windows native launch menu](docs/media/native-entry-menu.png)

Wait for “已绑定当前聊天”. Daily use needs no installation terminal, npm, demo or preview command.

**With 0.1.5+, the download/extracted folder may be removed after successful installation.** The source is kept at CODEX_HOME/agentus-trace/marketplace (default ~/.codex/agentus-trace/marketplace); Codex manages the runtime cache. Keep those fixed directories and Node. Version 0.1.4 still depends on its original download folder: reinstall successfully with the newer installer before removing it. See [file retention, Chinese](docs/USAGE.md#安装后哪些文件要保留).

## Update the plugin

Choose the path matching your current setup:

| Current setup | Update steps |
| --- | --- |
| Existing source checkout | In the repository root, run `git pull --ff-only`, then `node scripts/install.mjs` after the pull succeeds |
| 0.1.6+ installed and the fixed updater exists | Use the one-command updater below from any directory |
| Older installation with no source or fixed updater | Download a newer Release plugin archive and install it once using method 2 |

### Existing source: pull, then install

First enter your existing checkout, replacing this example with its actual path:

~~~powershell
cd "D:\Projects\agentus-trace"
git pull --ff-only
node scripts/install.mjs
~~~

`git pull` updates the source checkout. `node scripts/install.mjs` builds, updates the installed copy and creates the fixed updater. Pulling alone does not update the installed plugin.

### After installing 0.1.6+: use the fixed updater

First complete an installation ending with **✅ [安装并验证成功] Agentus Trace v0.1.6 (or newer)** and the **🔄 以后更新** command. Older versions have no fixed updater; running it before installation produces `MODULE_NOT_FOUND`. Complete the source or Release installation above first.

**After installing 0.1.6+, update from any directory with one command.** No source checkout is required.

Windows PowerShell:

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\update.mjs"
~~~

macOS Terminal:

~~~sh
node "$HOME/.codex/agentus-trace/update.mjs"
~~~

It checks the latest published release (including prereleases), downloads the prebuilt ZIP, verifies SHA256, then installs and verifies. Add `--check` to check only. For a custom `CODEX_HOME`, use the actual command printed by the installer.

In 0.1.7+, the header update icon checks once when opened and turns blue for a newer release. Click it to see versions, then explicitly install the update and view its result. The host may request permission for this maintenance operation. Desktop is never restarted automatically. Upgrade 0.1.6 once with the terminal command to obtain the button.

For `Cannot find module ...update.mjs`, confirm that newer installation completed. With custom CODEX_HOME, use the actual command printed by the installer. PowerShell paths use single backslashes; no doubled backslash escaping is needed.

A running service may retain old code. After tasks finish, quit desktop, **wait for its old main process to exit**, then reopen and confirm the version. The host's [known quick-relaunch exception](docs/USAGE.md#windows重开时提示connection-for-host-id-local-not-found) is not declared fixed by the plugin cleanup changes.

## Data and compatibility

- Reads saved local Codex messages, public reasoning summaries and tool records; ordinary cloud ChatGPT history is outside its scope.
- Process/file/issue summaries cover up to 3000 retained events. Cumulative Token/turn counters are independent of the visible page. Missing data and candidate relationships are identified.
- Visible, unpaused panels check about once per second. Hidden/paused panels stop periodic reads; freshness depends on log persistence and read latency.
- The Windows native entry and real current-chat records have been confirmed; new UI behavior has separate synthetic browser validation. macOS desktop, multiple windows and cross-chat restoration need independent device checks. Three-platform CI covers the build and tests.

Original logs, databases, model and authentication settings remain read-only. No trace uploads.

## Documentation and license

[Usage](docs/USAGE.md) · [Development and code layout](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Source](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

Runtime: TypeScript + Node.js, native DOM/CSS and the MCP Apps bridge. Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices and references](THIRD_PARTY_NOTICES.md).


## Uninstall

From 0.1.8+, run `node "$HOME/.codex/agentus-trace/uninstall.mjs"` on macOS, or in Windows PowerShell:

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\uninstall.mjs"
~~~

Older installations have no fixed uninstaller. Download and extract the 0.1.8+ prebuilt ZIP, cd into its scripts/dist folder, then run `node dist/uninstall.mjs`; upgrading first is unnecessary. The installer uses Codex CLI to remove this plugin/cache/owned marketplace and checks ownership before deleting its fixed directory. Chat/account files and other plugins are retained. It reports success only after checks; close desktop after tasks finish if files are occupied. No process is killed.

For a plugin-free relaunch test, close trace tabs, uninstall, fully quit desktop, wait for its old process to exit, and start it once before testing immediate quit/relaunch. Current in-memory code is not unloaded just by removing files.
