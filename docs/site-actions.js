// site-actions.js — Registers OpenAgentic Desk operations as Open Agentic Web website_* tools.
// Imports App from ./app.js by the exact same URL as index.html so the page UI and agents
// share one live ResearchDeskStore state.
import { App } from "./app.js";
import { NOTE_CATEGORIES, PLAN_STATUSES } from "./runtime.mjs";

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.getDeskStateAction());
    actions.register(SiteActions.searchNotesAction());
    actions.register(SiteActions.auditConformanceAction());
    actions.register(SiteActions.verifyTrustBoundaryAction());
    actions.register(SiteActions.addPlanStepAction());
    actions.register(SiteActions.writeNoteAction());
    actions.register(SiteActions.finalizeBriefAction());
    actions.register(SiteActions.resetWorkspaceAction());
  }

  static getDeskStateAction() {
    return {
      name: "get_desk_state",
      description:
        "Read the current OpenAgentic Desk workspace state: stateVersion, all research notes, active plan steps, finalized SHA-256 briefs, and artifact links. Call this in each turn that needs current state or stateVersion. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.getState(),
    };
  }

  static searchNotesAction() {
    return {
      name: "search_notes",
      description:
        "Search or filter workspace notes by keyword query, category (finding, hypothesis, brief, audit), or tag. Changes nothing on the page.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          query: {
            type: "string",
            maxLength: 120,
            description: "Optional substring to match in note id, title, body, or tags.",
          },
          category: {
            type: "string",
            enum: NOTE_CATEGORIES.slice(),
            description: "Optional category filter.",
          },
          tag: {
            type: "string",
            maxLength: 40,
            description: "Optional exact tag to filter by.",
          },
        },
      },
      execute: (args) => App.page.searchNotes(args || {}),
    };
  }

  static auditConformanceAction() {
    return {
      name: "audit_conformance",
      description:
        "Audit this site's live agent-manifest.json and resolved Neuro SAN network graph (networks, front_man, hocon, agents, website_* actions, llm_router, peer_policy, and sly_data rules). Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
      execute: () => App.page.auditConformance(),
    };
  }

  static verifyTrustBoundaryAction() {
    return {
      name: "verify_trust_boundary",
      description:
        "Test OpenAgentic Desk's private-context credential stripping (filterPrivateContext) and optional peer origin allowlist check (isOriginAllowed) without sending network requests. Changes nothing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          sampleTopic: {
            type: "string",
            maxLength: 120,
            description: "Safe non-secret topic string to keep in the sanitized context sample.",
          },
          sampleSecretField: {
            type: "string",
            maxLength: 120,
            description: "Placeholder value placed under apiKey to verify stripping (never pass a real key).",
          },
          testUrl: {
            type: "string",
            maxLength: 240,
            description: "Optional http(s) URL to test against allowed_peers and peer_policy.",
          },
        },
      },
      execute: (args) => App.page.verifyTrustBoundary(args || {}),
    };
  }

  static addPlanStepAction() {
    return {
      name: "add_plan_step",
      description:
        "Add a structured, verifiable research plan step to the host page's Plan Tracker. Call only when the visitor asks to plan or add steps. Returns the new step and updated stateVersion.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title"],
        properties: {
          phase: {
            type: "string",
            minLength: 1,
            maxLength: 40,
            description: "Short phase label such as Discovery, Execution, or Verification.",
          },
          title: {
            type: "string",
            minLength: 1,
            maxLength: 160,
            description: "Concise action step description.",
          },
          owner: {
            type: "string",
            maxLength: 60,
            description: "Optional responsible agent or role name.",
          },
          status: {
            type: "string",
            enum: PLAN_STATUSES.slice(),
            description: "Optional initial status (defaults to pending).",
          },
        },
      },
      execute: (args) => App.page.addPlanStep(args || {}),
    };
  }

  static writeNoteAction() {
    return {
      name: "write_note",
      description:
        "Write a structured research note or draft brief directly into the host website's live DOM workspace. Call only when the visitor asks to record a note or brief. Returns the created note and updated stateVersion.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "body"],
        properties: {
          title: {
            type: "string",
            minLength: 1,
            maxLength: 120,
            description: "Short descriptive title for the research note.",
          },
          body: {
            type: "string",
            minLength: 1,
            maxLength: 1200,
            description: "Main note content or brief body.",
          },
          category: {
            type: "string",
            enum: NOTE_CATEGORIES.slice(),
            description: "Category of the note (defaults to finding).",
          },
          tags: {
            type: "array",
            maxItems: 8,
            items: {
              type: "string",
              maxLength: 32,
            },
            description: "Optional list of short lowercase tags.",
          },
        },
      },
      execute: (args) => App.page.writeNote({ ...(args || {}), author: "dom_inspector_agent" }),
    };
  }

  static finalizeBriefAction() {
    return {
      name: "finalize_brief",
      description:
        "Lock an immutable SHA-256 verified research brief snapshot from the current workspace notes and plan steps. Call website_get_desk_state in this turn first to obtain stateVersion. The browser asks the visitor to confirm before locking.",
      effect: "irreversible",
      slyData: {
        writes: ["brief_digest"],
      },
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["briefTitle", "authorHandle", "stateVersion"],
        properties: {
          briefTitle: {
            type: "string",
            minLength: 1,
            maxLength: 120,
            description: "Title for the locked research brief snapshot.",
          },
          authorHandle: {
            type: "string",
            minLength: 1,
            maxLength: 60,
            description: "Non-PII author or researcher handle.",
          },
          stateVersion: {
            type: "integer",
            minimum: 1,
            maximum: 100000,
            description: "Current stateVersion from website_get_desk_state in this turn.",
          },
        },
      },
      execute: (args) => App.page.finalizeBrief(args || {}),
    };
  }

  static resetWorkspaceAction() {
    return {
      name: "reset_workspace",
      description:
        "Permanently clear all draft notes and active plan steps in the live workspace (finalized SHA-256 briefs remain preserved). Call website_get_desk_state in this turn first to obtain stateVersion. The browser asks the visitor to confirm before clearing.",
      effect: "irreversible",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["reason", "stateVersion"],
        properties: {
          reason: {
            type: "string",
            minLength: 1,
            maxLength: 200,
            description: "Short reason why the visitor wants to clear draft notes and plan steps.",
          },
          stateVersion: {
            type: "integer",
            minimum: 1,
            maximum: 100000,
            description: "Current stateVersion from website_get_desk_state in this turn.",
          },
        },
      },
      execute: (args) => App.page.resetWorkspace(args || {}),
    };
  }
}

export function registerActions(actions) {
  SiteActions.registerActions(actions);
}
