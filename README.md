> **Free Zero-Install Browser Tools (5 Live Tools, Zero Uploads):** https://wuge-xu.github.io/#tools
> **Free Starter Kit ($0+ Pay What You Want):** https://chatterbox457.gumroad.com/l/yfqqr · **Use code LAUNCH25 for 25% OFF all commercial kits!**

# OpenAgentic Desk


> **Pro Commercial Kits & Support**: Looking for ready-to-deploy ZIP bundles, pre-verified test suites, and commercial-use templates? Check out our [Gumroad Engineering Store](https://chatterbox457.gumroad.com) ([\PLE-VerifyPro Suite\](https://chatterbox457.gumroad.com/l/nszjie) · [\Python Automation & Data QA Kit\](https://chatterbox457.gumroad.com/l/yuapxa)) or support on [Ko-fi](https://ko-fi.com/wugexu).

> **Open Agentic Web Challenge ($10,000) Submission** — A conforming **Open Agentic Web** website with a portable 4-agent Neuro SAN network, unmodified browser reference runtime, live DOM research tools, confirmation-gated irreversible actions, BYOK inference, and cross-site action bridge.

## Live Public Agentic Website
- **Website**: https://wuge-xu.github.io/open-agentic-desk/
- **Machine-Readable Manifest**: https://wuge-xu.github.io/open-agentic-desk/agent-manifest.json
- **Resolved Neuro SAN Agent Network**: https://wuge-xu.github.io/open-agentic-desk/research_desk.network.json (mirrored at https://wuge-xu.github.io/open-agentic-desk/networks/research_desk.json)
- **Cross-Site Action Bridge**: https://wuge-xu.github.io/open-agentic-desk/bridge/action-bridge.html
- **Core Workbench Module**: https://wuge-xu.github.io/open-agentic-desk/runtime.mjs

## Conformance Checklist (Open Agentic Web Stage 1)
- [x] Public, CORS-accessible `agent-manifest.json` declaring `networks[]` (`name`, `front_man`, `hocon`), `llm_router` / `byok_router`, closed `peer_policy` + `allowed_peers`, `linking`, `agent_mcp`, and `actions.agentTools`.
- [x] Data-only resolved Neuro SAN multi-agent graph (`research_desk.network.json`, built from `research_desk.hocon`) with 4 cooperating agents (`concierge_front`, `planner_agent`, `dom_inspector_agent`, `critic_verifier_agent`), explicit `sly_data` allowlists, and `website_*` toolbox actions.
- [x] Unmodified official browser reference runtime (`docs/runtime/`, Apache-2.0) mounted via `docs/site.js` and wired to live host research tools in `docs/site-actions.js` and `docs/app.js`.
- [x] Real research workbench controls usable with or without an API key: live notes & search, structured plan tracker, live conformance/redaction/peer audit tools, and visitor-confirmed irreversible actions (`finalize_brief` with WebCrypto SHA-256 ledger, `reset_workspace`).
- [x] Visitor messages and tool data go only to the LLM provider configured in **AI model settings**; when testing a personal key locally, remove the saved setup in settings and close the tab afterward.
- [x] Trust boundary enforcement: `filterPrivateContext()` strips credentials before peer calls/traces, `isOriginAllowed()` enforces `allowed_peers` / `peer_policy` for peer inspection and `postMessage` RPC (`window.OpenAgenticWeb`), and `bridge/bridge-actions.js` exposes only public read-only tools to calling agent sites.

## Run Automated Tests
```bash
npm test
```
