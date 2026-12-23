/**
 * OpenAgentic Desk — Host Page Controller (exports App.page for site-actions.js and site.js).
 * Shares a single ResearchDeskStore instance across manual UI controls, website_* agent tools,
 * and window.OpenAgenticWeb / postMessage RPC.
 */
import {
  AgenticWebRuntime,
  NOTE_CATEGORIES,
  ResearchDeskStore,
  computeCanonicalSha256,
  filterPrivateContext,
  isOriginAllowed,
  validateManifest,
} from "./runtime.mjs";

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class DeskPage {
  constructor() {
    this.store = new ResearchDeskStore({ siteName: "OpenAgentic Desk" });
    this.manifest = null;
    this.network = null;
    this.localRuntime = null;
    this.filterQuery = "";
    this.filterCategory = "";
    this.lastAuditSummary = null;
    this.cryptoReady = Boolean(globalThis.crypto?.subtle);
  }

  async init() {
    this.bindEvents();
    this.renderAll();

    try {
      const [mResp, nResp] = await Promise.all([
        fetch("./agent-manifest.json", { cache: "no-store" }),
        fetch("./research_desk.network.json", { cache: "no-store" }),
      ]);
      if (!mResp.ok || !nResp.ok) {
        throw new Error(`Artifact load error (manifest=${mResp.status}, network=${nResp.status})`);
      }
      const [manifest, network] = await Promise.all([mResp.json(), nResp.json()]);
      this.manifest = manifest;
      this.network = network;
      this.store.setArtifacts(manifest, network);

      this.localRuntime = new AgenticWebRuntime({
        manifest,
        network,
        store: this.store,
        domAdapter: {
          readState: () => {
            const s = this.store.getState();
            return { title: document.title, noteCount: s.noteCount, notes: s.notes };
          },
          writeNote: (noteInput) => {
            const res =
              typeof noteInput === "string"
                ? this.writeNote({ title: "Agent Brief", body: noteInput, category: "brief", author: "rpc-agent" })
                : this.writeNote(noteInput);
            return res;
          },
        },
      });

      this.exposeCrossSiteHandle();
      this.lastAuditSummary = this.store.auditConformance();
      this.renderAll();
    } catch (err) {
      const badge = document.getElementById("runtimeBadge");
      if (badge) badge.textContent = `Artifact load warning: ${err.message}`;
    }
  }

  exposeCrossSiteHandle() {
    if (typeof window === "undefined" || !this.manifest || !this.localRuntime) return;
    window.OpenAgenticWeb = {
      manifestUrl: new URL("./agent-manifest.json", window.location.href).href,
      manifest: this.manifest,
      invoke: (prompt, context = {}) => this.localRuntime.invoke(prompt, context),
      getState: () => this.getState(),
    };

    window.addEventListener("message", async (event) => {
      if (!event.data || event.data.type !== "OPEN_AGENTIC_INVOKE") return;
      if (!isOriginAllowed(event.origin, this.manifest, window.location.origin)) {
        event.source?.postMessage(
          {
            type: "OPEN_AGENTIC_RESULT",
            requestId: event.data.requestId,
            ok: false,
            error: "Origin blocked by closed peer_policy / allowed_peers",
          },
          event.origin
        );
        return;
      }
      const res = await this.localRuntime.invoke(event.data.prompt, event.data.context || {});
      event.source?.postMessage(
        { type: "OPEN_AGENTIC_RESULT", requestId: event.data.requestId, ...res },
        event.origin
      );
    });
  }

  // ---- Operations shared by manual UI and website_* site actions ----

  getState() {
    return this.store.getState({
      pageTitle: typeof document !== "undefined" ? document.title : "OpenAgentic Desk",
      webCryptoAvailable: this.cryptoReady,
      activeFilter: {
        query: this.filterQuery || null,
        category: this.filterCategory || null,
      },
      latestAuditOk: this.lastAuditSummary ? this.lastAuditSummary.ok : null,
    });
  }

  searchNotes(args = {}) {
    return this.store.searchNotes(args);
  }

  writeNote(args = {}) {
    const res = this.store.writeNote(args);
    if (res.ok) {
      this._clearFeedback("noteFeedback");
      this.renderAll();
    }
    return res;
  }

  addPlanStep(args = {}) {
    const res = this.store.addPlanStep(args);
    if (res.ok) {
      this._clearFeedback("planFeedback");
      this.renderAll();
    }
    return res;
  }

  togglePlanStep(stepId) {
    const res = this.store.togglePlanStep(stepId);
    if (res.ok) this.renderAll();
    return res;
  }

  auditConformance() {
    const audit = this.store.auditConformance();
    this.lastAuditSummary = audit;
    this.renderAuditPanel(audit);
    return audit;
  }

  verifyTrustBoundary({ sampleTopic = "agentic-web-audit", sampleSecretField = "demo-redacted-value", testUrl = "" } = {}) {
    const sampleContext = {
      researchTopic: String(sampleTopic || "agentic-web-audit").slice(0, 120),
      apiKey: String(sampleSecretField || "demo-redacted-value").slice(0, 120),
      authorization: "Bearer demo-token-placeholder",
      nested: {
        cookie: "session=demo-redacted",
        reviewerRole: "conformance-auditor",
      },
    };
    return this.store.verifyTrustBoundary({ sampleContext, testUrl });
  }

  checkFinalizeBrief(args = {}) {
    return this.store.checkFinalizeBrief(args);
  }

  async finalizeBrief(args = {}) {
    const res = await this.store.finalizeBrief(args);
    if (res.ok) {
      this._clearFeedback("briefFeedback");
      this.renderAll();
    }
    return res;
  }

  checkResetWorkspace(args = {}) {
    return this.store.checkResetWorkspace(args);
  }

  resetWorkspace(args = {}) {
    const res = this.store.resetWorkspace(args);
    if (res.ok) {
      this._clearFeedback("briefFeedback");
      this.renderAll();
    }
    return res;
  }

  // ---- Rendering ----

  _clearFeedback(id) {
    if (typeof document === "undefined") return;
    const el = document.getElementById(id);
    if (el) el.textContent = "";
  }

  _setFeedback(id, text, isError = false) {
    if (typeof document === "undefined") return;
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = text;
    el.className = isError ? "feedback error" : "feedback ok";
  }

  renderAll() {
    if (typeof document === "undefined") return;
    this.renderHeaderStats();
    this.renderNotes();
    this.renderPlanSteps();
    this.renderFinalizedBriefs();
    this.renderAuditPanel(this.lastAuditSummary || this.store.auditConformance());
  }

  renderHeaderStats() {
    const badge = document.getElementById("runtimeBadge");
    const verEl = document.getElementById("stateVersionBadge");
    const cryptoEl = document.getElementById("cryptoBadge");
    const statNotes = document.getElementById("statNotes");
    const statPlans = document.getElementById("statPlans");
    const statBriefs = document.getElementById("statBriefs");

    if (badge && this.manifest && this.network) {
      const audit = this.store.auditConformance();
      badge.textContent = `${audit.agentCount} Agents · ${audit.registeredActionCount} Website Tools (${audit.networkName})`;
    }
    if (verEl) verEl.textContent = `State v${this.store.stateVersion}`;
    if (cryptoEl) cryptoEl.textContent = this.cryptoReady ? "WebCrypto SHA-256 Active" : "WebCrypto Unavailable";
    if (statNotes) statNotes.textContent = String(this.store.notes.length);
    if (statPlans) statPlans.textContent = String(this.store.planSteps.length);
    if (statBriefs) statBriefs.textContent = String(this.store.finalizedBriefs.length);
  }

  renderNotes() {
    const container = document.getElementById("domNotes");
    if (!container) return;
    const search = this.store.searchNotes({
      query: this.filterQuery,
      category: this.filterCategory,
    });
    const list = search.ok ? search.notes : this.store.notes;
    if (list.length === 0) {
      container.innerHTML = `<div class="empty-state">No workspace notes match the current filter.</div>`;
      return;
    }
    container.innerHTML = list
      .map(
        (n) => `
      <article class="note-item" data-note-id="${esc(n.id)}">
        <div class="item-head">
          <strong>${esc(n.id)} · ${esc(n.title)}</strong>
          <span class="pill pill-${esc(n.category)}">${esc(n.category)}</span>
        </div>
        <p class="item-body">${esc(n.body)}</p>
        <div class="item-meta">
          <span>by ${esc(n.author)}</span>
          <span>${n.tags.length ? n.tags.map((t) => `#${esc(t)}`).join(" ") : "no tags"}</span>
        </div>
      </article>`
      )
      .join("");
  }

  renderPlanSteps() {
    const container = document.getElementById("planList");
    if (!container) return;
    if (this.store.planSteps.length === 0) {
      container.innerHTML = `<div class="empty-state">No active plan steps. Add one manually or ask planner_agent.</div>`;
      return;
    }
    container.innerHTML = this.store.planSteps
      .map(
        (s) => `
      <div class="plan-item" data-step-id="${esc(s.id)}">
        <div class="item-head">
          <span><strong>${esc(s.id)}</strong> [${esc(s.phase)}] ${esc(s.title)}</span>
          <button type="button" class="status-btn status-${esc(s.status)}" data-toggle-step="${esc(s.id)}">${esc(s.status)}</button>
        </div>
        <div class="item-meta"><span>owner: ${esc(s.owner)}</span></div>
      </div>`
      )
      .join("");
  }

  renderFinalizedBriefs() {
    const container = document.getElementById("briefLedger");
    if (!container) return;
    if (this.store.finalizedBriefs.length === 0) {
      container.innerHTML = `<div class="empty-state">No finalized briefs yet. Lock a snapshot below or ask critic_verifier_agent.</div>`;
      return;
    }
    container.innerHTML = this.store.finalizedBriefs
      .map(
        (b) => `
      <div class="brief-item">
        <div class="item-head">
          <strong>${esc(b.id)} · ${esc(b.briefTitle)}</strong>
          <span class="pill pill-audit">v${esc(b.stateVersion)} locked</span>
        </div>
        <div class="item-meta">
          <span>author: ${esc(b.authorHandle)}</span>
          <span>${esc(b.noteCount)} notes · ${esc(b.planStepCount)} steps</span>
        </div>
        <code class="sha-code">SHA-256: ${esc(b.sha256)}</code>
      </div>`
      )
      .join("");
  }

  renderAuditPanel(audit) {
    const el = document.getElementById("auditSummary");
    if (!el || !audit) return;
    if (!this.manifest) {
      el.innerHTML = `<div class="empty-state">Loading published manifest and network artifacts…</div>`;
      return;
    }
    el.innerHTML = `
      <dl class="audit-dl">
        <dt>Schema Status</dt><dd><strong class="${audit.ok ? "ok-text" : "err-text"}">${audit.ok ? "PASS" : "FAIL"}</strong></dd>
        <dt>Network &amp; Front Agent</dt><dd><code>${esc(audit.networkName)}</code> / <code>${esc(audit.frontMan)}</code></dd>
        <dt>Cooperating Agents (${audit.agentCount})</dt><dd>${audit.agentNames.map((n) => `<code>${esc(n)}</code>`).join(", ")}</dd>
        <dt>Website Tools (${audit.registeredActionCount})</dt><dd>${audit.agentTools.map((t) => `<code>website_${esc(t)}</code>`).join(", ")}</dd>
        <dt>Default / BYOK Router</dt><dd><code>${esc(audit.routerBaseUrl || "none")}</code> (mock=${esc(audit.mockMode)})</dd>
        <dt>Peer Policy</dt><dd><code>mode=${esc(audit.peerPolicyMode)}</code> · allowed_peers=${esc(audit.allowedPeersCount)}</dd>
      </dl>`;
  }

  // ---- Manual Event Handlers ----

  bindEvents() {
    if (typeof document === "undefined") return;

    document.getElementById("noteForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const titleEl = document.getElementById("noteTitle");
      const catEl = document.getElementById("noteCategory");
      const tagsEl = document.getElementById("noteTags");
      const bodyEl = document.getElementById("noteBody");
      const tags = (tagsEl?.value || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const res = this.writeNote({
        title: titleEl?.value || "",
        category: catEl?.value || "finding",
        tags,
        body: bodyEl?.value || "",
        author: "visitor-manual",
      });
      if (!res.ok) {
        this._setFeedback("noteFeedback", res.reason, true);
        return;
      }
      if (titleEl) titleEl.value = "";
      if (tagsEl) tagsEl.value = "";
      if (bodyEl) bodyEl.value = "";
      this._setFeedback("noteFeedback", `Added ${res.note.id} (State v${res.stateVersion}).`);
    });

    document.getElementById("filterQuery")?.addEventListener("input", (e) => {
      this.filterQuery = e.target.value;
      this.renderNotes();
    });

    document.getElementById("filterCategory")?.addEventListener("change", (e) => {
      this.filterCategory = e.target.value;
      this.renderNotes();
    });

    document.getElementById("planForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const phaseEl = document.getElementById("planPhase");
      const titleEl = document.getElementById("planTitle");
      const ownerEl = document.getElementById("planOwner");
      const res = this.addPlanStep({
        phase: phaseEl?.value || "Execution",
        title: titleEl?.value || "",
        owner: ownerEl?.value || "planner_agent",
      });
      if (!res.ok) {
        this._setFeedback("planFeedback", res.reason, true);
        return;
      }
      if (titleEl) titleEl.value = "";
      this._setFeedback("planFeedback", `Added ${res.step.id} (State v${res.stateVersion}).`);
    });

    document.getElementById("planList")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-toggle-step]");
      if (!btn) return;
      this.togglePlanStep(btn.getAttribute("data-toggle-step"));
    });

    document.getElementById("btnFinalizeBrief")?.addEventListener("click", async () => {
      const titleEl = document.getElementById("briefTitleInput");
      const authorEl = document.getElementById("briefAuthorInput");
      const args = {
        briefTitle: titleEl?.value || "",
        authorHandle: authorEl?.value || "",
        stateVersion: this.store.stateVersion,
      };
      const check = this.checkFinalizeBrief(args);
      if (!check.ok) {
        this._setFeedback("briefFeedback", check.reason, true);
        return;
      }
      const ok = window.confirm(
        `Finalize immutable brief "${check.briefTitle}" by ${check.authorHandle} covering ${check.noteCount} notes and ${check.planStepCount} plan steps (State v${check.stateVersion})?`
      );
      if (!ok) {
        this._setFeedback("briefFeedback", "Finalization cancelled by visitor.");
        return;
      }
      const res = await this.finalizeBrief(args);
      if (!res.ok) {
        this._setFeedback("briefFeedback", res.reason, true);
        return;
      }
      if (titleEl) titleEl.value = "";
      this._setFeedback("briefFeedback", `Locked ${res.brief.id} · SHA-256 ${res.brief.sha256.slice(0, 16)}…`);
    });

    document.getElementById("btnResetWorkspace")?.addEventListener("click", () => {
      const args = {
        reason: "Manual workspace reset requested by visitor",
        stateVersion: this.store.stateVersion,
      };
      const check = this.checkResetWorkspace(args);
      if (!check.ok) {
        this._setFeedback("briefFeedback", check.reason, true);
        return;
      }
      const ok = window.confirm(
        `Clear ${check.notesToClear} draft notes and ${check.planStepsToClear} plan steps? Finalized briefs (${check.preservedBriefs}) stay preserved.`
      );
      if (!ok) {
        this._setFeedback("briefFeedback", "Workspace reset cancelled.");
        return;
      }
      const res = this.resetWorkspace(args);
      this._setFeedback(
        "briefFeedback",
        res.ok
          ? `Cleared ${res.clearedNotes} notes and ${res.clearedPlanSteps} steps (State v${res.stateVersion}).`
          : res.reason,
        !res.ok
      );
    });

    document.getElementById("btnExportWorkspace")?.addEventListener("click", async () => {
      const out = document.getElementById("exportPreview");
      if (!out) return;
      const state = this.getState();
      const digest = this.cryptoReady ? await computeCanonicalSha256(state) : "unavailable";
      out.hidden = false;
      out.textContent = JSON.stringify({ canonicalSha256: digest, workspace: state }, null, 2);
    });

    document.getElementById("btnRunAudit")?.addEventListener("click", () => {
      const audit = this.auditConformance();
      this._setFeedback(
        "auditFeedback",
        audit.ok
          ? `Live audit passed (${audit.agentCount} agents, ${audit.registeredActionCount} website_* actions).`
          : `Audit found issues: ${[...audit.manifestErrors, ...audit.networkErrors].join("; ")}`,
        !audit.ok
      );
    });

    document.getElementById("btnTestRedaction")?.addEventListener("click", () => {
      const rawEl = document.getElementById("redactionInput");
      const outEl = document.getElementById("redactionOutput");
      if (!rawEl || !outEl) return;
      try {
        const parsed = JSON.parse(rawEl.value);
        const cleaned = filterPrivateContext(parsed);
        outEl.hidden = false;
        outEl.textContent = JSON.stringify(cleaned, null, 2);
      } catch (err) {
        outEl.hidden = false;
        outEl.textContent = `Invalid JSON input: ${err.message}`;
      }
    });

    document.getElementById("btnLoadPeer")?.addEventListener("click", async () => {
      const urlInput = document.getElementById("peerUrl");
      const peerStatus = document.getElementById("peerStatus");
      if (!urlInput || !peerStatus || !this.manifest) return;
      const target = urlInput.value.trim();
      if (!isOriginAllowed(target, this.manifest, window.location.origin)) {
        peerStatus.textContent = "Blocked by peer_policy (mode=closed; external origin not in allowed_peers).";
        peerStatus.className = "feedback error";
        return;
      }
      try {
        const resp = await fetch(target, { cache: "no-store" });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const peerManifest = await resp.json();
        const check = validateManifest(peerManifest);
        peerStatus.className = check.valid ? "feedback ok" : "feedback error";
        peerStatus.textContent = check.valid
          ? `Peer verified: ${peerManifest.brand || peerManifest.title || "Unnamed"} — ${peerManifest.networks.length} network(s) (${peerManifest.networks[0].name}).`
          : `Peer manifest invalid: ${check.errors.join("; ")}`;
      } catch (err) {
        peerStatus.className = "feedback error";
        peerStatus.textContent = `Could not load peer manifest: ${err.message}`;
      }
    });
  }
}

export class App {
  static page = new DeskPage();
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  void App.page.init();
}
