# Third-party notices

Agentus Trace is independently written. It studies event organization and reading interactions in:

- Session Analyzer (BSD-3-Clause): https://github.com/Yijia-Zhou/session-analyzer
- Codex Trace (MIT): https://github.com/PixelPaw-Labs/codex-trace
- OpenCode (MIT): https://github.com/anomalyco/opencode
- DeepSeek Harness (MIT): https://github.com/deepseek-ai/deepseek-harness
- CC Switch: https://github.com/farion1231/cc-switch

No implementation code, screenshots, or real transcripts from these reference projects have been copied. Demo trace data and media are synthetic. Native launcher screenshots show generic desktop controls only, without conversation content or personal data.

The build bundles the MCP TypeScript SDK, MCP Apps SDK, Zod and used transitive dependencies. The standalone updater additionally bundles fflate (MIT, https://github.com/101arrowz/fflate) for ZIP extraction. They retain their original licenses and copyrights. **dist/THIRD_PARTY_LICENSES.txt** is generated from the actual build graph with complete license and available notice texts, and is included in every generated plugin package. Do not distribute bundled artifacts without it.

The root PolyForm noncommercial license applies to original Agentus Trace material, not to permissions already granted by dependency licenses.

The standard root license comes from:
https://github.com/polyformproject/polyform-licenses/blob/1.0.0/PolyForm-Noncommercial-1.0.0.md

Future imported implementation must retain its original copyright, license and notices, with origin and exact commit recorded. Do not imply upstream endorsement.
