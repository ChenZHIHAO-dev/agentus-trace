# Agentus Trace

[中文](README.md) | [English](README.en.md)

Inspect Codex prompts, responses, public reasoning summaries, tools, file changes, and parallel spans beside the conversation.

**v0.1.1 development release.** Local, read-only log visualization. No model API key, additional model calls, or traffic proxy.

## Features

- An official MCP Apps conversation panel, bound to the host-provided thread ID.
- Input/model/tool overview, compact turn-grouped ledger, and a right-side inspector.
- Arguments, results, diffs, original JSON, provenance, recorded timing, actor lanes, and explicit child-agent navigation.
- Host-provided fonts, colors, and theme with compact controls and line icons.
- Type filters, current-conversation search, pagination, pause-follow, and jump-to-latest.
- Incremental JSONL and Node.js 24 Zstandard history; bounded caches and no polling when hidden.
- Synthetic demo separated from real data.

## Screenshots

Fixed synthetic data only. The overview, turn ledger, and inspector share the selected step.

![Parallel timeline](docs/media/demo-timeline.png)

<details>
<summary>Tool arguments, results, and file changes</summary>

![Tool details](docs/media/demo-details.png)

</details>

## Install

Requires **Node.js 24+**, the Codex CLI, and a ChatGPT desktop version supporting MCP Apps conversation panels.

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

Wait for running tasks to finish, restart desktop, then open **执行轨迹** from the current conversation view/plugin entrypoint. Placement varies by host version. Installation changes no model, authentication, or proxy settings.

Native routing and restoration require validation on each desktop version. Missing host identity produces an explicit error rather than selecting another conversation.

## Data source

| Entry | Data | Follows the selected desktop chat? |
| --- | --- | --- |
| Native conversation entrypoint | Local record bound to host threadId | Intended per-chat binding; desktop switching still needs validation |
| npm run preview | Explicitly selected real record | No |
| npm run demo | Fixed synthetic fixture | No real conversations are read or monitored |

Running the demo does not embed the plugin. Native use requires installation and desktop loading, followed by opening the conversation entrypoint.

## Preview

~~~sh
npm run demo
npm run preview -- --session <thread-id>
~~~

Open the complete local URL printed in the terminal, including its fragment token. Demo mode reads synthetic data only. A browser preview does not prove native restoration or automatic binding. Never share real-session URLs. See the [Chinese usage guide](docs/USAGE.md).

## Scope

Windows build, actual installed-descriptor launch, protocol, reading, and synthetic tests are verified; macOS desktop is not device-tested. CI checks Node builds/tests on three platforms.

Initial loading streams the selected file; later plain-text reads are incremental. Changed compressed files are replayed. Retains the latest 3000 events per session with an 8 MiB detail budget and 256 KiB individual string limit. UI sections render up to 50000 characters; truncation is labeled.

No hidden-reasoning decryption or inference of executed tools from JS declarations. Historical transcripts do not establish every exact model request. The first metadata record must verify identity; corrupt, oversized, or mismatched inherited/fork headers are rejected. Optional session_index.jsonl supplies display titles only, never identity. Local Codex only, not ordinary cloud ChatGPT history.

## Development

~~~sh
npm run check
python scripts/check_public_files.py --staged
~~~

DTO, DAO, service, host, and presentation boundaries remain in one small project. See the [Chinese development guide](docs/DEVELOPMENT.md).

Publish only code, maintained tests, and synthetic/sanitized media. Agent instructions, private research/progress, real conversations, credentials, databases, and temporary experiments remain local.

## License

Original material uses [PolyForm Noncommercial 1.0.0](LICENSE): **source-available, noncommercial**, not an OSI-approved open-source license.

The independently written implementation studies [OpenCode](https://github.com/anomalyco/opencode), [Session Analyzer](https://github.com/Yijia-Zhou/session-analyzer), [Codex Trace](https://github.com/PixelPaw-Labs/codex-trace), [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), and [CC Switch](https://github.com/farion1231/cc-switch). Dependencies retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
