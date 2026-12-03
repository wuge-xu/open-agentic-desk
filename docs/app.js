import { AgenticWebRuntime, isOriginAllowed, validateManifest } from "./runtime.mjs";

const runtimeBadge = document.getElementById("runtimeBadge");
const promptInput = document.getElementById("promptInput");
const answerBox = document.getElementById("answerBox");
const traceList = document.getElementById("traceList");
const hopCount = document.getElementById("hopCount");
const elapsedLabel = document.getElementById("elapsedLabel");
const domNotesEl = document.getElementById("domNotes");
const peerStatus = document.getElementById("peerStatus");

let runtime = null;
const workspaceNotes = [
  "Initial host workspace ready. Ask the agent network to write a brief to see live DOM tool mutation.",
];

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderNotes() {
  domNotesEl.innerHTML = workspaceNotes
    .map((n, i) => `<div class="note-item"><strong>#${i + 1}</strong> ${esc(n)}</div>`)
    .join("");
}

function buildByokClient() {
  const key = document.getElementById("byokKey").value.trim();
  if (!key) return null;
  const endpoint = document.getElementById("byokBase").value.trim();
  const model = document.getElementById("byokModel").value.trim() || "deepseek-chat";
  return async ({ prompt, plan, domState, manifestProfile }) => {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content: `You are OpenAgentic Desk (${manifestProfile}). Keep answer concise (<=4 sentences).`,
          },
          {
            role: "user",
            content: `Request: ${prompt}\nPlan: ${plan.join("; ")}\nPage notes: ${domState.noteCount}`,
          },
        ],
      }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || "";
  };
}

async function initRuntime() {
  const manifest = await (await fetch("./agent-manifest.json")).json();
  const netUrl = manifest.networks[0].definition_url;
  const network = await (await fetch(netUrl)).json();

  runtime = new AgenticWebRuntime({
    manifest,
    network,
    domAdapter: {
      readState: () => ({ title: document.title, noteCount: workspaceNotes.length, notes: [...workspaceNotes] }),
      writeNote: (note) => {
        workspaceNotes.push(note);
        renderNotes();
        return { ok: true, note };
      },
    },
  });

  // Expose standard cross-site callable agentic handle on window + postMessage RPC
  window.OpenAgenticWeb = {
    manifestUrl: new URL("./agent-manifest.json", window.location.href).href,
    manifest,
    invoke: (prompt, context = {}) => runtime.invoke(prompt, context),
  };

  window.addEventListener("message", async (event) => {
    if (!event.data || event.data.type !== "OPEN_AGENTIC_INVOKE") return;
    if (!isOriginAllowed(event.origin, manifest.peer_policy, window.location.origin)) {
      event.source?.postMessage(
        { type: "OPEN_AGENTIC_RESULT", requestId: event.data.requestId, ok: false, error: "Origin blocked by peer_policy" },
        event.origin
      );
      return;
    }
    const res = await runtime.invoke(event.data.prompt, event.data.context || {});
    event.source?.postMessage({ type: "OPEN_AGENTIC_RESULT", requestId: event.data.requestId, ...res }, event.origin);
  });

  runtimeBadge.textContent = `Ready · ${network.agents.length} agents (${manifest.spec_profile})`;
}

async function runPrompt(text) {
  if (!runtime) return;
  runtime.llmClient = buildByokClient();
  const res = await runtime.invoke(text, {
    apiKey: document.getElementById("byokKey").value.trim() || undefined,
    caller: "interactive-visitor",
  });

  answerBox.style.display = "block";
  answerBox.innerHTML = `<strong>Final Answer (${esc(res.inferenceMode)}):</strong><div style="margin-top:6px;">${esc(res.answer)}</div>`;
  elapsedLabel.textContent = `Completed in ${res.elapsedMs}ms`;
  hopCount.textContent = `${res.trace.length} hops`;

  traceList.innerHTML = res.trace
    .map(
      (h) => `
      <div class="hop">
        <div class="hop-head">
          <strong>Hop #${h.hop} · ${esc(h.agent)}</strong>
          <code>${esc(h.action)} (+${h.tsOffsetMs}ms)</code>
        </div>
        <div style="color:var(--muted);word-break:break-word;">${esc(JSON.stringify(h.output))}</div>
      </div>
    `
    )
    .join("");
}

document.getElementById("btnAudit").addEventListener("click", () => {
  promptInput.value = "Audit this site's Worldwide Agentic Web MVP 0.3 manifest conformance";
  runPrompt(promptInput.value);
});
document.getElementById("btnWriteBrief").addEventListener("click", () => {
  promptInput.value = "Draft a 3-step launch brief and write it into the host page workspace";
  runPrompt(promptInput.value);
});
document.getElementById("btnPeerCheck").addEventListener("click", () => {
  promptInput.value = "Verify trust boundary and private-context key stripping";
  runPrompt(promptInput.value);
});
document.getElementById("btnRun").addEventListener("click", () => runPrompt(promptInput.value));

document.getElementById("btnLoadPeer").addEventListener("click", async () => {
  if (!runtime) return;
  const target = document.getElementById("peerUrl").value.trim();
  if (!isOriginAllowed(target, runtime.manifest.peer_policy, window.location.origin)) {
    peerStatus.textContent = "Blocked by peer_policy.allowed_origins (trust boundary enforced).";
    return;
  }
  try {
    const peerManifest = await (await fetch(target)).json();
    const check = validateManifest(peerManifest);
    peerStatus.textContent = check.valid
      ? `Peer verified: ${peerManifest.title} (${peerManifest.spec_profile}) — ${peerManifest.networks.length} network(s) discoverable.`
      : `Peer manifest invalid: ${check.errors.join("; ")}`;
  } catch (err) {
    peerStatus.textContent = `Could not load peer manifest: ${err.message}`;
  }
});

renderNotes();
initRuntime().then(() => {
  promptInput.value = "Audit this site's Worldwide Agentic Web MVP 0.3 manifest conformance";
  runPrompt(promptInput.value);
});
