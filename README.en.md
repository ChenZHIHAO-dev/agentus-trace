<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [Download plugin](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [Usage guide, Chinese](docs/USAGE.md) · [Changelog](CHANGELOG.md)

**Follow what your Agent does, with inspectable evidence, inside the current Codex conversation.**

A local, read-only desktop plugin. Open “Agent 执行轨迹” in the Codex chat's right panel; desktop starts its plugin service. Daily use needs no separate application, terminal window or npm command. No additional model API key is required.

![Checks](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

<p align="center">Local and read-only · Bound to your chat · No extra model calls</p>

## Features

| View | What it shows |
| --- | --- |
| Current activity | Outstanding recorded calls, latest meaningful operation and latest input |
| Process | Codex turns, initial/supplemental inputs, recorded plans and behavior-based stages |
| Files | Patch/command targets, operations, explicit-path or subsequent same-turn checks |
| Issues | Failed tools and candidate same-request/same-target follow-ups |
| Trace | Source-ordered messages, supplemental inputs, collapsible tools/auxiliary records, overview navigation, paired results and Token/context statistics |

![Trace groups, supplemental inputs and paired tool results, synthetic records](docs/media/demo-timeline.png)

## Quick start

Requires Node.js 24+ and a Codex desktop build supporting local MCP Apps views. Native macOS verification is pending.

### Windows: one entry for install, update and uninstall

Run in PowerShell, from any directory:

~~~powershell
irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex
~~~

Enter one digit and press Enter: **[1] Install/reinstall**, **[2] Update**, **[3] Uninstall**, **[4] Status/locations**, **[0] Exit**. Old versions without buttons or fixed updater scripts can use this entry directly. It downloads the latest release (including prereleases), verifies SHA256, extracts into a temporary directory, opens the menu and cleans up its own temporary files. Downloading the manager does not install the plugin.

### Alternatives

- **Prebuilt ZIP:** download `agentus-trace-<version>.zip` from [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases), extract, and double-click **Agentus Trace.cmd** on Windows. On macOS, cd into the extracted directory and run `node scripts/install.mjs`; Codex CLI must be on PATH.
- **Source:** run the following in the parent directory of your choice:

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
node scripts/install.mjs
~~~

The installer prepares locked dependencies, builds and verifies automatically. GitHub's Source code/Download ZIP archives are source, not prebuilt packages. Enter the directory containing package.json/src/scripts before running the installer.

## Files, ownership and removal

Default data root: `~/.codex`; an explicit `CODEX_HOME` takes precedence. Installation location is independent of your terminal's current directory.

| Location | Purpose | After uninstall |
| --- | --- | --- |
| `~/.codex/agentus-trace/marketplace/` | Fixed marketplace source | Removed |
| `~/.codex/agentus-trace/update.mjs`, `uninstall.mjs` | Fixed maintenance entry points | Removed with owned installation directory |
| `~/.codex/plugins/cache/agentus-local/agentus-trace/<version>/` | Desktop runtime copy | Removed through Codex CLI |
| This run's `agentus-setup-*` / `agentus-update-*` temporary directory | Automatic download/extraction | Cleaned on completion or failure |
| Your source checkout, manual ZIP/extraction, node_modules and dist | User-owned development/download files | **Kept** |
| Node, npm cache, chats, account data and other plugins | Environment/user data | Kept |

Source retained for development is never automatically deleted or pulled. Installation-only downloads may be manually removed after successful modern installation. Version 0.1.4 must migrate to the fixed marketplace first. If a download folder is held as a terminal working directory, cd out or close that terminal before deleting it.

## Updating the plugin versus updating source

| Goal | Action |
| --- | --- |
| Update installed plugin, any old version | Windows manager **[2]**; no source edits required |
| Update through the panel | Update icon → check → install; its fallback command also updates only the plugin |
| Update plugin from a current source checkout | `node scripts/update.mjs`, optionally `--check`; older checkouts without this file use the Windows manager or pull source first |
| Update development source and install your build | In the Git checkout: `git pull --ff-only`, then `node scripts/install.mjs`; resolve your changes/conflicts yourself |
| Source downloaded as ZIP | Download fresh source to your chosen folder and run its installer; no git pull in a non-Git directory |

Existing fixed updater: Windows `node "$env:USERPROFILE\.codex\agentus-trace\update.mjs"`; macOS `node "$HOME/.codex/agentus-trace/update.mjs"`. For custom CODEX_HOME use the printed path. Missing updater files mean use the unified Windows entry, not repeated attempts at a nonexistent path.

Updates never pull source, overwrite development changes or restart desktop automatically. After tasks finish, fully quit desktop, wait for its process to exit, reopen and confirm panel/service versions.

Update notices remain visible outside the popover. The button starts a background download/verification/install job, disables duplicate starts and shows progress. Verified success prompts a full restart after other tasks finish; the plugin never restarts Codex automatically. A failed status read is not an installation failure; a failed version check is not “latest”.

A 403 from the outer `irm` request occurs before the script runs. Try the Release ZIP route if your browser can access it; API rate limiting and proxy/gateway refusal require different handling and cannot be bypassed by the plugin.

## Open inside Codex

Target chat → right-side new tab (+) → **⋯ beside Open** → **Agent 执行轨迹**. Confirm the current-chat binding. Daily use needs no manager, demo, preview or open terminal. Independent protocol verification does not replace native desktop acceptance.

## Uninstall

Windows manager **[3]** works for older installations too. Source entry: `node scripts/uninstall.mjs`; prebuilt package: `node dist/uninstall.mjs`; an installed fixed uninstaller can also be used. Wait for explicit verified success. If files are locked, fully quit Codex after tasks finish and keep it closed while the manager waits up to 60 seconds. It does not kill processes or delete arbitrary source/download folders.

## Ask an agent to help

Give your coding agent this repository and your install/update/uninstall goal. Ask it to read the current README, check Node 24+, use the Windows unified manager where available, preserve development files and running tasks, and report verified version and actual installation paths.

## Data and compatibility

- Reads saved local Codex messages, public reasoning summaries and tool records; ordinary cloud ChatGPT history is outside its scope.
- Process/file/issue summaries cover up to 3000 retained events. Cumulative Token/turn counters are independent of the visible page. Missing data and candidate relationships are identified.
- Visible, unpaused panels check about once per second. Hidden/paused panels stop periodic reads; freshness depends on log persistence and read latency.
- The Windows native entry and real current-chat records have been confirmed; new UI behavior has separate synthetic browser validation. macOS desktop, multiple windows and cross-chat restoration need independent device checks. Three-platform CI covers the build and tests.

Original logs, databases, model and authentication settings remain read-only. No trace uploads.

## Documentation and license

[Usage](docs/USAGE.md) · [Development and code layout](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Source](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src) · [CHANGELOG](CHANGELOG.md)

Runtime: TypeScript + Node.js, native DOM/CSS and the MCP Apps bridge. Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices and references](THIRD_PARTY_NOTICES.md).


