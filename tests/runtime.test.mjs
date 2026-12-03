import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  validateManifest,
  validateNetworkGraph,
  filterPrivateContext,
  isOriginAllowed,
  AgenticWebRuntime,
} from "../docs/runtime.mjs";

const docsDir = path.resolve(import.meta.dirname, "../docs");
const manifest = JSON.parse(fs.readFileSync(path.join(docsDir, "agent-manifest.json"), "utf-8"));
const network = JSON.parse(fs.readFileSync(path.join(docsDir, "networks/research_desk.json"), "utf-8"));

test("agent-manifest.json and research_desk.json pass MVP 0.3 schema validation", () => {
  const m = validateManifest(manifest);
  assert.equal(m.valid, true, m.errors.join("; "));
  const n = validateNetworkGraph(network);
  assert.equal(n.valid, true, n.errors.join("; "));
});

test("filterPrivateContext strips API keys, tokens, and nested secrets", () => {
  const cleaned = filterPrivateContext(
    {
      topic: "agentic web",
      apiKey: "dummy-fixture-key-value",
      nested: { authorization: "Bearer dummy-fixture", safeFlag: true },
    },
    manifest.peer_policy.strip_private_context
  );
  assert.equal(cleaned.topic, "agentic web");
  assert.equal("apiKey" in cleaned, false);
  assert.equal("authorization" in cleaned.nested, false);
  assert.equal(cleaned.nested.safeFlag, true);
});

test("peer_policy origin allowlist blocks untrusted and prefix-spoofed origins", () => {
  assert.equal(isOriginAllowed("https://wuge-xu.github.io/peer/agent-manifest.json", manifest.peer_policy), true);
  assert.equal(isOriginAllowed("https://wuge-xu.github.io.evil.com/agent-manifest.json", manifest.peer_policy), false);
  assert.equal(isOriginAllowed("https://evil.example.com/agent-manifest.json", manifest.peer_policy), false);
});

test("AgenticWebRuntime runs 4-hop multi-agent flow and mutates host DOM workspace", async () => {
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

  const res = await rt.invoke("Write a launch brief for Open Agentic Web", { apiKey: "dummy-stripped-key", role: "judge" });
  assert.equal(res.ok, true);
  assert.equal(res.trace.length, 4);
  assert.equal(notes.length, 1);
  assert.deepEqual(res.trace[0].output.sanitizedContextKeys, ["role"]);
});
