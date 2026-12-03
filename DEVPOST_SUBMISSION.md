# Devpost Submission Copy — Open Agentic Web Challenge ($10,000)

## Project Name
**OpenAgentic Desk**

## Tagline
A Worldwide Agentic Web MVP 0.3 conforming website running a 4-agent browser network with live DOM tools, BYOK inference, and strict peer-origin trust boundaries.

## Public Links
- **Public Open Agentic Website**: `https://wuge-xu.github.io/open-agentic-desk/`
- **Conforming Agent Manifest (`.json`)**: `https://wuge-xu.github.io/open-agentic-desk/agent-manifest.json`
- **Resolved Agent Network (`.json`)**: `https://wuge-xu.github.io/open-agentic-desk/networks/research_desk.json`
- **Browser Runtime (`runtime.mjs`)**: `https://wuge-xu.github.io/open-agentic-desk/runtime.mjs`
- **GitHub Repository**: `https://github.com/wuge-xu/open-agentic-desk`
- **Built With**: `worldwide-agentic-web`, `javascript`, `json-schema`, `html5`, `css3`, `deepseek-api`, `node-test`

## Features & Functionality
- **Data-Only Portable Agent Graph**: Publishes `agent-manifest.json` and `networks/research_desk.json` over static HTTPS/CORS so any conforming browser runtime can discover and execute the 4-agent network (`concierge_front`, `planner_agent`, `dom_inspector_agent`, `critic_verifier_agent`).
- **Browser Runtime & Live DOM Interaction**: Runs 100% in the browser (`docs/runtime.mjs`), letting the agent network read host page state, write structured briefs directly into the live DOM workspace, and display hop-by-hop execution traces.
- **Pluggable BYOK Inference + Trust Boundary**: Supports optional visitor-provided OpenAI-compatible LLM keys while strictly stripping private credentials (`filterPrivateContext`) and enforcing `peer_policy.allowed_origins` on both linked peer inspection and `postMessage` cross-site RPC (`window.OpenAgenticWeb`).
