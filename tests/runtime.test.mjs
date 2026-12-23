import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  validateManifest,
  validateNetworkGraph,
  filterPrivateContext,
  isOriginAllowed,
  ResearchDeskStore,
  AgenticWebRuntime,
} from "../docs/runtime.mjs";
import { App } from "../docs/app.js";
import { registerActions } from "../docs/site-actions.js";
import { AssistantMount } from "../docs/site.js";

const docsDir = path.resolve(import.meta.dirname, "../docs");
const manifest = JSON.parse(fs.readFileSync(path.join(docsDir, "agent-manifest.json"), "utf-8"));
const network = JSON.parse(fs.readFileSync(path.join(docsDir, "research_desk.network.json"), "utf-8"));
const legacyNetwork = JSON.parse(fs.readFileSync(path.join(docsDir, "networks/research_desk.json"), "utf-8"));

test("agent-manifest.json and research_desk.network.json pass Open Agentic Web schema validation", () => {
  const m = validateManifest(manifest);
  assert.equal(m.valid, true, m.errors.join("; "));
  assert.equal(manifest.networks[0].name, "research_desk");
  assert.equal(manifest.networks[0].front_man, "concierge_front");
  assert.equal(manifest.networks[0].hocon, "./research_desk.network.json");

  const n = validateNetworkGraph(network, manifest.networks[0].front_man);
  assert.equal(n.valid, true, n.errors.join("; "));
  assert.equal(n.agentCount, 4);
  assert.deepEqual(n.agentNames, [
    "concierge_front",
    "planner_agent",
    "dom_inspector_agent",
    "critic_verifier_agent",
  ]);
  assert.deepEqual(legacyNetwork, network, "legacy networks/research_desk.json stays mirrored to research_desk.network.json");
});

test("filterPrivateContext strips API keys, tokens, and nested secrets", () => {
  const cleaned = filterPrivateContext({
    topic: "agentic web",
    apiKey: "dummy-fixture-key-value",
    nested: { authorization: "Bearer dummy-fixture", safeFlag: true },
  });
  assert.equal(cleaned.topic, "agentic web");
  assert.equal("apiKey" in cleaned, false);
  assert.equal("authorization" in cleaned.nested, false);
  assert.equal(cleaned.nested.safeFlag, true);
});

test("peer_policy and allowed_peers enforce origin allowlists and block spoofing", () => {
  const closedManifest = {
    allowed_peers: ["https://wuge-xu.github.io"],
    peer_policy: { mode: "closed", deny_origins: [] },
  };
  assert.equal(isOriginAllowed("https://wuge-xu.github.io/peer/agent-manifest.json", closedManifest), true);
  assert.equal(isOriginAllowed("https://wuge-xu.github.io.evil.com/agent-manifest.json", closedManifest), false);
  assert.equal(isOriginAllowed("https://evil.example.com/agent-manifest.json", closedManifest), false);

  // Published manifest has closed mode and empty allowed_peers: blocks external origins, allows same-origin
  assert.equal(isOriginAllowed("https://evil.example.com/agent-manifest.json", manifest, "https://wuge-xu.github.io"), false);
  assert.equal(isOriginAllowed("./agent-manifest.json", manifest, "https://wuge-xu.github.io"), true);
});

test("ResearchDeskStore executes real workbench operations, SHA-256 finalization, and version guards", async () => {
  const store = new ResearchDeskStore({ manifest, network });
  const initial = store.getState();
  assert.equal(initial.stateVersion, 1);
  assert.equal(initial.noteCount, 2);
  assert.equal(initial.planStepCount, 3);

  const search = store.searchNotes({ category: "audit" });
  assert.equal(search.ok, true);
  assert.equal(search.matchCount, 1);

  const noteRes = store.writeNote({
    title: "CORS Header Check",
    body: "GitHub Pages serves Access-Control-Allow-Origin: * on agent-manifest.json.",
    category: "finding",
    tags: ["cors", "pages"],
  });
  assert.equal(noteRes.ok, true);
  assert.equal(noteRes.stateVersion, 2);

  // Refuses secret-looking values inside notes
  const syntheticFixture = ["sk", "fixture000000000000"].join("-");
  const badNote = store.writeNote({
    title: "Accidental secret",
    body: `Never store ${syntheticFixture} in notes`,
  });
  assert.equal(badNote.ok, false);

  const planRes = store.addPlanStep({ phase: "Release", title: "Verify live GitHub Pages deployment" });
  assert.equal(planRes.ok, true);
  assert.equal(planRes.stateVersion, 3);

  // Version mismatch refused
  const staleLock = await store.finalizeBrief({
    briefTitle: "Stale Brief",
    authorHandle: "wuge-xu",
    stateVersion: 1,
  });
  assert.equal(staleLock.ok, false);

  // Valid lock computes 64-char hex SHA-256 and writes sly_data.brief_digest
  const locked = await store.finalizeBrief({
    briefTitle: "Conformance Release Brief",
    authorHandle: "wuge-xu",
    stateVersion: 3,
  });
  assert.equal(locked.ok, true);
  assert.match(locked.brief.sha256, /^[0-9a-f]{64}$/);
  assert.equal(locked.sly_data.brief_digest, locked.brief.sha256.slice(0, 16));
  assert.equal(locked.stateVersion, 4);

  // Reset clears drafts while preserving finalized briefs
  const reset = store.resetWorkspace({ reason: "Start fresh sprint", stateVersion: 4 });
  assert.equal(reset.ok, true);
  assert.equal(reset.clearedNotes, 3);
  assert.equal(reset.clearedPlanSteps, 4);
  assert.equal(reset.preservedFinalizedBriefs, 1);
  assert.equal(store.getState().finalizedBriefCount, 1);
});

test("site-actions.js registers every manifest agentTool and site.js validates irreversible dialogs", () => {
  const registered = new Map();
  registerActions({
    register(def) {
      registered.set(def.name, def);
    },
  });

  for (const name of manifest.actions.agentTools) {
    assert.equal(registered.has(name), true, `Missing action registration for '${name}'`);
  }
  assert.equal(registered.get("finalize_brief").effect, "irreversible");
  assert.equal(registered.get("reset_workspace").effect, "irreversible");

  App.page.store.setArtifacts(manifest, network);
  const currentVersion = App.page.getState().stateVersion;
  const dialog = AssistantMount.dialogContent({
    action: "finalize_brief",
    origin: "https://wuge-xu.github.io",
    effect: "irreversible",
    arguments: { briefTitle: "Test Brief", authorHandle: "wuge-xu", stateVersion: currentVersion },
  });
  assert.equal(dialog.refusal, undefined);
  assert.equal(dialog.details["Brief Title"], "Test Brief");
  assert.equal(dialog.details["Workspace Version"], `v${currentVersion}`);

  const refusedDialog = AssistantMount.dialogContent({
    action: "finalize_brief",
    origin: "https://wuge-xu.github.io",
    effect: "irreversible",
    arguments: { briefTitle: "Test Brief", authorHandle: "wuge-xu", stateVersion: currentVersion + 99 },
  });
  assert.equal(typeof refusedDialog.refusal, "string");
});

test("AgenticWebRuntime runs 4-hop multi-agent flow and mutates host workspace", async () => {
  const notes = [];
  const rt = new AgenticWebRuntime({
    manifest,
    network,
    domAdapter: {
      readState: () => ({ title: "OpenAgentic Desk", noteCount: notes.length, notes }),
      writeNote: (note) => {
        notes.push(note);
        return { ok: true, note };
      },
    },
  });

  const res = await rt.invoke("Write a launch brief for Open Agentic Web", {
    apiKey: "dummy-stripped-key",
    role: "judge",
  });
  assert.equal(res.ok, true);
  assert.equal(res.trace.length, 4);
  assert.equal(notes.length, 1);
  assert.deepEqual(res.trace[0].output.sanitizedContextKeys, ["role"]);
});
