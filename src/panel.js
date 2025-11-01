import {
  TARGET_OUTPUT_LANGUAGE,
  deriveLanguagePlan,
  normaliseLanguageCode,
} from "./ai/language.js";
import { ensureAiSupport } from "./ai/support.js";
import { detectLanguageFromText } from "./ai/languageDetector.js";
import { summarizeText } from "./ai/summarizer.js";
import { draftScript } from "./ai/writer.js";
import { punchUpScript, punchUpScriptFallback } from "./ai/rewriter.js";
import { buildScenes } from "./ai/scenePlanner.js";
import { proofreadScript, proofreadScriptFallback } from "./ai/proofreader.js";
import { translateText } from "./ai/translator.js";
import {
  generateSocialContent,
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
} from "./ai/social/index.js";

const HISTORY_STORAGE_KEY = "web2social:history";
const SETTINGS_STORAGE_KEY = "web2social:settings";
const MAX_HISTORY_ITEMS = 5;

const FINAL_OUTPUT_KEYS = [
  "youtubeShort",
  "tikTok",
  "xThread",
  "storyboard",
  "instagram",
  "facebook",
  "linkedin",
  "pinterest",
  "reddit",
];

const SOCIAL_PLATFORM_LABELS = {
  youtubeShort: "YouTube Short",
  tikTok: "TikTok",
  xThread: "X (Twitter)",
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  pinterest: "Pinterest",
  reddit: "Reddit",
  storyboard: "Storyboard",
};

const WORKFLOW_SECTIONS = [
  { key: "summary", label: "Summary" },
  { key: "script", label: "Draft Script" },
  { key: "rewrite", label: "Short-Optimised Script" },
  { key: "scenes", label: "Scene Beats" },
  { key: "proofread", label: "Proofread Script" },
  { key: "translation", label: "Translation" },
];

const progressConfig = [
  {
    id: "extract",
    title: "Collecting page content",
    detail: "Grabbing readable text from the active tab.",
  },
  {
    id: "language",
    title: "Detecting language",
    detail: "Checking the primary language of the page.",
  },
  {
    id: "summarize",
    title: "Summarising source material",
    detail: "Building a structured brief for downstream steps.",
  },
  {
    id: "script",
    title: "Drafting video script",
    detail: "Using the Writer API to craft a 60s script.",
  },
  {
    id: "rewrite",
    title: "Punching up script",
    detail: "Optimising pacing and energy for short-form delivery.",
  },
  {
    id: "scenes",
    title: "Mapping scene beats",
    detail: "Breaking the script into visual moments.",
  },
  {
    id: "proofread",
    title: "Proofreading narration",
    detail: "Polishing the voiceover for clarity.",
  },
  {
    id: "translate",
    title: "Translating output",
    detail: "Ensuring an English version is available.",
  },
  {
    id: "platforms",
    title: "Generating social deliverables",
    detail: "Packaging outputs for each platform.",
  },
  {
    id: "persist",
    title: "Saving run to history",
    detail: "Storing outputs locally for easy reuse.",
  },
];

const userDisplayEl = document.getElementById("userDisplay");
const signinBtn = document.getElementById("signinBtn");
const generateBtn = document.getElementById("generateBtn");
const cancelBtn = document.getElementById("cancelBtn");
const copyAllBtn = document.getElementById("copyAllBtn");
const clearHistoryBtn = document.getElementById("clearHistoryBtn");
const statusMessageEl = document.getElementById("statusMessage");
const resultsPlaceholderEl = document.getElementById("resultsPlaceholder");
const currentResultsEl = document.getElementById("currentResults");
const historyPlaceholderEl = document.getElementById("historyPlaceholder");
const historyListEl = document.getElementById("historyList");
const progressListEl = document.getElementById("progressList");
const systemPromptEl = document.getElementById("systemPrompt");
const resetPromptBtn = document.getElementById("resetPromptBtn");
const savePromptBtn = document.getElementById("savePromptBtn");

const tabButtons = Array.from(document.querySelectorAll(".tab"));
const tabPanels = {
  progressTab: document.getElementById("progressTab"),
  historyTab: document.getElementById("historyTab"),
};

let cachedProfile = null;
let aiSupportCache = null;
let isProcessing = false;
let cancelRequested = false;
let currentResult = null;
let historyEntries = [];

const progressState = new Map();
initProgressUi();

signinBtn.addEventListener("click", handleSignIn);
generateBtn.addEventListener("click", handleGenerate);
cancelBtn.addEventListener("click", handleCancel);
copyAllBtn.addEventListener("click", handleCopyAll);
clearHistoryBtn.addEventListener("click", handleClearHistory);
resetPromptBtn.addEventListener("click", handleResetPrompt);
savePromptBtn.addEventListener("click", handleSavePrompt);

tabButtons.forEach((button) => {
  button.addEventListener("click", () => switchTab(button));
});

init();

async function init() {
  await loadSettings();
  await loadHistory();
  await hydrateAuthState();
  updateStatus("Ready when you are.");
}

function initProgressUi() {
  progressConfig.forEach((step) => {
    const li = document.createElement("li");
    li.className = "progress-step";
    li.dataset.step = step.id;

    const indicator = document.createElement("span");
    indicator.className = "step-indicator";

    const content = document.createElement("div");
    content.className = "step-content";

    const title = document.createElement("p");
    title.className = "step-title";
    title.textContent = step.title;

    const detail = document.createElement("p");
    detail.className = "step-detail";
    detail.textContent = step.detail;

    content.appendChild(title);
    content.appendChild(detail);
    li.appendChild(indicator);
    li.appendChild(content);
    progressListEl.appendChild(li);

    progressState.set(step.id, {
      status: "pending",
      detail: step.detail,
    });
  });
}

async function hydrateAuthState() {
  chrome.identity.getAuthToken({ interactive: false }, async (token) => {
    if (!token) {
      setSignedOutUi();
      return;
    }

    try {
      await onSignedIn(token);
    } catch (error) {
      console.warn("Failed to restore auth state", error);
      setSignedOutUi();
    }
  });
}

async function handleSignIn() {
  chrome.identity.getAuthToken({ interactive: true }, async (token) => {
    if (chrome.runtime.lastError || !token) {
      console.error("Sign-in failed", chrome.runtime.lastError);
      updateStatus("Sign-in failed. Please try again.");
      return;
    }

    try {
      await onSignedIn(token);
      updateStatus("Signed in successfully.");
    } catch (error) {
      console.error("Failed to fetch profile", error);
      updateStatus("Could not fetch profile information.");
    }
  });
}

async function onSignedIn(token) {
  const profile = await fetchGoogleProfile(token);
  cachedProfile = profile;
  const displayName = (profile?.name || "").trim() || profile?.email || "Signed in";
  userDisplayEl.textContent = displayName;
  signinBtn.hidden = true;
}

function setSignedOutUi() {
  userDisplayEl.textContent =
    "Sign in with Google to personalise and sync your outputs.";
  signinBtn.hidden = false;
}

async function handleGenerate() {
  if (isProcessing) {
    return;
  }

  cancelRequested = false;
  isProcessing = true;
  generateBtn.disabled = true;
  cancelBtn.hidden = false;
  updateStatus("Preparing workflow...");
  resetProgressUi();
  currentResult = null;
  renderCurrentResults(null);

  try {
    setProgressStatus("extract", "running");
    const { tab, text: pageText } = await extractActiveTabText();
    throwIfCancelled();
    setProgressStatus("extract", "done", tab.url);

    setProgressStatus("language", "running");
    const languageInfo = await detectLanguageFromText(pageText);
    const detectedLanguage =
      normaliseLanguageCode(languageInfo?.language) || "unknown";
    setProgressStatus(
      "language",
      "done",
      detectedLanguage === "unknown"
        ? "Could not confidently detect a language."
        : `Detected ${detectedLanguage.toUpperCase()}`
    );

    const summarizerPlan = deriveLanguagePlan({
      inputLanguage: detectedLanguage,
      outputLanguage: TARGET_OUTPUT_LANGUAGE,
    });

    throwIfCancelled();
    setProgressStatus("summarize", "running");
    aiSupportCache = await ensureAiSupport(updateStatus, aiSupportCache);

    const translatorSupported = Boolean(aiSupportCache?.translator?.supported);

    const summaryResult = await summarizeText(pageText, summarizerPlan);
    ensureMeaningfulOutput("Summary", summaryResult?.value);
    setProgressStatus("summarize", "done");

    throwIfCancelled();
    const outputPlan = deriveLanguagePlan({
      inputLanguage: summarizerPlan.resolvedOutputLanguage,
      outputLanguage: summarizerPlan.resolvedOutputLanguage,
    });

    setProgressStatus("script", "running");
    const scriptResult = await draftScript(
      summaryResult.value,
      tab.title,
      outputPlan
    );
    ensureMeaningfulOutput("Draft script", scriptResult?.value);
    setProgressStatus("script", "done");

    throwIfCancelled();
    setProgressStatus("rewrite", "running");
    const usedRewriter = Boolean(aiSupportCache?.rewriter?.supported);
    const rewriteResult = usedRewriter
      ? await punchUpScript(scriptResult.value, outputPlan)
      : await punchUpScriptFallback(scriptResult.value, outputPlan);
    ensureMeaningfulOutput("Rewriter", rewriteResult?.value);
    setProgressStatus(
      "rewrite",
      "done",
      usedRewriter ? undefined : "Fallback rewriter used via language model."
    );

    throwIfCancelled();
    setProgressStatus("scenes", "running");
    const scenesResult = await buildScenes(rewriteResult.value, outputPlan);
    ensureMeaningfulOutput("Scene plan", scenesResult?.value);
    setProgressStatus("scenes", "done");

    throwIfCancelled();
    setProgressStatus("proofread", "running");
    const usedProofreader = Boolean(aiSupportCache?.proofreader?.supported);
    const proofreadResult = usedProofreader
      ? await proofreadScript(rewriteResult.value, outputPlan)
      : await proofreadScriptFallback(rewriteResult.value, outputPlan);
    ensureMeaningfulOutput("Proofread script", proofreadResult?.value);
    setProgressStatus(
      "proofread",
      "done",
      usedProofreader ? undefined : "Fallback proofreader used via language model."
    );

    throwIfCancelled();
    let translationResult = {
      value: proofreadResult.value,
      raw: proofreadResult.raw || "",
      translatorUsed: false,
    };
    if (
      summarizerPlan.resolvedInputLanguage &&
      summarizerPlan.resolvedInputLanguage !== summarizerPlan.resolvedOutputLanguage
    ) {
      setProgressStatus(
        "translate",
        "running",
        `Preparing translation from ${summarizerPlan.resolvedInputLanguage.toUpperCase()}...`
      );
      if (translatorSupported) {
        translationResult = await translateText(
          proofreadResult.value,
          summarizerPlan.resolvedInputLanguage,
          summarizerPlan.resolvedOutputLanguage
        );
        ensureMeaningfulOutput("Translation", translationResult?.value);
        translationResult.translatorUsed = true;
        setProgressStatus(
          "translate",
          "done",
          `Translated into ${summarizerPlan.resolvedOutputLanguage.toUpperCase()}.`
        );
      } else {
        setProgressStatus(
          "translate",
          "done",
          "Translation API unavailable; using proofread script."
        );
      }
    } else {
      setProgressStatus("translate", "done", "Already in target language.");
    }
    translationResult.raw = translationResult.raw || "";

    throwIfCancelled();
    setProgressStatus("platforms", "running");
    const systemPrompt =
      systemPromptEl.value.trim() || DEFAULT_SOCIAL_SYSTEM_PROMPT;
    const socialResult = await generateSocialContent(
      {
        summary: summaryResult.value,
        script: scriptResult.value,
        rewrite: rewriteResult.value,
        proofread: proofreadResult.value,
        translation: translationResult.value,
        scenes: scenesResult.value,
        pageTitle: tab.title,
        pageUrl: tab.url,
        systemPrompt,
      },
      summarizerPlan
    );
    if (socialResult.fallback) {
      setProgressStatus(
        "platforms",
        "done",
        "AI returned freeform text; showing fallback formatting."
      );
    } else {
      setProgressStatus("platforms", "done");
    }

    throwIfCancelled();
    setProgressStatus("persist", "running");

    const entry = {
      id: generateEntryId(),
      createdAt: new Date().toISOString(),
      tabTitle: tab.title,
      tabUrl: tab.url,
      outputs: {
        base: {
          summary: summaryResult.value,
          script: scriptResult.value,
          rewrite: rewriteResult.value,
          scenes: scenesResult.value,
          proofread: proofreadResult.value,
          translation: translationResult.value,
        },
        social: socialResult.value,
      },
      raw: {
        summary: summaryResult.raw || "",
        script: scriptResult.raw || "",
        rewrite: rewriteResult.raw || "",
        scenes: scenesResult.raw || "",
        proofread: proofreadResult.raw || "",
        translation: translationResult.raw || "",
        social: socialResult.raw || "",
      },
      prompt: systemPrompt,
      metadata: {
        detectedLanguage: languageInfo?.language || "unknown",
        resolvedInputLanguage:
          summarizerPlan.resolvedInputLanguage || "unsupported",
        resolvedOutputLanguage: summarizerPlan.resolvedOutputLanguage,
        translatorUsed: Boolean(translationResult?.translatorUsed),
        updatedAt: new Date().toISOString(),
      },
    };

    historyEntries = [entry, ...historyEntries].slice(0, MAX_HISTORY_ITEMS);
    await storageSet({ [HISTORY_STORAGE_KEY]: historyEntries });
    renderHistory();
    setProgressStatus("persist", "done");

    currentResult = entry;
    renderCurrentResults(entry);
    updateStatus(`All done! Content ready for "${tab.title}".`);
  } catch (error) {
    console.error("Workflow failed", error);
    const message =
      cancelRequested && error?.message?.includes("cancelled")
        ? "Cancelled."
        : error?.message || "Unexpected error. Please try again.";
    updateStatus(message);
    markFailedStep(error);
  } finally {
    isProcessing = false;
    generateBtn.disabled = false;
    cancelBtn.hidden = true;
    cancelBtn.disabled = false;
    cancelRequested = false;
  }
}

function handleCancel() {
  if (!isProcessing) {
    return;
  }
  cancelRequested = true;
  updateStatus("Cancellation requested. Finishing current step...");
  cancelBtn.disabled = true;
}

async function handleCopyAll() {
  if (!currentResult) {
    return;
  }
  const text = buildAggregateCopy(currentResult);
  const success = await copyToClipboard(text);
  if (success) {
    updateStatus("Copied all outputs to clipboard.");
  }
}

async function handleClearHistory() {
  historyEntries = [];
  await storageRemove(HISTORY_STORAGE_KEY);
  renderHistory();
  updateStatus("History cleared.");
}

function handleResetPrompt() {
  // Reset system prompt to default
  systemPromptEl.value = DEFAULT_SOCIAL_SYSTEM_PROMPT;
  updateStatus("Prompt reset to default.");

  // ✅ Clear any uploaded audio file and related UI elements
  const promptFileInput = document.getElementById("promptAudioFile");
  const promptFileLabel = document.getElementById("promptAudioFileLabel");
  const promptUploadStatusEl = document.getElementById("promptUploadStatus");
  const promptTranscribeBtn = document.getElementById("promptAudioTranscribeBtn");

  if (promptFileInput) {
    promptFileInput.value = "";
  }
  if (promptFileLabel) {
    promptFileLabel.textContent = "Select audio file";
    promptFileLabel.title = "Select audio file";
  }
  if (promptUploadStatusEl) {
    promptUploadStatusEl.textContent = "";
    promptUploadStatusEl.title = "";
  }
  if (promptTranscribeBtn) {
    promptTranscribeBtn.disabled = true;
  }
}

async function handleSavePrompt() {
  const savedPrompt = systemPromptEl.value.trim() || DEFAULT_SOCIAL_SYSTEM_PROMPT;
  await storageSet({
    [SETTINGS_STORAGE_KEY]: {
      systemPrompt: savedPrompt,
    },
  });
  updateStatus("Custom prompt saved.");
}

function switchTab(button) {
  const targetId = button.dataset.target;
  if (!targetId || !tabPanels[targetId]) {
    return;
  }
  tabButtons.forEach((btn) => {
    const isActive = btn === button;
    btn.classList.toggle("current", isActive);
    btn.setAttribute("aria-selected", String(isActive));
  });

  Object.entries(tabPanels).forEach(([key, panel]) => {
    const isActive = key === targetId;
    panel.classList.toggle("current", isActive);
    panel.hidden = !isActive;
  });
}

function setProgressStatus(id, status, detail) {
  const step = progressState.get(id);
  if (!step) {
    return;
  }
  if (detail !== undefined) {
    step.detail = detail;
  }
  step.status = status;
  progressState.set(id, step);
  renderProgressStep(id, step);
}

function renderProgressStep(id, { status, detail }) {
  const el = progressListEl.querySelector(`[data-step="${id}"]`);
  if (!el) {
    return;
  }
  el.classList.remove("running", "done", "failed");
  if (status === "running") {
    el.classList.add("running");
  } else if (status === "done") {
    el.classList.add("done");
  } else if (status === "failed") {
    el.classList.add("failed");
  }
  const detailEl = el.querySelector(".step-detail");
  if (detailEl && detail !== undefined) {
    detailEl.textContent = detail;
  }
}

function resetProgressUi() {
  progressState.forEach((state, id) => {
    state.status = "pending";
    state.detail =
      progressConfig.find((entry) => entry.id === id)?.detail || "";
    renderProgressStep(id, state);
  });
}

function markFailedStep(error) {
  let targetId = "generate";
  if (error?.message?.toLowerCase().includes("summar")) {
    targetId = "summarize";
  } else if (error?.message?.toLowerCase().includes("language")) {
    targetId = "language";
  } else if (error?.message?.toLowerCase().includes("cancel")) {
    targetId = "generate";
  }
  setProgressStatus(targetId, "failed", error?.message || "Failed.");
}

function renderCurrentResults(entry) {
  currentResultsEl.innerHTML = "";
  if (!entry) {
    resultsPlaceholderEl.hidden = false;
    currentResultsEl.hidden = true;
    return;
  }
  resultsPlaceholderEl.hidden = true;
  currentResultsEl.hidden = false;
  const baseOutputs = entry.outputs?.base || {};

  if (WORKFLOW_SECTIONS.some((section) => baseOutputs[section.key])) {
    appendSectionHeading(currentResultsEl, "Workflow Outputs");
    WORKFLOW_SECTIONS.forEach((section) => {
      const value = baseOutputs[section.key];
      if (!value) {
        return;
      }
      const card = buildBaseCard(section, value, entry);
      currentResultsEl.appendChild(card);
    });
  }

  const platformOutputs = entry.outputs?.social || {};
  const hasFinal = FINAL_OUTPUT_KEYS.some((key) => Boolean(platformOutputs[key]));

  if (hasFinal) {
    appendSectionHeading(currentResultsEl, "Final Outputs");
    FINAL_OUTPUT_KEYS.forEach((key) => {
      const data = platformOutputs[key];
      const card = buildPlatformCard(key, data, entry);
      currentResultsEl.appendChild(card);
    });
  }
}

function renderHistory() {
  historyListEl.innerHTML = "";
  if (!historyEntries.length) {
    historyPlaceholderEl.hidden = false;
    return;
  }
  historyPlaceholderEl.hidden = true;
  const template = document.getElementById("historyItemTemplate");
  historyEntries.forEach((entry) => {
    const fragment = template.content.cloneNode(true);
    const titleEl = fragment.querySelector(".history-title");
    const metaEl = fragment.querySelector(".history-meta");
    const summaryEl = fragment.querySelector(".history-summary-text");
    const baseEl = fragment.querySelector(".history-base");
    const platformsEl = fragment.querySelector(".history-platforms");

    titleEl.textContent = entry.tabTitle || "Untitled page";
    const date = new Date(entry.createdAt);
    metaEl.textContent = `${date.toLocaleString()} - ${entry.tabUrl || ""}`;
    const baseOutputs = entry.outputs?.base || {};
    summaryEl.textContent = baseOutputs.summary || "";

    if (baseEl) {
      const hasWorkflow = WORKFLOW_SECTIONS.some(
        (section) => baseOutputs[section.key]
      );
      if (hasWorkflow) {
        const workflowDetails = document.createElement("details");
        workflowDetails.className = "history-workflow-details";
        workflowDetails.open = false;
        const summary = document.createElement("summary");
        summary.textContent = "Workflow Outputs";
        workflowDetails.appendChild(summary);

        const workflowContent = document.createElement("div");
        workflowContent.className = "history-workflow-content";
        workflowDetails.appendChild(workflowContent);

        WORKFLOW_SECTIONS.forEach((section) => {
          const value = baseOutputs[section.key];
          if (!value) {
            return;
          }
          const card = buildBaseCard(section, value, entry);
          workflowContent.appendChild(card);
        });

        baseEl.appendChild(workflowDetails);
      }
    }

    const platformOutputs = entry.outputs?.social || {};
    const hasFinal = FINAL_OUTPUT_KEYS.some((key) => Boolean(platformOutputs[key]));

    if (platformsEl && hasFinal) {
      const finalDetails = document.createElement("details");
      finalDetails.className = "history-platforms-details";
      finalDetails.open = false;
      const summary = document.createElement("summary");
      summary.textContent = "Final Outputs";
      finalDetails.appendChild(summary);

      const finalContent = document.createElement("div");
      finalContent.className = "history-platforms-content";
      finalDetails.appendChild(finalContent);

      FINAL_OUTPUT_KEYS.forEach((key) => {
        const data = platformOutputs[key];
        const card = buildPlatformCard(key, data, entry);
        finalContent.appendChild(card);
      });

      platformsEl.appendChild(finalDetails);
    }

    historyListEl.appendChild(fragment);
  });
}

function appendSectionHeading(container, text) {
  const heading = document.createElement("h3");
  heading.className = "section-heading";
  heading.textContent = text;
  container.appendChild(heading);
  return heading;
}

function buildBaseCard(section, value, entry) {
  const template = document.getElementById("platformCardTemplate");
  const fragment = template.content.cloneNode(true);
  const titleEl = fragment.querySelector(".platform-title");
  const contentEl = fragment.querySelector(".platform-content");
  const copyBtn = fragment.querySelector(".copy-btn");

  titleEl.textContent = section.label;
  renderBaseSectionContent(contentEl, section.key, value);
  copyBtn.addEventListener("click", async () => {
    const text = buildBaseCopy(section.key, value, entry);
    const success = await copyToClipboard(text);
    if (success) {
      updateStatus(`${section.label} copied to clipboard.`);
    }
  });

  return fragment;
}

function renderBaseSectionContent(container, key, value) {
  container.innerHTML = "";
  if (!value) {
    const empty = document.createElement("p");
    empty.textContent = "Nothing generated yet.";
    container.appendChild(empty);
    return;
  }

  switch (key) {
    case "scenes":
    default: {
      const pre = document.createElement("pre");
      pre.textContent = value;
      container.appendChild(pre);
      break;
    }
  }
}

function buildBaseCopy(key, value, entry) {
  const label = resolveBaseLabel(key);
  const lines = [
    `Source: ${entry.tabTitle || "Untitled page"} (${entry.tabUrl || "n/a"})`,
    `${label}:`,
    value || "",
  ];
  return lines.join("\n");
}

function resolveBaseLabel(key) {
  const match = WORKFLOW_SECTIONS.find((section) => section.key === key);
  return match?.label || key;
}

function buildPlatformCard(key, data, historyEntry) {
  const template = document.getElementById("platformCardTemplate");
  const fragment = template.content.cloneNode(true);
  const titleEl = fragment.querySelector(".platform-title");
  const contentEl = fragment.querySelector(".platform-content");
  const copyBtn = fragment.querySelector(".copy-btn");

  const label = SOCIAL_PLATFORM_LABELS[key] || key;
  titleEl.textContent = label;
  renderPlatformContent(contentEl, key, data);
  copyBtn.addEventListener("click", async () => {
    const text = buildPlatformCopy(key, data, historyEntry);
    const success = await copyToClipboard(text);
    if (success) {
      updateStatus(`${label} copied to clipboard.`);
    }
  });

  return fragment;
}

function renderPlatformContent(container, key, data) {
  container.innerHTML = "";
  if (!data || (typeof data === "object" && Object.keys(data).length === 0)) {
    const empty = document.createElement("p");
    empty.textContent = "Nothing generated for this platform.";
    container.appendChild(empty);
    return;
  }

  switch (key) {
    case "youtubeShort":
      renderYoutubeContent(container, data);
      break;
    case "tikTok":
      renderTikTokContent(container, data);
      break;
    case "xThread":
      renderListContent(container, data, "Tweet");
      break;
    case "instagram":
      renderInstagramContent(container, data);
      break;
    case "facebook":
      renderFacebookContent(container, data);
      break;
    case "linkedin":
      renderLinkedInContent(container, data);
      break;
    case "pinterest":
      renderPinterestContent(container, data);
      break;
    case "reddit":
      renderRedditContent(container, data);
      break;
    case "storyboard":
      renderStoryboardContent(container, data);
      break;
    default:
      renderFallbackContent(container, data);
      break;
  }
}

function renderYoutubeContent(container, data) {
  const hook = createHighlightedBlock("Hook", data.hook);
  const duration = document.createElement("p");
  if (data.durationSeconds) {
    duration.textContent = `Duration: ${data.durationSeconds}s`;
  }
  const list = document.createElement("ol");
  data.segments?.forEach((segment) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = segment.label || "Beat";
    const voiceover = document.createElement("p");
    voiceover.textContent = segment.voiceover || "";
    const visuals = document.createElement("p");
    visuals.textContent = segment.visuals ? `Visuals: ${segment.visuals}` : "";
    item.appendChild(title);
    item.appendChild(voiceover);
    if (segment.visuals) {
      item.appendChild(visuals);
    }
    list.appendChild(item);
  });
  container.appendChild(hook);
  if (data.durationSeconds) {
    container.appendChild(duration);
  }
  if (list.children.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No segments generated.";
    container.appendChild(empty);
  } else {
    container.appendChild(list);
  }
  const cta = createHighlightedBlock("Call to action", data.cta);
  container.appendChild(cta);
}

function renderTikTokContent(container, data) {
  const duration = document.createElement("p");
  if (data.durationSeconds) {
    duration.textContent = `Duration: ~${data.durationSeconds}s`;
    container.appendChild(duration);
  }
  const list = document.createElement("ol");
  data.script?.forEach((beat) => {
    const item = document.createElement("li");
    const timestamp = document.createElement("strong");
    timestamp.textContent = beat.timestamp || "";
    const line = document.createElement("p");
    line.textContent = beat.line || "";
    const visuals = document.createElement("p");
    visuals.textContent = beat.visuals ? `Visuals: ${beat.visuals}` : "";
    item.appendChild(timestamp);
    item.appendChild(line);
    if (beat.visuals) {
      item.appendChild(visuals);
    }
    list.appendChild(item);
  });
  if (list.children.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No beats generated.";
    container.appendChild(empty);
  } else {
    container.appendChild(list);
  }
  container.appendChild(createHighlightedBlock("Call to action", data.cta));
}

function renderListContent(container, data, label) {
  const list = document.createElement("ol");
  const items = Array.isArray(data) ? data : [];
  items.forEach((value, index) => {
    const item = document.createElement("li");
    const heading = document.createElement("strong");
    heading.textContent = `${label} ${index + 1}`;
    const body = document.createElement("p");
    body.textContent = value;
    item.appendChild(heading);
    item.appendChild(body);
    list.appendChild(item);
  });
  if (list.children.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No entries generated.";
    container.appendChild(empty);
  } else {
    container.appendChild(list);
  }
}

function renderInstagramContent(container, data) {
  container.appendChild(createParagraph(data.caption));
  if (Array.isArray(data.hashtags) && data.hashtags.length) {
    const hashtagRow = document.createElement("div");
    hashtagRow.style.display = "flex";
    hashtagRow.style.flexWrap = "wrap";
    hashtagRow.style.gap = "6px";
    data.hashtags.forEach((tag) => {
      const chip = document.createElement("span");
      chip.textContent = tag.startsWith("#") ? tag : `#${tag}`;
      chip.style.padding = "4px 8px";
      chip.style.borderRadius = "999px";
      chip.style.background = "rgba(37, 99, 235, 0.12)";
      chip.style.fontSize = "0.85rem";
      hashtagRow.appendChild(chip);
    });
    container.appendChild(hashtagRow);
  }
}

function renderFacebookContent(container, data) {
  container.appendChild(createParagraph(data.post));
  if (data.prompt) {
    container.appendChild(createHighlightedBlock("Discussion prompt", data.prompt));
  }
}

function renderLinkedInContent(container, data) {
  container.appendChild(createHighlightedBlock("Opening", data.opening));
  container.appendChild(createParagraph(data.insight));
  container.appendChild(createHighlightedBlock("Call to engage", data.cta));
}

function renderPinterestContent(container, data) {
  container.appendChild(createParagraph(data.caption));
  if (Array.isArray(data.keywords) && data.keywords.length) {
    const keywords = document.createElement("p");
    keywords.textContent = `Keywords: ${data.keywords.join(", ")}`;
    container.appendChild(keywords);
  }
}

function renderRedditContent(container, data) {
  const title = document.createElement("strong");
  title.textContent = data.title || "";
  container.appendChild(title);
  container.appendChild(createParagraph(data.body));
}

function renderStoryboardContent(container, data) {
  const list = document.createElement("ol");
  data.prompts?.forEach((prompt) => {
    const item = document.createElement("li");
    item.appendChild(createParagraph(prompt.scene));
    item.appendChild(createParagraph(prompt.prompt));
    list.appendChild(item);
  });
  container.appendChild(list);
}

function renderFallbackContent(container, data) {
  const pre = document.createElement("pre");
  pre.textContent =
    typeof data === "string" ? data : JSON.stringify(data, null, 2);
  container.appendChild(pre);
}

function createHighlightedBlock(label, text) {
  const wrapper = document.createElement("div");
  wrapper.style.padding = "10px 12px";
  wrapper.style.borderRadius = "10px";
  wrapper.style.background = "rgba(37, 99, 235, 0.1)";
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.gap = "6px";

  const title = document.createElement("strong");
  title.textContent = label;
  const body = document.createElement("p");
  body.textContent = text || "--";
  body.style.margin = "0";

  wrapper.appendChild(title);
  wrapper.appendChild(body);
  return wrapper;
}

function createParagraph(text) {
  const p = document.createElement("p");
  p.textContent = text || "";
  return p;
}

function buildPlatformCopy(key, data, entry) {
  if (!data) {
    return "";
  }
  const label = SOCIAL_PLATFORM_LABELS[key] || key;
  const lines = [label];
  switch (key) {
    case "youtubeShort":
      lines.push(`Hook: ${data.hook}`);
      if (data.durationSeconds) {
        lines.push(`Duration: ${data.durationSeconds}s`);
      }
      data.segments?.forEach((segment, index) => {
        lines.push(
          `${index + 1}. ${segment.label || "Beat"}\nVoiceover: ${
            segment.voiceover || ""
          }\nVisuals: ${segment.visuals || ""}`
        );
      });
      lines.push(`CTA: ${data.cta}`);
      break;
    case "tikTok":
      if (data.durationSeconds) {
        lines.push(`Duration: ~${data.durationSeconds}s`);
      }
      data.script?.forEach((beat, index) => {
        lines.push(
          `${index + 1}. ${beat.timestamp || ""} -- ${beat.line || ""}\nVisuals: ${
            beat.visuals || ""
          }`
        );
      });
      lines.push(`CTA: ${data.cta}`);
      break;
    case "xThread":
      (Array.isArray(data) ? data : []).forEach((tweet, index) => {
        lines.push(`Tweet ${index + 1}: ${tweet}`);
      });
      break;
    case "instagram":
      lines.push(`Caption:\n${data.caption}`);
      if (Array.isArray(data.hashtags)) {
        lines.push(`Hashtags: ${data.hashtags.join(" ")}`);
      }
      break;
    case "facebook":
      lines.push(data.post || "");
      if (data.prompt) {
        lines.push(`Prompt: ${data.prompt}`);
      }
      break;
    case "linkedin":
      lines.push(`Opening: ${data.opening}`);
      lines.push(`Insight: ${data.insight}`);
      lines.push(`CTA: ${data.cta}`);
      break;
    case "pinterest":
      lines.push(data.caption || "");
      if (Array.isArray(data.keywords)) {
        lines.push(`Keywords: ${data.keywords.join(", ")}`);
      }
      break;
    case "reddit":
      lines.push(`Title: ${data.title}`);
      lines.push("");
      lines.push(data.body || "");
      break;
    default:
      lines.push(
        typeof data === "string" ? data : JSON.stringify(data, null, 2)
      );
      break;
  }
  if (entry?.tabTitle) {
    lines.unshift(`Source: ${entry.tabTitle} (${entry.tabUrl || "n/a"})`);
  }
  return lines.join("\n");
}

function buildAggregateCopy(entry) {
  const base = entry.outputs?.base || {};
  const lines = [
    `Web2Social output - ${entry.tabTitle || "Untitled page"}`,
    entry.tabUrl || "",
    "",
    "Summary:",
    base.summary || "",
    "",
  ];

  FINAL_OUTPUT_KEYS.forEach((key) => {
    const data = entry.outputs?.social?.[key];
    if (!data) {
      return;
    }
    lines.push("-----");
    lines.push(buildPlatformCopy(key, data, entry));
    lines.push("");
  });

  return lines.join("\n");
}

function updateStatus(message) {
  statusMessageEl.textContent = message;
}

async function loadHistory() {
  const stored = await storageGet(HISTORY_STORAGE_KEY);
  historyEntries = Array.isArray(stored) ? stored : [];
  renderHistory();
}

async function loadSettings() {
  const stored = await storageGet(SETTINGS_STORAGE_KEY);
  const systemPrompt =
    stored?.systemPrompt?.trim() || DEFAULT_SOCIAL_SYSTEM_PROMPT;
  systemPromptEl.value = systemPrompt;
}

async function extractActiveTabText() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id || !tab.url || !/^https?:/i.test(tab.url)) {
    throw new Error("Please open an HTTP(S) page to analyse.");
  }

  const [injection] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => document.body?.innerText ?? "",
  });

  const text =
    typeof injection?.result === "string" ? injection.result.trim() : "";

  if (!text || text === "[object Object]" || text.split(/\s+/).length < 40) {
    throw new Error("Could not extract meaningful text from this page.");
  }

  return { tab, text };
}

function throwIfCancelled() {
  if (cancelRequested) {
    const error = new Error("Workflow cancelled by user.");
    error.isCancelled = true;
    throw error;
  }
}

async function copyToClipboard(text) {
  if (!text) {
    return false;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (error) {
    updateStatus("Clipboard permissions denied.");
    return false;
  }
}

function ensureMeaningfulOutput(label, value) {
  if (value == null) {
    throw new Error(`${label} failed to generate meaningful content.`);
  }
  if (typeof value === "string" && !value.trim()) {
    throw new Error(`${label} returned an empty result.`);
  }
  if (Array.isArray(value) && value.length === 0) {
    throw new Error(`${label} returned no items to use.`);
  }
  if (
    typeof value === "object" &&
    Object.keys(value).length === 0
  ) {
    throw new Error(`${label} returned no data to use.`);
  }
}

async function storageGet(key) {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (items) => {
      resolve(items[key]);
    });
  });
}

async function storageSet(items) {
  return new Promise((resolve) => {
    chrome.storage.local.set(items, resolve);
  });
}

async function storageRemove(key) {
  return new Promise((resolve) => {
    chrome.storage.local.remove(key, resolve);
  });
}

async function fetchGoogleProfile(token) {
  const response = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (!response.ok) {
    throw new Error("Failed to fetch Google profile.");
  }

  return response.json();
}

function generateEntryId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return `entry-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}


