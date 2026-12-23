// site.js — Boots the unmodified Cognizant Reference Runtime inside #agent-app
// and wires visitor-readable confirmation dialogs for OpenAgentic Desk's irreversible actions.
import { App } from "./app.js";

export class AssistantMount {
  static GREETING =
    "I am OpenAgentic Desk's front coordinator (concierge_front). Ask me to inspect live workspace notes, add structured research plan steps, write a brief to the live DOM, audit manifest conformance, or lock a SHA-256 verified brief.";

  static DIALOGS = {
    finalize_brief: {
      title: "Finalize and lock this research brief?",
      sentence:
        "We will snapshot your current workspace notes and plan steps, compute their canonical SHA-256 digest in your browser, and append an immutable brief record to the ledger. Nothing is uploaded externally.",
      confirm: "Finalize & lock brief",
      decline: "Keep as draft",
    },
    reset_workspace: {
      title: "Clear all draft notes and plan steps?",
      sentence:
        "We will permanently remove all current draft notes and active plan steps from this browser workspace. Already finalized SHA-256 briefs stay preserved.",
      confirm: "Clear draft workspace",
      decline: "Keep workspace items",
    },
  };

  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;

      const needsKey = AssistantMount.needsKey(booted.engine);
      if (status) {
        status.textContent = needsKey
          ? "Reference browser runtime ready (BYOK). Add your AI provider key in AI model settings below, or use the interactive Research Desk tools alongside this panel with no key."
          : "Reference browser runtime connected to OpenAgentic Desk's 4-agent network.";
      }
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      if (status) {
        status.textContent =
          "The browser multi-agent runtime could not load. You can still use all manual Research Desk tools directly on this page.";
      }
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static needsKey(engine) {
    return (
      !engine.mockLLM &&
      !engine.publisherFundedLLM &&
      (!engine.byokKey || engine.byokKey === "demo")
    );
  }

  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(
            `Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation.`
          );
        }
      }
    }
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  static async consent(info) {
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    const decision = await answer;
    AssistantMount.keepFocusInChat();
    return decision;
  }

  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) return;
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    title.tabIndex = -1;
    title.focus();
  }

  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      console.error("Could not add details to confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  static reviewDetails(action, args) {
    if (action === "finalize_brief") {
      const check = App.page.checkFinalizeBrief(args || {});
      if (!check.ok) {
        return { refusal: check.reason };
      }
      return {
        "Brief Title": check.briefTitle,
        "Author Handle": check.authorHandle,
        "Notes Included": String(check.noteCount),
        "Plan Steps Included": String(check.planStepCount),
        "Workspace Version": `v${check.stateVersion}`,
      };
    }
    if (action === "reset_workspace") {
      const check = App.page.checkResetWorkspace(args || {});
      if (!check.ok) {
        return { refusal: check.reason };
      }
      return {
        "Reset Reason": check.reason,
        "Draft Notes to Clear": String(check.notesToClear),
        "Plan Steps to Clear": String(check.planStepsToClear),
        "Finalized Briefs Preserved": String(check.preservedBriefs),
        "Workspace Version": `v${check.stateVersion}`,
      };
    }
    return {};
  }

  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");

    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    heading.tabIndex = -1;
    heading.autofocus = true;

    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);

    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);

    const entries = Object.entries(content.details || {});
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      exact.open = true;
    }

    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));

    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));

    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
