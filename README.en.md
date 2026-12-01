# Agentus Trace

[中文](README.md) | [English](README.en.md)

Inspect prompts, Agent output, public reasoning summaries, tool arguments/results, diffs, and child agents inside the current local Codex conversation.

**v0.1.3 development release.** Local and read-only, with no model API key or additional model calls.

## 0.1.3 changes

- Drag a range across the overview to highlight multiple records; reverse dragging, clear, and Escape are supported.
- A Token panel shows cumulative/latest-request counts, cache ratio, context usage, and recorded turn-average output rate.
- Merge complementary message mirrors and repeated usage snapshots while retaining source references; distinct tool results stay separate.

![Range selection and Token statistics, synthetic data](docs/media/demo-selection.png)

Pure generation throughput requires generation timing, which ordinary logs may not save. It stays unavailable; turn-average rate includes tools and waiting. Existing installations need a rebuild/install and desktop loading of the new version.

## Already installed and restarted? Open it here

**Open a Codex conversation → open a new tab in its right panel → ⋯ beside “打开” (Open) → “执行轨迹” (Execution trace).**

1. Select the Codex conversation from the project/task sidebar.
2. Click **＋** in its right-panel tab bar to open a new tab.
3. Click **⋯ beside the “打开” heading** on the new-tab page.
4. Select **执行轨迹**.
5. Look for **已绑定当前聊天** (Bound to current conversation), then check the title and ID.

The overflow menu beside the conversation title is a different menu.

![Windows native new-tab launch menu](docs/media/native-entry-menu.png)

This Windows screenshot contains generic controls only. If an **执行轨迹** shortcut card is already present, click it directly. The pin controls manage new-tab shortcuts.

Desktop launches the plugin service for daily use; you do not need npm run demo, npm run preview, or npm start. See the [Chinese step-by-step guide](docs/USAGE.md).

## Inspect a run

- Use the turn-grouped ledger or input/model/tool overview to select a step.
- Inspect arguments, results, diffs, original records, and recorded timing on the right.
- Selecting details or scrolling up keeps live refresh active; **暂停刷新** pauses reads.
- Search/filter the loaded window, load older records, jump to latest, or enter an explicitly linked child agent and return.

The following trace screenshot uses synthetic data, separately from the native launcher screenshot above.

![Trace and tool inspector, synthetic data](docs/media/demo-details.png)

## First installation

Requires **Node.js 24+**, the **Codex CLI** available in the terminal, and a desktop version supporting local MCP Apps conversation views. Local Codex records only; ordinary cloud ChatGPT history is not supported.

~~~sh
git clone https://github.com/ChenZHIHAO-dev/agentus-trace.git
cd agentus-trace
npm ci --ignore-scripts
npm run build
npm run plugin:install
npm run plugin:verify
~~~

After verification succeeds, let running tasks finish, fully quit and reopen desktop, then follow the launch steps above. Already installed and restarted? Open the entrypoint directly.

**Windows relaunch shows `Connection for host ID local not found`?** Fully quit, then wait for the ChatGPT desktop main process to exit in Task Manager before reopening. Closing the window may leave shutdown work in progress. This signature is reported in an [upstream desktop issue](https://github.com/openai/codex/issues/62722); see the [Chinese troubleshooting steps](docs/USAGE.md#windows重开时提示connection-for-host-id-local-not-found). This is a workaround to try, not a verified fix for every occurrence.

plugin:verify validates an independent installed service. Native use is confirmed by opening the desktop entrypoint and seeing the intended real record.

## Which conversation am I viewing?

| Entry | Source | Purpose |
| --- | --- | --- |
| Native 执行轨迹 entrypoint | Record bound to host-provided current thread ID | Daily use; no manual ID |
| npm run preview | Real record selected manually or by explicit ID | Inspection; does not track desktop selection |
| npm run demo | Fixed synthetic fixture | UI demonstration; reads no real chats |

~~~sh
npm run preview
npm run demo
~~~

Open the complete local URL printed by the chosen command. Complete npm ci and build first. Ctrl+C stops the preview process.

## Validation and limits

Opening the native entrypoint and reading the current real conversation is confirmed on Windows. Cross-chat restoration, multi-window behavior, and macOS desktop still need separate validation. Three-platform CI validates Node builds/tests.

The selected file is initially streamed; later plain-text reads are incremental. Changed compressed records are replayed. Retains the latest 3000 events per session, an 8 MiB detail budget, 256 KiB individual strings, and 50000 rendered characters per UI section. Omission/truncation is labeled.

Only saved readable fields and public summaries are displayed. No hidden-reasoning decryption or inference of execution from JS declarations. Ordinary logs may lack exact request snapshots or tool schemas; missing data stays unavailable.

## Read the source

Start with the [Chinese source-reading guide](docs/DEVELOPMENT.md#源码阅读路线), then [contracts](https://github.com/ChenZHIHAO-dev/agentus-trace/blob/main/src/core/contracts.ts), [CLI assembly](https://github.com/ChenZHIHAO-dev/agentus-trace/blob/main/src/cli.ts), and [native binding](https://github.com/ChenZHIHAO-dev/agentus-trace/blob/main/src/host/codex/mcp-server.ts). Key transitions have Chinese comments.

~~~sh
npm run check
python scripts/check_public_files.py --staged
~~~

Publish code, maintained tests, and approved media only. Agent instructions, private research/progress, real chats, credentials, and disposable experiments stay local.

## License and references

Original material uses [PolyForm Noncommercial 1.0.0](LICENSE): **source-available, noncommercial**, not an OSI-approved license.

The independently written implementation studies [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness), [OpenCode](https://github.com/anomalyco/opencode), [Session Analyzer](https://github.com/Yijia-Zhou/session-analyzer), [Codex Trace](https://github.com/PixelPaw-Labs/codex-trace), and [CC Switch](https://github.com/farion1231/cc-switch). Dependencies retain their original rights; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
