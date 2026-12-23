/**
 * OpenAgentic Desk — Core Portable Workbench & Conformance Library.
 * ES module usable in both the browser page, action bridge, and Node.js unit tests.
 */

export const SENSITIVE_KEY_PATTERN = /(api[_-]?key|token|secret|password|authorization|cookie)/i;
export const SECRET_VALUE_PATTERN =
  /(sk-[a-zA-Z0-9_-]{12,}|otk_[a-zA-Z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|hf_[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,})/;

export const DEFAULT_STRIP_KEYS = ["apiKey", "authorization", "cookie", "token", "secret", "password"];
export const NOTE_CATEGORIES = ["finding", "hypothesis", "brief", "audit"];
export const PLAN_STATUSES = ["pending", "in_progress", "done"];

/**
 * Validates an Open Agentic Web agent-manifest.json object against Stage 1 requirements
 * (name, front_man, hocon, router/peer metadata, and actions).
 */
export function validateManifest(manifest) {
  const errors = [];
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { valid: false, errors: ["Manifest must be a JSON object"] };
  }
  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push("Manifest must declare at least one network in networks[]");
  } else {
    const seen = new Set();
    for (const net of manifest.networks) {
      if (!net || typeof net !== "object") {
        errors.push("Network entry must be an object");
        continue;
      }
      if (typeof net.name !== "string" || !net.name.trim()) {
        errors.push("Network entry missing non-empty string 'name'");
      } else if (seen.has(net.name)) {
        errors.push(`Duplicate network name '${net.name}'`);
      } else {
        seen.add(net.name);
      }
      if (typeof net.front_man !== "string" || !net.front_man.trim()) {
        errors.push(`Network '${net.name || "?"}' missing non-empty string 'front_man'`);
      }
      if (typeof net.hocon !== "string" || !net.hocon.trim()) {
        errors.push(`Network '${net.name || "?"}' missing non-empty string 'hocon'`);
      }
    }
  }
  if (!manifest.llm_router || typeof manifest.llm_router !== "object") {
    errors.push("Missing llm_router metadata");
  } else if (!manifest.llm_router.base_url && !manifest.llm_router.byok_router) {
    errors.push("llm_router must declare base_url or byok_router");
  }
  if (!manifest.peer_policy && !Array.isArray(manifest.allowed_peers)) {
    errors.push("Missing peer_policy or allowed_peers trust boundary metadata");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Validates a resolved Neuro SAN agent network JSON document.
 */
export function validateNetworkGraph(network, expectedFrontMan = null) {
  const errors = [];
  if (!network || typeof network !== "object" || Array.isArray(network)) {
    return { valid: false, errors: ["Network definition must be an object"] };
  }
  const tools = Array.isArray(network.tools) ? network.tools : [];
  if (tools.length === 0) {
    return { valid: false, errors: ["Network must define a non-empty 'tools' array"] };
  }

  const names = new Set();
  const llmAgents = [];
  for (const item of tools) {
    if (!item || typeof item !== "object" || typeof item.name !== "string" || !item.name.trim()) {
      errors.push("Every entry in tools[] must have a unique non-empty 'name'");
      continue;
    }
    if (names.has(item.name)) {
      errors.push(`Duplicate tool/agent name '${item.name}'`);
    }
    names.add(item.name);

    const isToolboxOrCoded = Boolean(item.toolbox || item.class);
    if (!isToolboxOrCoded) {
      llmAgents.push(item);
    }

    // Check explicit sly_data allow rules (never true or "*")
    const allow = item.allow;
    if (allow && typeof allow === "object") {
      for (const dir of ["to_downstream", "to_upstream", "from_downstream"]) {
        const rule = allow[dir]?.sly_data;
        if (rule === undefined || rule === false) continue;
        if (rule === true) {
          errors.push(`${item.name}: allow.${dir}.sly_data cannot be true (must name fields explicitly)`);
        } else if (Array.isArray(rule)) {
          if (rule.includes("*")) {
            errors.push(`${item.name}: allow.${dir}.sly_data cannot contain wildcard '*'`);
          }
        } else if (rule && typeof rule === "object") {
          if (Object.hasOwn(rule, "*")) {
            errors.push(`${item.name}: allow.${dir}.sly_data cannot map wildcard '*'`);
          }
        } else {
          errors.push(`${item.name}: invalid allow.${dir}.sly_data rule`);
        }
      }
    }
  }

  if (llmAgents.length === 0) {
    errors.push("Network must contain at least one LLM agent (not only toolbox/coded tools)");
  }

  const agentsWithInstructions = llmAgents.filter(
    (a) => typeof a.instructions === "string" && a.instructions.trim().length > 0
  );
  if (agentsWithInstructions.length === 0) {
    errors.push("At least one agent must define non-empty 'instructions'");
  }

  if (expectedFrontMan) {
    const front = llmAgents.find((a) => a.name === expectedFrontMan);
    if (!front) {
      errors.push(`Front agent '${expectedFrontMan}' not found among network LLM agents`);
    }
  }

  const maxSteps = Number(network.max_steps ?? 12);
  if (!Number.isFinite(maxSteps) || maxSteps < 1 || maxSteps > 50) {
    errors.push("max_steps must be between 1 and 50");
  }

  // Verify internal tool references exist
  for (const agent of llmAgents) {
    const refs = Array.isArray(agent.tools) ? agent.tools : [];
    for (const ref of refs) {
      if (typeof ref === "string" && !/^https?:\/\//i.test(ref) && !ref.startsWith("/")) {
        if (!names.has(ref)) {
          errors.push(`${agent.name}: referenced tool '${ref}' is not defined in network tools[]`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    agentCount: llmAgents.length,
    toolboxCount: tools.length - llmAgents.length,
    agentNames: llmAgents.map((a) => a.name),
  };
}

/**
 * Strips private credentials/tokens before any cross-origin peer call or trace log.
 */
export function filterPrivateContext(context, extraKeys = DEFAULT_STRIP_KEYS) {
  if (!context || typeof context !== "object") return {};
  const blocked = new Set((extraKeys || []).map((k) => String(k).toLowerCase()));
  const sanitizeVal = (val) => {
    if (Array.isArray(val)) return val.map(sanitizeVal);
    if (val && typeof val === "object") return filterPrivateContext(val, extraKeys);
    if (typeof val === "string" && SECRET_VALUE_PATTERN.test(val)) {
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

/**
 * Checks whether a target URL's origin is allowed by top-level allowed_peers or peer_policy.
 * Supports both the standard Open Agentic Web manifest shape (allowed_peers + peer_policy)
 * and legacy peer_policy.allowed_origins arrays.
 */
export function isOriginAllowed(targetUrl, policyOrManifest, currentOrigin = "") {
  try {
    const parsed = new URL(targetUrl, currentOrigin || "https://wuge-xu.github.io");
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const origin = parsed.origin;

    const peerPolicy = policyOrManifest?.peer_policy || policyOrManifest || {};
    const denyOrigins = Array.isArray(peerPolicy?.deny_origins) ? peerPolicy.deny_origins : [];
    for (const denied of denyOrigins) {
      try {
        if (new URL(denied).origin === origin) return false;
      } catch {
        // ignore malformed deny entry
      }
    }

    if (currentOrigin && origin === currentOrigin) return true;
    if (peerPolicy?.mode === "open") return true;

    const allowed = [
      ...(Array.isArray(policyOrManifest?.allowed_peers) ? policyOrManifest.allowed_peers : []),
      ...(Array.isArray(peerPolicy?.allowed_origins) ? peerPolicy.allowed_origins : []),
    ];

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

/**
 * Canonical JSON serialization + SHA-256 hex digest using WebCrypto (browser & Node 22+).
 */
export function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
}

export async function computeCanonicalSha256(payload) {
  const text = typeof payload === "string" ? payload : canonicalJson(payload);
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Shared stateful research workspace store used by both manual page controls and website_* tools.
 * Every validation failure returns { ok: false, reason, field } without mutating state.
 */
export class ResearchDeskStore {
  constructor({ siteName = "OpenAgentic Desk", manifest = null, network = null } = {}) {
    this.siteName = siteName;
    this.manifest = manifest;
    this.network = network;
    this.stateVersion = 1;
    this._noteSeq = 2;
    this._planSeq = 3;
    this._briefSeq = 0;

    this.notes = [
      {
        id: "N-001",
        title: "Open Agentic Web Stage 1 Baseline",
        category: "audit",
        tags: ["conformance", "manifest", "neuro-san"],
        body: "Published agent-manifest.json with front_man, hocon, llm_router, closed peer_policy, and explicit website_* actions.",
        author: "workspace-init",
        createdAt: "2026-12-18T00:00:00Z",
      },
      {
        id: "N-002",
        title: "4-Agent Research Workbench Architecture",
        category: "finding",
        tags: ["multi-agent", "dom-tools", "trust-boundary"],
        body: "concierge_front coordinates planner_agent, dom_inspector_agent, and critic_verifier_agent over shared live workspace state.",
        author: "workspace-init",
        createdAt: "2026-12-18T00:05:00Z",
      },
    ];

    this.planSteps = [
      {
        id: "P-001",
        phase: "Discovery",
        title: "Verify agent-manifest.json and resolved Neuro SAN network schema",
        owner: "critic_verifier_agent",
        status: "done",
      },
      {
        id: "P-002",
        phase: "Execution",
        title: "Capture structured research notes and action plans in live DOM workspace",
        owner: "dom_inspector_agent",
        status: "in_progress",
      },
      {
        id: "P-003",
        phase: "Verification",
        title: "Finalize and SHA-256 stamp an immutable research brief after visitor confirmation",
        owner: "critic_verifier_agent",
        status: "pending",
      },
    ];

    this.finalizedBriefs = [];
  }

  setArtifacts(manifest, network) {
    this.manifest = manifest;
    this.network = network;
  }

  getState(extra = {}) {
    const netEntry = this.manifest?.networks?.[0] || null;
    return {
      siteName: this.siteName,
      stateVersion: this.stateVersion,
      networkName: netEntry?.name || "research_desk",
      frontMan: netEntry?.front_man || "concierge_front",
      noteCount: this.notes.length,
      planStepCount: this.planSteps.length,
      finalizedBriefCount: this.finalizedBriefs.length,
      categories: NOTE_CATEGORIES.slice(),
      notes: this.notes.map((n) => ({ ...n, tags: [...n.tags] })),
      planSteps: this.planSteps.map((p) => ({ ...p })),
      finalizedBriefs: this.finalizedBriefs.map((b) => ({ ...b })),
      artifacts: {
        manifest: "./agent-manifest.json",
        networkJson: "./research_desk.network.json",
        legacyNetworkJson: "./networks/research_desk.json",
        actionBridge: "./bridge/action-bridge.html",
        coreModule: "./runtime.mjs",
      },
      ...extra,
    };
  }

  searchNotes({ query = "", category = "", tag = "" } = {}) {
    const q = String(query || "").trim().toLowerCase();
    const cat = String(category || "").trim().toLowerCase();
    const t = String(tag || "").trim().toLowerCase();
    if (cat && !NOTE_CATEGORIES.includes(cat)) {
      return {
        ok: false,
        field: "category",
        reason: `Unknown category '${category}'. Allowed categories: ${NOTE_CATEGORIES.join(", ")}.`,
      };
    }
    const matches = this.notes.filter((note) => {
      if (cat && note.category !== cat) return false;
      if (t && !note.tags.some((nt) => nt.toLowerCase() === t)) return false;
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.body.toLowerCase().includes(q) ||
        note.tags.some((nt) => nt.toLowerCase().includes(q)) ||
        note.id.toLowerCase().includes(q)
      );
    });
    return {
      ok: true,
      query: q || null,
      category: cat || null,
      tag: t || null,
      matchCount: matches.length,
      totalNotes: this.notes.length,
      notes: matches.map((n) => ({ ...n, tags: [...n.tags] })),
    };
  }

  writeNote({ title, body, category = "finding", tags = [], author = "dom_inspector_agent" } = {}) {
    const cleanTitle = String(title || "").trim();
    const cleanBody = String(body || "").trim();
    const cleanCat = String(category || "finding").trim().toLowerCase();
    const cleanAuthor = String(author || "dom_inspector_agent").trim().slice(0, 60) || "dom_inspector_agent";

    if (!cleanTitle) {
      return { ok: false, field: "title", reason: "Note title is required." };
    }
    if (!cleanBody) {
      return { ok: false, field: "body", reason: "Note body is required." };
    }
    if (!NOTE_CATEGORIES.includes(cleanCat)) {
      return {
        ok: false,
        field: "category",
        reason: `Invalid category '${category}'. Use one of: ${NOTE_CATEGORIES.join(", ")}.`,
      };
    }
    if (SECRET_VALUE_PATTERN.test(cleanTitle) || SECRET_VALUE_PATTERN.test(cleanBody)) {
      return {
        ok: false,
        field: "body",
        reason: "Refused to store potential API key or secret token in a workspace note.",
      };
    }

    const cleanTags = Array.isArray(tags)
      ? [...new Set(tags.map((t) => String(t || "").trim().toLowerCase()).filter(Boolean))].slice(0, 8)
      : [];

    this._noteSeq += 1;
    const note = {
      id: `N-${String(this._noteSeq).padStart(3, "0")}`,
      title: cleanTitle.slice(0, 120),
      category: cleanCat,
      tags: cleanTags,
      body: cleanBody.slice(0, 1200),
      author: cleanAuthor,
      createdAt: new Date().toISOString(),
    };
    this.notes.push(note);
    this.stateVersion += 1;
    return {
      ok: true,
      note: { ...note, tags: [...note.tags] },
      noteCount: this.notes.length,
      stateVersion: this.stateVersion,
    };
  }

  addPlanStep({ phase = "Execution", title, owner = "planner_agent", status = "pending" } = {}) {
    const cleanPhase = String(phase || "Execution").trim().slice(0, 40) || "Execution";
    const cleanTitle = String(title || "").trim();
    const cleanOwner = String(owner || "planner_agent").trim().slice(0, 60) || "planner_agent";
    const cleanStatus = String(status || "pending").trim().toLowerCase();

    if (!cleanTitle) {
      return { ok: false, field: "title", reason: "Plan step title is required." };
    }
    if (!PLAN_STATUSES.includes(cleanStatus)) {
      return {
        ok: false,
        field: "status",
        reason: `Invalid status '${status}'. Use one of: ${PLAN_STATUSES.join(", ")}.`,
      };
    }

    this._planSeq += 1;
    const step = {
      id: `P-${String(this._planSeq).padStart(3, "0")}`,
      phase: cleanPhase,
      title: cleanTitle.slice(0, 160),
      owner: cleanOwner,
      status: cleanStatus,
    };
    this.planSteps.push(step);
    this.stateVersion += 1;
    return {
      ok: true,
      step: { ...step },
      planStepCount: this.planSteps.length,
      stateVersion: this.stateVersion,
    };
  }

  togglePlanStep(stepId) {
    const step = this.planSteps.find((s) => s.id === stepId);
    if (!step) return { ok: false, field: "stepId", reason: `Unknown plan step '${stepId}'.` };
    const idx = PLAN_STATUSES.indexOf(step.status);
    step.status = PLAN_STATUSES[(idx + 1) % PLAN_STATUSES.length];
    this.stateVersion += 1;
    return { ok: true, step: { ...step }, stateVersion: this.stateVersion };
  }

  auditConformance() {
    const mCheck = validateManifest(this.manifest);
    const frontMan = this.manifest?.networks?.[0]?.front_man || null;
    const nCheck = validateNetworkGraph(this.network, frontMan);
    const agentTools = Array.isArray(this.manifest?.actions?.agentTools)
      ? this.manifest.actions.agentTools
      : [];
    const peerMode = this.manifest?.peer_policy?.mode || "unset";
    const allowedPeers = Array.isArray(this.manifest?.allowed_peers) ? this.manifest.allowed_peers : [];
    const router = this.manifest?.llm_router || {};

    return {
      ok: mCheck.valid && nCheck.valid,
      manifestValid: mCheck.valid,
      manifestErrors: mCheck.errors,
      networkValid: nCheck.valid,
      networkErrors: nCheck.errors,
      networkName: this.manifest?.networks?.[0]?.name || null,
      frontMan,
      hoconPath: this.manifest?.networks?.[0]?.hocon || null,
      agentCount: nCheck.agentCount || 0,
      agentNames: nCheck.agentNames || [],
      registeredActionCount: agentTools.length,
      agentTools: [...agentTools],
      routerBaseUrl: router.base_url || null,
      byokRouter: router.byok_router || null,
      mockMode: Boolean(router.mock),
      peerPolicyMode: peerMode,
      allowedPeersCount: allowedPeers.length,
      stateVersion: this.stateVersion,
    };
  }

  verifyTrustBoundary({ sampleContext = null, testUrl = "" } = {}) {
    const inputContext =
      sampleContext && typeof sampleContext === "object"
        ? sampleContext
        : {
            researchTopic: "Open Agentic Web interoperability",
            apiKey: "demo-redacted-placeholder-field",
            authorization: "Bearer demo-placeholder",
            nested: { cookie: "session=redacted", reviewerRole: "auditor" },
          };
    const sanitizedContext = filterPrivateContext(inputContext, DEFAULT_STRIP_KEYS);
    const removedKeys = Object.keys(inputContext).filter((k) => !(k in sanitizedContext));

    let originCheck = null;
    if (testUrl) {
      const allowed = isOriginAllowed(testUrl, this.manifest || {});
      originCheck = {
        targetUrl: testUrl,
        allowed,
        policyMode: this.manifest?.peer_policy?.mode || "closed",
      };
    }

    return {
      ok: true,
      strippedTopLevelKeys: removedKeys,
      retainedTopLevelKeys: Object.keys(sanitizedContext),
      sanitizedContext,
      originCheck,
      peerPolicyMode: this.manifest?.peer_policy?.mode || "closed",
      allowedPeers: Array.isArray(this.manifest?.allowed_peers) ? [...this.manifest.allowed_peers] : [],
    };
  }

  checkFinalizeBrief({ briefTitle, authorHandle, stateVersion } = {}) {
    const cleanTitle = String(briefTitle || "").trim();
    const cleanAuthor = String(authorHandle || "").trim();
    const versionNum = Number(stateVersion);

    if (!cleanTitle) {
      return { ok: false, field: "briefTitle", reason: "A brief title is required to finalize a research brief." };
    }
    if (!cleanAuthor) {
      return { ok: false, field: "authorHandle", reason: "An author handle is required to stamp the brief." };
    }
    if (!Number.isInteger(versionNum) || versionNum !== this.stateVersion) {
      return {
        ok: false,
        field: "stateVersion",
        reason: `Workspace version mismatch (got ${stateVersion}, current is ${this.stateVersion}). Read website_get_desk_state first.`,
      };
    }
    if (this.notes.length === 0 && this.planSteps.length === 0) {
      return {
        ok: false,
        field: "notes",
        reason: "Cannot finalize an empty workspace. Add at least one note or plan step first.",
      };
    }
    return {
      ok: true,
      briefTitle: cleanTitle.slice(0, 120),
      authorHandle: cleanAuthor.slice(0, 60),
      stateVersion: this.stateVersion,
      noteCount: this.notes.length,
      planStepCount: this.planSteps.length,
    };
  }

  async finalizeBrief(args = {}) {
    const check = this.checkFinalizeBrief(args);
    if (!check.ok) return check;

    this._briefSeq += 1;
    const id = `B-${String(this._briefSeq).padStart(3, "0")}`;
    const finalizedAt = new Date().toISOString();
    const snapshot = {
      id,
      briefTitle: check.briefTitle,
      authorHandle: check.authorHandle,
      stateVersion: check.stateVersion,
      noteCount: this.notes.length,
      planStepCount: this.planSteps.length,
      noteIds: this.notes.map((n) => n.id),
      planStepIds: this.planSteps.map((p) => p.id),
    };
    const sha256 = await computeCanonicalSha256(snapshot);
    const record = {
      ...snapshot,
      sha256,
      finalizedAt,
    };
    this.finalizedBriefs.push(record);
    this.stateVersion += 1;
    return {
      ok: true,
      brief: { ...record },
      finalizedBriefCount: this.finalizedBriefs.length,
      stateVersion: this.stateVersion,
      sly_data: {
        brief_digest: sha256.slice(0, 16),
      },
    };
  }

  checkResetWorkspace({ reason, stateVersion } = {}) {
    const cleanReason = String(reason || "").trim();
    const versionNum = Number(stateVersion);
    if (!cleanReason) {
      return { ok: false, field: "reason", reason: "A short reason is required before resetting draft workspace items." };
    }
    if (!Number.isInteger(versionNum) || versionNum !== this.stateVersion) {
      return {
        ok: false,
        field: "stateVersion",
        reason: `Workspace version mismatch (got ${stateVersion}, current is ${this.stateVersion}). Read website_get_desk_state first.`,
      };
    }
    return {
      ok: true,
      reason: cleanReason.slice(0, 200),
      stateVersion: this.stateVersion,
      notesToClear: this.notes.length,
      planStepsToClear: this.planSteps.length,
      preservedBriefs: this.finalizedBriefs.length,
    };
  }

  resetWorkspace(args = {}) {
    const check = this.checkResetWorkspace(args);
    if (!check.ok) return check;

    const clearedNotes = this.notes.length;
    const clearedPlanSteps = this.planSteps.length;
    this.notes = [];
    this.planSteps = [];
    this.stateVersion += 1;
    return {
      ok: true,
      reason: check.reason,
      clearedNotes,
      clearedPlanSteps,
      preservedFinalizedBriefs: this.finalizedBriefs.length,
      stateVersion: this.stateVersion,
    };
  }
}

/**
 * Lightweight local deterministic workbench runner (zero API key) preserving the
 * programmatic window.OpenAgenticWeb / Node.js test interface alongside the official
 * Cognizant reference browser runtime.
 */
export class AgenticWebRuntime {
  constructor({ manifest, network, store = null, domAdapter = null, llmClient = null }) {
    const mCheck = validateManifest(manifest);
    if (!mCheck.valid) throw new Error(`Invalid manifest: ${mCheck.errors.join("; ")}`);
    const frontMan = manifest.networks[0].front_man;
    const nCheck = validateNetworkGraph(network, frontMan);
    if (!nCheck.valid) throw new Error(`Invalid network: ${nCheck.errors.join("; ")}`);

    this.manifest = manifest;
    this.network = network;
    this.store = store || new ResearchDeskStore({ manifest, network });
    this.domAdapter = domAdapter || {
      readState: () => {
        const s = this.store.getState();
        return { title: s.siteName, noteCount: s.noteCount, notes: s.notes };
      },
      writeNote: (noteText) => {
        if (typeof noteText === "string") {
          return this.store.writeNote({ title: "Agent Brief", body: noteText, category: "brief" });
        }
        return this.store.writeNote(noteText);
      },
    };
    this.llmClient = llmClient;
  }

  async invoke(userPrompt, rawContext = {}) {
    const t0 = Date.now();
    const safeContext = filterPrivateContext(rawContext, DEFAULT_STRIP_KEYS);
    const maxSteps = Number(this.network.max_steps || 12);
    const trace = [];
    let hops = 0;

    const recordHop = (agent, action, output) => {
      hops += 1;
      if (hops > maxSteps) throw new Error(`Execution aborted: exceeded max_steps (${maxSteps})`);
      trace.push({ hop: hops, agent, action, output, tsOffsetMs: Date.now() - t0 });
    };

    const promptText = String(userPrompt || "").trim();
    const lower = promptText.toLowerCase();

    const intent =
      lower.includes("audit") || lower.includes("manifest") || lower.includes("trust")
        ? "conformance_audit"
        : lower.includes("write") || lower.includes("note") || lower.includes("brief") || lower.includes("draft")
        ? "dom_write_brief"
        : "general_research";

    recordHop("concierge_front", "classify_intent", {
      intent,
      sanitizedContextKeys: Object.keys(safeContext),
    });

    const plan =
      intent === "conformance_audit"
        ? [
            "Validate agent-manifest.json (name, front_man, hocon, llm_router, peer_policy)",
            "Validate Neuro SAN tools[] graph and explicit sly_data allow rules",
            "Verify private-context redaction and origin allowlist",
          ]
        : intent === "dom_write_brief"
        ? [
            "Read current workspace state and notes",
            "Synthesize structured research brief",
            "Write deliverable note to live host DOM workspace",
          ]
        : [
            "Inspect live workspace state and plan steps",
            "Synthesize concise research summary",
            "Verify zero credential leakage",
          ];
    recordHop("planner_agent", "build_plan", { steps: plan });

    const domState = this.domAdapter.readState();
    let domWriteResult = null;
    if (intent === "dom_write_brief") {
      const noteText = `[Agent Brief] ${promptText.slice(0, 120)} — Steps: ${plan.join(" -> ")}`;
      domWriteResult = this.domAdapter.writeNote(noteText);
    }
    recordHop("dom_inspector_agent", domWriteResult ? "dom_read_and_write" : "dom_read_state", {
      pageTitle: domState.title,
      existingNotes: domState.noteCount,
      wroteNote: Boolean(domWriteResult?.ok),
    });

    let answer = "";
    let inferenceMode = "deterministic_local";
    if (this.llmClient) {
      try {
        answer = await this.llmClient({
          prompt: promptText,
          intent,
          plan,
          domState,
        });
        inferenceMode = "byok_llm";
      } catch (err) {
        answer = `BYOK LLM call failed (${err.message}); fell back to local deterministic workbench preview.`;
      }
    }

    if (!answer) {
      const audit = this.store.auditConformance();
      if (intent === "conformance_audit") {
        answer = `Conformance Audit ${audit.ok ? "PASSED" : "FAILED"}: network '${audit.networkName}' (front_man=${audit.frontMan}, ${audit.agentCount} agents, ${audit.registeredActionCount} website_* actions, peer_policy=${audit.peerPolicyMode}). Private-context stripping active.`;
      } else if (intent === "dom_write_brief") {
        answer = `Planner & DOM Inspector wrote a structured brief into the live workspace (notes now: ${domState.noteCount + (domWriteResult?.ok ? 1 : 0)}).`;
      } else {
        answer = `OpenAgentic Desk (${audit.agentCount} cooperating agents) inspected "${domState.title}" (${domState.noteCount} notes). Recommended next steps: ${plan.join("; ")}.`;
      }
    }

    const leakDetected = SECRET_VALUE_PATTERN.test(answer);
    recordHop("critic_verifier_agent", "verify_trust_boundary", {
      passed: !leakDetected,
      inferenceMode,
      hopsUsed: hops + 1,
    });

    return {
      ok: !leakDetected,
      networkName: this.manifest.networks[0].name,
      inferenceMode,
      answer: leakDetected ? "[REDACTED by critic_verifier_agent: potential credential detected]" : answer,
      plan,
      domWriteResult,
      trace,
      elapsedMs: Date.now() - t0,
    };
  }
}
