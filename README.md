> **Free Zero-Install Browser Tools (5 Live Tools, Zero Uploads):** https://wuge-xu.github.io/#tools
> **Free Starter Kit ($0+ Pay What You Want):** https://chatterbox457.gumroad.com/l/yfqqr · **Use code LAUNCH25 for 25% OFF all commercial kits!**

# OpenAgentic Desk


> **Pro Commercial Kits & Support**: Looking for ready-to-deploy ZIP bundles, pre-verified test suites, and commercial-use templates? Check out our [Gumroad Engineering Store](https://chatterbox457.gumroad.com) ([\PLE-VerifyPro Suite\](https://chatterbox457.gumroad.com/l/nszjie) · [\Python Automation & Data QA Kit\](https://chatterbox457.gumroad.com/l/yuapxa)) or support on [Ko-fi](https://ko-fi.com/wugexu).

> **Open Agentic Web Challenge ($10,000) Submission** — A conforming **Worldwide Agentic Web MVP Profile 0.3** website with a portable 4-agent network, browser runtime, live DOM tools, BYOK inference, and cross-site RPC trust boundaries.

## Live Public Agentic Website
- **Website**: https://wuge-xu.github.io/open-agentic-desk/
- **Machine-Readable Manifest**: https://wuge-xu.github.io/open-agentic-desk/agent-manifest.json
- **Resolved Agent Network Graph**: https://wuge-xu.github.io/open-agentic-desk/networks/research_desk.json
- **Browser Runtime Module**: https://wuge-xu.github.io/open-agentic-desk/runtime.mjs

## Conformance Checklist (MVP Profile 0.3)
- [x] Public, CORS-accessible `agent-manifest.json` declaring site networks, front agent, runtime, inference policy, `peer_links`, and `peer_policy`.
- [x] Data-only resolved multi-agent graph (`networks/research_desk.json`) with 4 cooperating agents (`concierge_front`, `planner_agent`, `dom_inspector_agent`, `critic_verifier_agent`) and explicit `max_hops` limits.
- [x] Portable browser `runtime.mjs` with zero server-side agent runtime dependency.
- [x] Interactive UI + BYOK OpenAI-compatible LLM configuration (`deepseek-chat`, etc.) with deterministic local fallback.
- [x] Trust boundary enforcement: `filterPrivateContext()` strips credentials before peer calls/traces, `isOriginAllowed()` enforces `peer_policy.allowed_origins` for both linked-site fetching and `postMessage` RPC (`window.OpenAgenticWeb`).

## Run Automated Tests
```bash
npm test
```
