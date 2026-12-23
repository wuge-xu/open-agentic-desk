// bridge/bridge-actions.js — Exposes public read-only OpenAgentic Desk tools
// to calling Open Agentic Web sites via bridge/action-bridge.html without leaking visitor page state.
import { validateManifest, validateNetworkGraph } from "../runtime.mjs";

class BridgeActions {
  static EVERY_SITE = ["*"];
  static MANIFEST_URL = new URL("../agent-manifest.json", import.meta.url).href;
  static NETWORK_URL = new URL("../research_desk.network.json", import.meta.url).href;

  static registerActions(actions) {
    actions.register(BridgeActions.getDeskStateAction());
    actions.register(BridgeActions.auditConformanceAction());
  }

  static async _loadArtifacts() {
    if (typeof fetch !== "function") {
      throw new Error("Fetch API is required in bridge context.");
    }
    const [mResp, nResp] = await Promise.all([
      fetch(BridgeActions.MANIFEST_URL, { cache: "no-store" }),
      fetch(BridgeActions.NETWORK_URL, { cache: "no-store" }),
    ]);
    if (!mResp.ok || !nResp.ok) {
      throw new Error(`Unable to fetch published artifacts (manifest=${mResp.status}, network=${nResp.status}).`);
    }
    const [manifest, network] = await Promise.all([mResp.json(), nResp.json()]);
    return { manifest, network };
  }

  static getDeskStateAction() {
    return {
      name: "get_desk_state",
      description:
        "Read public OpenAgentic Desk site metadata, published network info, available website actions, and artifact links. Changes nothing.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const { manifest, network } = await BridgeActions._loadArtifacts();
        const net = manifest.networks?.[0] || {};
        const nCheck = validateNetworkGraph(network, net.front_man);
        return {
          siteName: manifest.brand || "OpenAgentic Desk",
          homepage: manifest.homepage || "https://wuge-xu.github.io/open-agentic-desk/",
          networkName: net.name || "research_desk",
          frontMan: net.front_man || "concierge_front",
          agentNames: nCheck.agentNames || [],
          agentTools: manifest.actions?.agentTools || [],
          peerPolicyMode: manifest.peer_policy?.mode || "closed",
          note: "Public read-only bridge view. Live visitor workspace notes and drafts are local to the visitor's own OpenAgentic Desk tab.",
        };
      },
    };
  }

  static auditConformanceAction() {
    return {
      name: "audit_conformance",
      description:
        "Run a read-only Open Agentic Web manifest and Neuro SAN network schema audit against OpenAgentic Desk's published artifacts.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: async () => {
        const { manifest, network } = await BridgeActions._loadArtifacts();
        const mCheck = validateManifest(manifest);
        const frontMan = manifest.networks?.[0]?.front_man || null;
        const nCheck = validateNetworkGraph(network, frontMan);
        return {
          ok: mCheck.valid && nCheck.valid,
          manifestValid: mCheck.valid,
          manifestErrors: mCheck.errors,
          networkValid: nCheck.valid,
          networkErrors: nCheck.errors,
          agentCount: nCheck.agentCount || 0,
          agentNames: nCheck.agentNames || [],
          registeredActionCount: (manifest.actions?.agentTools || []).length,
          peerPolicyMode: manifest.peer_policy?.mode || "closed",
        };
      },
    };
  }
}

export function registerActions(actions) {
  BridgeActions.registerActions(actions);
}
