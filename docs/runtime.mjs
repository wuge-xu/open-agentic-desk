/**
 * OpenAgentic Desk — Worldwide Agentic Web MVP 0.3 Browser Runtime.
 * Portable ES module: runs in both browser and Node.js unit tests.
 */

export const SENSITIVE_KEY_PATTERN = /(api[_-]?key|token|secret|password|authorization|cookie)/i;

export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["Manifest must be a JSON object"] };
  }
  if (!manifest.spec_profile) errors.push("Missing spec_profile");
  if (!manifest.runtime) errors.push("Missing runtime path");
  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push("Manifest must declare at least one network");
  } else {
    for (const net of manifest.networks) {
      if (!net.id || !net.front_agent || !net.definition_url) {
        errors.push(`Network entry missing id/front_agent/definition_url: ${JSON.stringify(net)}`);
      }
    }
  }
  if (!manifest.peer_policy || typeof manifest.peer_policy !== "object") {
    errors.push("Missing peer_policy trust boundary metadata");
  }
  return { valid: errors.length === 0, errors };
}

export function validateNetworkGraph(network) {
  const errors = [];
  if (!network || typeof network !== "object") {
    return { valid: false, errors: ["Network definition must be an object"] };
  }
  const agents = Array.isArray(network.agents) ? network.agents : [];
  const names = new Set(agents.map((a) => a.name));
  if (!network.front_agent || !names.has(network.front_agent)) {
    errors.push(`Front agent '${network.front_agent}' not found in agents list`);
  }
  const maxHops = Number(network.execution_limits?.max_hops || 0);
  if (maxHops < 1 || maxHops > 20) {
    errors.push("execution_limits.max_hops must be between 1 and 20");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Strips private credentials/tokens before any cross-origin peer call or trace log.
 */
export function filterPrivateContext(context, extraKeys = []) {
  if (!context || typeof context !== "object") return {};
  const blocked = new Set(extraKeys.map((k) => String(k).toLowerCase()));
  const sanitizeVal = (val) => {
    if (Array.isArray(val)) return val.map(sanitizeVal);
    if (val && typeof val === "object") return filterPrivateContext(val, extraKeys);
    if (typeof val === "string" && /(sk-[a-zA-Z0-9]{12,}|AIza[0-9A-Za-z_-]{20,})/.test(val)) {
      return "[REDACTED]";
    }
    return val;
  };
  const clean = {};
  for (const [k, v] of Object.entries(context)) {
    if (blocked.has(k.toLowerCase()) || SENSITIVE_KEY_PATTERN.test(k)) {
      continue;
    }
    clean[k] = sanitizeVal(v);
  }
  return clean;
}

export function isOriginAllowed(targetUrl, peerPolicy, currentOrigin = "") {
  try {
    const parsed = new URL(targetUrl, currentOrigin || "https://wuge-xu.github.io");
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const origin = parsed.origin;
    if (currentOrigin && origin === currentOrigin) return true;
    const allowed = Array.isArray(peerPolicy?.allowed_origins) ? peerPolicy.allowed_origins : [];
    return allowed.some((entry) => {
      try {
        const allowUrl = new URL(entry);
        if (allowUrl.hostname === "localhost" || allowUrl.hostname === "127.0.0.1") {
          return parsed.protocol === allowUrl.protocol && parsed.hostname === allowUrl.hostname;
        }
        return origin === allowUrl.origin;
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

export class AgenticWebRuntime {
  constructor({ manifest, network, domAdapter = null, llmClient = null }) {
    const mCheck = validateManifest(manifest);
    if (!mCheck.valid) throw new Error(`Invalid manifest: ${mCheck.errors.join("; ")}`);
    const nCheck = validateNetworkGraph(network);
    if (!nCheck.valid) throw new Error(`Invalid network: ${nCheck.errors.join("; ")}`);

    this.manifest = manifest;
    this.network = network;
    this.domAdapter = domAdapter || {
      readState: () => ({ title: "Headless Test Page", noteCount: 0, notes: [] }),
      writeNote: (note) => ({ ok: true, note }),
    };
    this.llmClient = llmClient;
    this.agentsByName = new Map(network.agents.map((a) => [a.name, a]));
  }

  async invoke(userPrompt, rawContext = {}) {
    const t0 = Date.now();
    const safeContext = filterPrivateContext(
      rawContext,
      this.manifest.peer_policy?.strip_private_context || []
    );
    const maxHops = Number(this.network.execution_limits?.max_hops || 6);
    const trace = [];
    let hops = 0;

    const recordHop = (agent, action, output) => {
      hops += 1;
      if (hops > maxHops) throw new Error(`Execution aborted: exceeded max_hops (${maxHops})`);
      trace.push({ hop: hops, agent, action, output, tsOffsetMs: Date.now() - t0 });
    };

    const promptText = String(userPrompt || "").trim();
    const lower = promptText.toLowerCase();

    // Hop 1: Front Concierge classifies intent
    const intent = lower.includes("audit") || lower.includes("manifest")
      ? "conformance_audit"
      : lower.includes("write") || lower.includes("note") || lower.includes("brief") || lower.includes("draft")
      ? "dom_write_brief"
      : "general_research";
    recordHop("concierge_front", "classify_intent", { intent, sanitizedContextKeys: Object.keys(safeContext) });

    // Hop 2: Planner decomposes steps
    const plan =
      intent === "conformance_audit"
        ? ["Validate agent-manifest.json schema", "Inspect peer_policy trust boundaries", "Verify live DOM readiness"]
        : intent === "dom_write_brief"
        ? ["Read current workspace notes", "Synthesize structured action brief", "Write deliverable to live page DOM"]
        : ["Inspect live page state", "Synthesize multi-agent answer", "Verify zero credential leakage"];
    recordHop("planner_agent", "build_plan", { steps: plan });

    // Hop 3: DOM Inspector executes host website tools
    const domState = this.domAdapter.readState();
    let domWriteResult = null;
    if (intent === "dom_write_brief") {
      const noteText = `[Agent Brief] ${promptText.slice(0, 120)} — Steps: ${plan.join(" -> ")}`;
      domWriteResult = this.domAdapter.writeNote(noteText);
    }
    recordHop("dom_inspector_agent", domWriteResult ? "dom_read_and_write" : "dom_read_state", {
      pageTitle: domState.title,
      existingNotes: domState.noteCount,
      wroteNote: Boolean(domWriteResult),
    });

    // Optional BYOK LLM synthesis if configured
    let answer = "";
    let inferenceMode = "deterministic_local";
    if (this.llmClient) {
      try {
        answer = await this.llmClient({
          prompt: promptText,
          intent,
          plan,
          domState,
          manifestProfile: this.manifest.spec_profile,
        });
        inferenceMode = "byok_llm";
      } catch (err) {
        answer = `BYOK LLM call failed (${err.message}); fell back to deterministic agent network synthesis.`;
      }
    }

    if (!answer) {
      if (intent === "conformance_audit") {
        answer = `Conformance Audit PASSED (${this.manifest.spec_profile}). Published 1 portable network (${this.network.network_id}) with ${this.network.agents.length} agents, max_hops=${maxHops}, user-consent peer loading=${this.manifest.peer_policy.require_user_consent}, and private-context key stripping active.`;
      } else if (intent === "dom_write_brief") {
        answer = `Planner & DOM Inspector executed your request and wrote a new structured brief directly into the host page workspace (total notes now: ${domState.noteCount + 1}).`;
      } else {
        answer = `OpenAgentic Desk (${this.network.agents.length} cooperating browser agents) processed "${promptText}" against host page "${domState.title}". Suggested next steps: ${plan.join("; ")}.`;
      }
    }

    // Hop 4: Critic verifies safety & zero secret leak
    const leakDetected = /(sk-[a-zA-Z0-9]{12,}|AIza[0-9A-Za-z_-]{20,})/.test(answer);
    recordHop("critic_verifier_agent", "verify_trust_boundary", {
      passed: !leakDetected,
      inferenceMode,
      hopsUsed: hops + 1,
    });

    return {
      ok: !leakDetected,
      networkId: this.network.network_id,
      specProfile: this.manifest.spec_profile,
      inferenceMode,
      answer: leakDetected ? "[REDACTED by critic_verifier_agent: potential credential detected]" : answer,
      plan,
      domWriteResult,
      trace,
      elapsedMs: Date.now() - t0,
    };
  }
}
