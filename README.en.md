<p align="center"><img src="assets/logo.svg" width="64" height="64" alt="Agentus Trace" /></p>

# Agentus Trace

[中文](README.md) · [English](README.en.md) · [Download 0.1.4](https://github.com/ChenZHIHAO-dev/agentus-trace/releases/tag/v0.1.4) · [Usage guide, Chinese](docs/USAGE.md)

**Follow what your Agent does, with inspectable evidence, inside the current Codex conversation.**

A local, read-only MCP Apps plugin for saved messages, tool calls, file changes and verification records. No model API key or additional model calls.

![Checks](https://github.com/ChenZHIHAO-dev/agentus-trace/actions/workflows/check.yml/badge.svg)

## 0.1.4

Current activity, input-based process segments, recorded plans, file/verification evidence, supplemental-input markers and candidate follow-ups to failures. Includes an original SVG mark and prebuilt installation archive. See [CHANGELOG](CHANGELOG.md).

![Process view and evidence inspector, synthetic records](docs/media/demo-process.png)

## Views

| View | What it shows |
| --- | --- |
| Current activity | Outstanding recorded calls, latest meaningful operation and latest input |
| Process | Codex turns, initial/supplemental inputs, saved plans and behavior-based stages |
| Files | Patch/command targets, operations and explicit-target or subsequent same-turn checks |
| Issues | Failed tools and candidate same-request/same-target follow-ups |
| Trace | Event ledger, range-selectable overview, arguments/results/diffs and Token/context statistics |

![File and verification evidence, synthetic records](docs/media/demo-files.png)

## Install

Requires **Node.js 24+**, the **Codex CLI** in the terminal, and a desktop version supporting local MCP Apps conversation views.

Download `agentus-trace-0.1.4.zip` from [Releases](https://github.com/ChenZHIHAO-dev/agentus-trace/releases/tag/v0.1.4), extract it and run inside that folder:

~~~sh
node scripts/install.mjs
node dist/verify-plugin.mjs
~~~

The archive is prebuilt; installation needs no source checkout, build or npm dependencies. Keep Node and the Codex CLI installed. Desktop runs its own installed plugin copy.

For source development:

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

## Open in desktop

**Open the intended Codex chat → new tab (+) in its right panel → ⋯ beside “打开” → “执行轨迹”.** Use the shortcut card directly if already pinned.

![Confirmed Windows native launch menu, generic controls only](docs/media/native-entry-menu.png)

After first installation or an update, let running tasks finish before fully quitting and reopening desktop. On Windows, wait for the ChatGPT main process to exit before relaunching. Daily use requires no demo/preview command.

## Evidence and scope

- Reads saved local Codex records, not ordinary cloud ChatGPT history. It does not reconstruct hidden reasoning or promise full model requests.
- Process/file/issue summaries cover up to 3000 retained events; cumulative Token/turn counters are independent of the visible page. Limits are identified.
- Patch evidence, command targets and verification coverage are distinct. Temporal follow-ups and possible retries are labeled as candidates.
- Visible, unpaused panels check about once per second. Hidden/paused panels stop periodic reads. Freshness depends on log persistence and read latency.
- The Windows native entrypoint and real current-chat records have been confirmed; new UI behavior has separate synthetic browser validation. macOS desktop, multiple windows and cross-chat restoration require independent device checks. Three-platform CI covers the Node build/tests.

No writes to original logs, databases, model or authentication settings. No trace uploads.

[Development and code layout](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Brand](docs/BRAND.md) · [Source](https://github.com/ChenZHIHAO-dev/agentus-trace/tree/main/src)

Runtime: TypeScript + Node.js, native DOM/CSS and the MCP Apps bridge. Python is development-only for boundary tests and ZIP packaging; no C++ runtime dependency.

Source available under [PolyForm Noncommercial 1.0.0](LICENSE). Third-party materials retain their licenses; see [notices and references](THIRD_PARTY_NOTICES.md).
