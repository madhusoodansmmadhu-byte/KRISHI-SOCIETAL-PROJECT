/**
 * Persistent KrishiConnect Native AI Voice Assistant trigger & panel.
 *
 * Strict Portal Policy:
 * - Mounts ONLY for authenticated `"small-farmer"` and `"farmer"` portals.
 * - NEVER mounts for `"buyer"` or any other role.
 * - Deduplicates mounts across language changes or re-renders.
 * - Stops microphone when the panel closes and releases all resources when leaving the page.
 */

import { onLanguageChange, t } from "../onboarding/language.js";
import { resolveFrontendUrl } from "../onboarding/navigation.js";
import { GeminiLiveVoiceClient } from "./voice-live-client.js";
import { executeVoiceToolCall } from "./voice-tools.js";

const ALLOWED_PORTALS = new Set(["small-farmer", "farmer"]);
let mountedInstance = null;

function ensureStylesheetInjected() {
  const linkId = "kc-voice-assistant-css";
  if (document.getElementById(linkId)) return;
  const link = document.createElement("link");
  link.id = linkId;
  link.rel = "stylesheet";
  link.href = resolveFrontendUrl("shared/css/voice-assistant.css");
  document.head.appendChild(link);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function mapVoiceErrorToKey(code) {
  const map = {
    MISSING_API_KEY: "voiceAssistant.errors.missingApiKey",
    INVALID_API_KEY: "voiceAssistant.errors.invalidApiKey",
    LIVE_MODEL_UNAVAILABLE: "voiceAssistant.errors.modelUnavailable",
    AI_QUOTA_EXHAUSTED: "voiceAssistant.errors.quotaExhausted",
    LIVE_TOKEN_TIMEOUT: "voiceAssistant.errors.timeout",
    VOICE_RATE_LIMITED: "voiceAssistant.errors.rateLimited",
    ORIGIN_NOT_ALLOWED: "voiceAssistant.errors.originBlocked",
    MIC_PERMISSION_DENIED: "voiceAssistant.errors.micPermissionDenied",
    MIC_UNSUPPORTED: "voiceAssistant.errors.micUnsupported",
    AUDIO_OUTPUT_UNSUPPORTED: "voiceAssistant.errors.micUnsupported",
    SESSION_EXPIRED: "voiceAssistant.errors.sessionExpired",
    BACKEND_UNREACHABLE: "voiceAssistant.errors.generic",
    WEBSOCKET_ERROR: "voiceAssistant.errors.websocketFailed",
    WEBSOCKET_CLOSED: "voiceAssistant.errors.websocketFailed",
  };
  return map[code] || "voiceAssistant.errors.generic";
}

/**
 * Initialize or update the KrishiConnect Voice Assistant for `small-farmer` or `farmer`.
 */
export function initVoiceAssistant({ portalRole, account }) {
  // Strictly forbidden on Buyer Portal or mismatched account roles
  if (!ALLOWED_PORTALS.has(portalRole) || !account || account.role !== portalRole) {
    return null;
  }

  if (mountedInstance) {
    mountedInstance.updateAccount(account);
    return mountedInstance;
  }

  ensureStylesheetInjected();

  const root = document.createElement("div");
  root.id = "kc-voice-assistant-root";
  root.dataset.portalRole = portalRole;
  document.body.appendChild(root);

  let currentAccount = account;
  let voiceLang = "en";
  let isOpen = false;
  let lastErrorText = "";
  let captions = [];
  let captionsEnabled = false;
  let sessionWasEstablished = false;
  let uiState = {
    connectionState: "disconnected",
    micActive: false,
    speakerMuted: false,
    isProcessing: false,
    isSpeaking: false,
  };

  const client = new GeminiLiveVoiceClient({
    portalRole,
    language: voiceLang,
    onStateChange: (nextState) => {
      uiState = nextState;
      if (nextState.connectionState === "connected") {
        sessionWasEstablished = true;
      }
      render();
    },
    onCaption: (speaker, text) => {
      const clean = String(text ?? "").trim();
      if (!clean) return;
      const last = captions[captions.length - 1];
      if (last && last.speaker === speaker) {
        last.text = `${last.text} ${clean}`.trim().slice(-240);
      } else {
        captions.push({ speaker, text: clean.slice(-240) });
        if (captions.length > 4) captions = captions.slice(-4);
      }
      renderCaptionsOnly();
    },
    onError: (code) => {
      lastErrorText = t(mapVoiceErrorToKey(code));
      render();
    },
    onToolCall: async ({ name, args }) => {
      return executeVoiceToolCall({
        portalRole,
        account: currentAccount,
        name,
        args,
      });
    },
  });

  function renderCaptionsOnly() {
    const capEl = root.querySelector("#kc-va-captions");
    if (!capEl) return;
    if (captions.length === 0) {
      capEl.innerHTML = `<span class="kc-va-note">${escapeHtml(t("voiceAssistant.captionPlaceholder"))}</span>`;
      return;
    }
    capEl.innerHTML = captions
      .map(
        (c) =>
          `<div><strong>${escapeHtml(c.speaker === "user" ? t("voiceAssistant.youLabel") : t("voiceAssistant.assistantShort"))}:</strong> ${escapeHtml(c.text)}</div>`,
      )
      .join("");
    capEl.scrollTop = capEl.scrollHeight;
  }

  function render() {
    const logoUrl = resolveFrontendUrl("shared/assets/logo/krishiconnect-logo.svg");
    const roleLabel = t(`roles.${portalRole === "small-farmer" ? "smallFarmer" : "farmer"}.title`);
    const connClass =
      uiState.connectionState === "connected"
        ? "is-connected"
        : uiState.connectionState === "error"
          ? "is-error"
          : uiState.connectionState === "connecting" || uiState.connectionState === "reconnecting"
            ? "is-processing"
            : "";

    const fabLive = uiState.micActive || uiState.connectionState === "connected";

    root.innerHTML = `
      <button
        type="button"
        id="kc-voice-fab"
        class="kc-va-fab ${fabLive ? "is-live" : ""}"
        aria-expanded="${isOpen ? "true" : "false"}"
        aria-controls="kc-voice-panel"
        aria-label="${escapeHtml(t("voiceAssistant.openAriaLabel"))}"
      >
        <img src="${logoUrl}" alt="" class="kc-va-fab-logo" />
        <span>${escapeHtml(t("voiceAssistant.triggerLabel"))}</span>
      </button>

      <section
        id="kc-voice-panel"
        class="kc-va-panel"
        role="dialog"
        aria-label="${escapeHtml(t("voiceAssistant.title"))}"
        ${isOpen ? "" : "hidden"}
      >
        <header class="kc-va-header">
          <div class="kc-va-brand">
            <img src="${logoUrl}" alt="" class="kc-va-fab-logo" />
            <div>
              <h2 class="kc-va-brand-title">${escapeHtml(t("voiceAssistant.title"))}</h2>
              <span class="kc-va-brand-role">${escapeHtml(roleLabel)}</span>
            </div>
          </div>
          <button
            type="button"
            id="kc-va-close"
            class="kc-va-close-btn"
            aria-label="${escapeHtml(t("voiceAssistant.closeLabel"))}"
          >×</button>
        </header>

        <div class="kc-va-status-row" aria-live="polite">
          <span class="kc-va-pill ${connClass}">
            ${escapeHtml(t(`voiceAssistant.connection.${uiState.connectionState}`))}
          </span>
          <span class="kc-va-pill ${uiState.micActive ? "is-listening" : ""}">
            ${escapeHtml(uiState.micActive ? t("voiceAssistant.states.listening") : t("voiceAssistant.states.micOff"))}
          </span>
          ${
            uiState.isProcessing
              ? `<span class="kc-va-pill is-processing">${escapeHtml(t("voiceAssistant.states.processing"))}</span>`
              : ""
          }
          ${
            uiState.isSpeaking
              ? `<span class="kc-va-pill is-speaking">${escapeHtml(t("voiceAssistant.states.speaking"))}</span>`
              : ""
          }
          ${
            uiState.speakerMuted
              ? `<span class="kc-va-pill is-muted">${escapeHtml(t("voiceAssistant.states.speakerMuted"))}</span>`
              : ""
          }
        </div>

        ${
          lastErrorText
            ? `<div class="kc-alert kc-alert-error" role="alert" style="margin: 0; font-size: 0.84rem;"><span>${escapeHtml(lastErrorText)}</span></div>`
            : ""
        }

        <div class="kc-va-lang-row">
          <label for="kc-va-lang-select">${escapeHtml(t("voiceAssistant.languageLabel"))}</label>
          <select id="kc-va-lang-select">
            <option value="en" ${voiceLang === "en" ? "selected" : ""}>English</option>
            <option value="kn" ${voiceLang === "kn" ? "selected" : ""}>ಕನ್ನಡ</option>
            <option value="hi" ${voiceLang === "hi" ? "selected" : ""}>हिन्दी</option>
          </select>
        </div>

        <div class="kc-va-controls">
          <button
            type="button"
            id="kc-va-mic-btn"
            class="kc-va-control-btn ${uiState.micActive ? "is-active-mic" : ""}"
          >
            <span>${escapeHtml(uiState.micActive ? t("voiceAssistant.controls.stopMic") : t("voiceAssistant.controls.startMic"))}</span>
          </button>

          <button
            type="button"
            id="kc-va-speaker-btn"
            class="kc-va-control-btn ${uiState.speakerMuted ? "is-muted-spk" : ""}"
          >
            <span>${escapeHtml(uiState.speakerMuted ? t("voiceAssistant.controls.unmuteSpeaker") : t("voiceAssistant.controls.muteSpeaker"))}</span>
          </button>
        </div>

        <button
          type="button"
          id="kc-va-captions-btn"
          class="kc-va-control-btn"
          aria-pressed="${captionsEnabled ? "true" : "false"}"
        >
          <span>${escapeHtml(
            captionsEnabled
              ? t("voiceAssistant.controls.hideCaptions")
              : t("voiceAssistant.controls.showCaptions"),
          )}</span>
        </button>

        ${
          captionsEnabled
            ? `<div id="kc-va-captions" class="kc-va-caption-box" aria-label="${escapeHtml(t("voiceAssistant.captionsLabel"))}"></div>`
            : ""
        }

        ${
          uiState.connectionState === "error" ||
          (uiState.connectionState === "disconnected" && sessionWasEstablished)
            ? `<button type="button" id="kc-va-reconnect-btn" class="kc-btn kc-btn-secondary kc-va-reconnect-btn">
                <span>${escapeHtml(t("voiceAssistant.controls.reconnect"))}</span>
              </button>`
            : ""
        }
      </section>
    `;

    renderCaptionsOnly();
  }

  root.addEventListener("click", async (event) => {
    if (event.target.closest("#kc-voice-fab")) {
      const shouldOpen = !isOpen;
      isOpen = shouldOpen;
      lastErrorText = "";
      if (!shouldOpen) {
        client.stopMicrophone();
        render();
        return;
      }

      render();
      const ready = await client.activate();
      if (ready) {
        await client.startMicrophone();
      }
      return;
    }

    if (event.target.closest("#kc-va-close")) {
      isOpen = false;
      client.stopMicrophone();
      render();
      return;
    }

    if (event.target.closest("#kc-va-mic-btn")) {
      lastErrorText = "";
      if (uiState.micActive) {
        client.stopMicrophone();
      } else {
        const ready = await client.activate();
        if (ready) {
          await client.startMicrophone();
        }
      }
      return;
    }

    if (event.target.closest("#kc-va-speaker-btn")) {
      client.setSpeakerMuted(!uiState.speakerMuted);
      return;
    }

    if (event.target.closest("#kc-va-reconnect-btn")) {
      lastErrorText = "";
      client.disconnectAll();
      const connected = await client.connect({ speakGreeting: false });
      if (connected) {
        await client.activate();
        await client.startMicrophone();
      }
      return;
    }

    if (event.target.closest("#kc-va-captions-btn")) {
      captionsEnabled = !captionsEnabled;
      render();
    }
  });

  root.addEventListener("change", async (event) => {
    const langSel = event.target.closest("#kc-va-lang-select");
    if (!langSel) return;
    voiceLang = langSel.value;
    client.setLanguage(voiceLang);
    if (
      uiState.connectionState === "connected" ||
      uiState.connectionState === "connecting" ||
      uiState.connectionState === "reconnecting" ||
      uiState.connectionState === "error"
    ) {
      const wasMic = uiState.micActive;
      captions = [];
      client.disconnectAll();
      const ok = await client.connect({ speakGreeting: false });
      if (ok) {
        await client.activate();
        if (wasMic) {
          await client.startMicrophone();
        }
      }
    } else {
      render();
    }
  });

  onLanguageChange(() => {
    render();
  });

  const cleanup = () => {
    client.disconnectAll();
  };
  window.addEventListener("pagehide", cleanup);
  window.addEventListener("beforeunload", cleanup);

  render();
  void client.connect({ speakGreeting: false });

  mountedInstance = {
    updateAccount(nextAccount) {
      currentAccount = nextAccount;
    },
    destroy() {
      cleanup();
      root.remove();
      mountedInstance = null;
    },
  };

  return mountedInstance;
}
