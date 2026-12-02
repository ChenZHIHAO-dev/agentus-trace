<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [Downloads](https://github.com/ChenZHIHAO-dev/agentus-trace/releases) · [Usage guide (Chinese)](docs/USAGE.md) · [Changelog](CHANGELOG.md)

**See what your Agent did, inside the current Codex desktop chat.**

Agentus Trace is a local, read-only plugin. Open “Agent 执行轨迹” in the chat's right panel; Codex starts its service. Daily use requires no separate app, terminal window, npm command, or extra model API key.

![Build checks](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## Features

| View | What it shows |
| --- | --- |
| Current execution | Calls without recorded results, latest operations and input, with evidence |
| Process | Native Codex turns, initial/follow-up inputs, saved plans and operation stages |
| Files | Patches, command target paths, related operations and subsequent checks |
| Issues | Failed tools and subsequent actions; inferred relationships are labeled |
| Trace | Source-ordered messages, tool arguments/results/diffs, public reasoning summaries, range selection and Token statistics |

![Synthetic trace example](docs/media/demo-timeline.png)

## Quick start

Choose **one** installation method. All three install the same plugin inside Codex.

Requirements: **Node.js 24+** and a Codex desktop build supporting local MCP Apps session views. Source builds also need npm; cloning needs Git. The installer handles dependency installation and building. Windows discovers the desktop CLI; macOS needs `codex` on PATH. **Native macOS desktop testing is pending.**

### Method 1: one command on Windows

Run in **PowerShell from any directory**, without downloading source or changing directory:

~~~powershell
irm https://raw.githubusercontent.com/ChenZHIHAO-dev/agentus-trace/main/scripts/setup.ps1 | iex
~~~

After downloading and verifying the package, enter **one number and press Enter**:

| Option | Action |
| --- | --- |
| **[1] 📦 Install / reinstall** | First installation or reinstall after removal |
| **[2] 🔄 Update** | Install the published release, including migration from versions without update buttons/scripts |
| **[3] 🗑️ Uninstall** | Remove plugin installation data; preserve your source/downloads |
| **[4] 📍 Locations** | Show the installed-source version and actual paths |
| **[0] Exit** | Close the manager |

Choose **[1]** and wait for **✅ [安装并验证成功]** (installed and verified).

This downloads a **prebuilt Release ZIP and its SHA256 file**, not the Git source repository. They are temporarily extracted under the system temporary directory as `agentus-setup-*`. On normal exit or a handled error, this invocation's temporary directory is removed. Persistent files are listed below. It creates no source checkout in Downloads and no resident manager app. [Review the bootstrap](scripts/setup.ps1).

If the outer `irm` request returns 403, the script has not run. Try the browser ZIP method; your network may also block Release downloads. macOS uses Methods 2 or 3.

### Method 2: install from source (Windows/macOS)

Open a terminal in the parent directory where you want the checkout, then run:

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
node scripts/install.mjs
~~~

For example, cloning in `D:\Projects` creates `D:\Projects\agentus-trace`; cloning in `~/Projects` creates `~/Projects/agentus-trace`. Enter the cloned directory once.

The installer installs locked dependencies, builds `dist`, copies runtime files, invokes Codex CLI and verifies the installation. Your checkout stays where you cloned it; **the full source repository is not copied into `.codex`**.

**Pull and install newer source:** enter your existing Git checkout, then run these in order:

~~~sh
git pull --ff-only
node scripts/install.mjs
~~~

For example, first use `cd "D:\Projects\agentus-trace"` on Windows or `cd "$HOME/Projects/agentus-trace"` on macOS. Replace the path with yours. Run the second command only after the pull succeeds; resolve local changes/conflicts yourself.

**Install your own local edits:** run `node scripts/install.mjs` from the source root. No release or pull is required. Pulling changes only the checkout; building changes only local `dist`. Neither alone installs the plugin.

**`node scripts/update.mjs` has a different purpose:** it builds an updater and installs a **published GitHub release**, not your current source edits.

GitHub **Code → Download ZIP** and auto-generated **Source code** archives also use this source workflow. Extract, enter the directory directly containing `package.json`, `src` and `scripts`, and run `node scripts/install.mjs`. These archives have no Git history: download newer source and install it instead of running `git pull`.

### Method 3: install a prebuilt ZIP (Windows/macOS)

1. Download the **`agentus-trace-<version>.zip`** asset from [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases), not `Source code`.
2. Extract it. On Windows, double-click **Agentus Trace.cmd**, enter **1**, then press Enter.
3. Alternatively, change directory in a terminal and run the installer. Replace the example **path and version** with your actual extracted directory.

Windows PowerShell:

~~~powershell
cd "D:\Downloads\agentus-trace-0.1.14"
node scripts/install.mjs
~~~

macOS:

~~~sh
cd "$HOME/Downloads/agentus-trace-0.1.14"
node scripts/install.mjs
~~~

After `cd`, `scripts` and `dist` should be direct children. Do not run from a ZIP preview. This package skips dependency installation and building. Wait for verified success, close the installer, then delete your downloaded ZIP/extracted files if no longer needed.

## Files, ownership and removal

The terminal's current directory **does not set the plugin installation path**. All methods use the same Codex data root: `$env:USERPROFILE\.codex` on Windows or `$HOME/.codex` on macOS. If `CODEX_HOME` is customized, use the printed paths and the same data root for subsequent operations.

~~~text
.codex/
├── agentus-trace/
│   ├── marketplace/             Fixed installation source: bundles, public docs and manifests
│   ├── update.mjs               Published-release updater
│   ├── uninstall.mjs            Fixed uninstaller
│   └── update-status.json       May appear after a panel update job
└── plugins/cache/agentus-local/agentus-trace/<version>/
                                 Runtime copy loaded by Codex
~~~

| Files | After installation/update | After uninstall |
| --- | --- | --- |
| Plugin installation root, registration and runtime cache | Keep for operation and maintenance | Removed and verified by the uninstaller |
| Automatic `agentus-setup-*` / `agentus-update-*` temporary files | This invocation's files cleaned on normal completion/handled failure | Other temporary directories are not scanned |
| Your checkout, manual ZIP/extracted files and their `node_modules/dist` | Stay where you put them; delete yourself if no longer needed | **Preserved** |
| Node, npm cache, chats, account and other plugins | Preserved | Preserved |

Force termination or power loss can prevent temporary cleanup. A legacy **0.1.4** installation depends on its original `.local/install-marketplace`; migrate successfully before deleting that original directory. Runtime bundles do not depend on your source `node_modules`.

## Updating the plugin versus updating source

| Goal | Command/action | Where |
| --- | --- | --- |
| Install your local source edits | `node scripts/install.mjs` | Source root |
| Pull and install current Git source | `git pull --ff-only`, then `node scripts/install.mjs` after success | Existing Git checkout |
| Install a published release from a checkout | `node scripts/update.mjs`; add `--check` to check only | Source root containing that script |
| Update the published plugin | Panel “更新到 v…” or Windows manager **[2]** | Panel / any PowerShell directory |
| Update using a new prebuilt ZIP | Extract the new ZIP, run its installer or Windows manager **[1]** | New extracted package root |

Old version without a button or updater? Use Windows Method 1, option **[2]**. On macOS, install the latest prebuilt ZIP or pull source and run its installer.

If the fixed updater exists, run it from **any directory**:

Windows PowerShell:

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\update.mjs"
~~~

macOS:

~~~sh
node "$HOME/.codex/agentus-trace/update.mjs"
~~~

For a custom data root, copy the actual command printed by your installer. This is the panel's fallback command: **it updates published releases and never pulls or deploys local source edits**.

Clicking the top-right icon opens information; “检查更新” only checks. Click **“更新到 v…”** to start the download, verification and installation. “无需更新” means no higher release was found. A commit to main does not itself publish a plugin update.

An updated disk copy does not replace the running service. After tasks finish, **fully quit Codex, wait for its old main process to exit, reopen the trace, then compare panel/service versions**. Same-version development changes require checking the changed behavior. If files are locked, keep Codex closed and rerun installation. The installer never stops your tasks or restarts Codex automatically.

## Open inside Codex

**Target chat → right-side new tab (+) → ⋯ next to “打开” → “Agent 执行轨迹”.**

![Native entry](docs/media/native-entry-menu.png)

After the first installation/update, reload the desktop as described above. Confirm “已绑定当前聊天”. Daily use does not require the installer, demo or preview.

## Uninstall

After tasks finish, fully quit Codex and **keep it closed**. Choose one:

- Windows Method 1, option **[3]**.
- Source checkout: `node scripts/uninstall.mjs` from the source root.
- Prebuilt extracted package: Windows manager **[3]**, or `node dist/uninstall.mjs` from its root.
- Fixed uninstaller, if present, from any terminal directory:

Windows PowerShell:

~~~powershell
node "$env:USERPROFILE\.codex\agentus-trace\uninstall.mjs"
~~~

macOS:

~~~sh
node "$HOME/.codex/agentus-trace/uninstall.mjs"
~~~

Wait for **✅ [卸载并验证成功]** (uninstalled and verified). File-lock errors trigger a wait of up to 60 seconds without killing processes; if unsuccessful, keep Codex closed and retry. The fixed uninstaller is itself removed on success. Your checkout/manual downloads remain yours to remove.

## Ask an agent to help

~~~text
Help me install/update/uninstall Agentus Trace:
https://github.com/ChenZHIHAO-dev/agentus-trace
Read the current README first. Establish whether I want a published release or my local source edits. Check Node.js 24+, state each command's working directory, and explain downloaded files and persistent paths. Use the Windows manager or prebuilt ZIP for releases; use node scripts/install.mjs for local source, not update.mjs. Preserve my edits, source, manual downloads and running tasks. Report the verified version, actual paths and required desktop reload steps.
~~~

## Data and compatibility

- Reads saved local Codex messages, public reasoning summaries and tool records; ordinary cloud ChatGPT history is outside its scope.
- Process/file/issue summaries cover up to 3000 retained events. Cumulative Token/turn counters are independent of the visible page; missing data is labeled.
- Visible, unpaused panels check local logs about once per second; freshness depends on persistence and read latency.
- The Windows current-chat entry and real records have been confirmed. Native macOS, multiple windows and cross-chat restoration need independent device checks; three-platform CI covers build/tests.

Original logs, databases, model and authentication settings remain read-only. No trace uploads.

## Documentation and license

[Usage (Chinese)](docs/USAGE.md) · [Development](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Changelog](CHANGELOG.md)

Runtime: TypeScript + Node.js, native DOM/CSS and MCP Apps. Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices](THIRD_PARTY_NOTICES.md).
