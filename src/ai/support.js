import { getAiNamespace } from "./sessions.js";

export const BASE_AI_FLAGS = [
  "chrome://flags/#optimization-guide-on-device-model",
  "chrome://flags/#on-device-model",
];

export const API_FLAG_MAP = {
  languageModel: "chrome://flags/#prompt-api-for-gemini-nano",
  summarizer: "chrome://flags/#summarizer-api-for-gemini-nano",
  writer: "chrome://flags/#writer-api-for-gemini-nano",
  rewriter: "chrome://flags/#rewriter-api-for-gemini-nano",
  proofreader: "chrome://flags/#proofreader-api-for-gemini-nano",
  translator: "chrome://flags/#translator-api-for-gemini-nano",
  languageDetector: "chrome://flags/#language-detection-api-for-gemini-nano",
};

export const REQUIRED_AI_APIS = ["summarizer", "writer", "languageModel"];
export const OPTIONAL_AI_APIS = ["rewriter", "proofreader", "translator", "languageDetector"];

export async function ensureAiSupport(statusCallback, existingCache) {
  const hasAiSurface =
    typeof globalThis.ai !== "undefined" ||
    REQUIRED_AI_APIS.some((name) => typeof getAiNamespace(name) !== "undefined");

  if (!hasAiSurface) {
    const guidance = buildAiSupportErrorMessage(["api-surface"]);
    console.warn(guidance);
    const err = new Error(
      "Chrome's on-device Gemini Nano surface is not available in this context."
    );
    err.name = "AiSupportError";
    throw err;
  }

  if (existingCache) {
    const missingRequired = REQUIRED_AI_APIS.filter(
      (name) => !existingCache[name]?.supported
    );
    if (missingRequired.length > 0) {
      const guidance = buildAiSupportErrorMessage(missingRequired, existingCache);
      console.warn(guidance);
      throw buildSupportError(missingRequired, existingCache);
    }
    return existingCache;
  }

  const support = {};
  const apisToCheck = [...REQUIRED_AI_APIS, ...OPTIONAL_AI_APIS];

  for (const name of apisToCheck) {
    const api = getAiNamespace(name);
    support[name] = await checkSupportState(name, api);
  }

  const missingRequired = REQUIRED_AI_APIS.filter(
    (name) => !support[name]?.supported
  );

  if (missingRequired.length > 0) {
    const guidance = buildAiSupportErrorMessage(missingRequired, support);
    console.warn(guidance);
    throw buildSupportError(missingRequired, support);
  }

  if (typeof statusCallback === "function") {
    const pendingDownloads = REQUIRED_AI_APIS.filter(
      (name) => support[name]?.availability === "after-download"
    );
    if (pendingDownloads.length > 0) {
      statusCallback(
        `Downloading on-device models for ${pendingDownloads
          .map(capitalise)
          .join(", ")}... Keep Chrome open until the models finish installing.`
      );
    }
  }

  return support;
}

export async function checkSupportState(name, api) {
  const info = {
    supported: false,
    availability: "unavailable",
    raw: null,
    error: null,
  };

  if (!api) {
    info.error = new Error("API surface not exposed");
    return info;
  }

  if (typeof api.isSupported === "function") {
    try {
      const result = await api.isSupported();
      info.raw = result;
      const { supported, availability } = normaliseSupportResult(result);
      info.supported = supported;
      info.availability = availability;
      return info;
    } catch (error) {
      info.error = error;
      return info;
    }
  }

  if (typeof api.availability === "function") {
    try {
      const result = await api.availability();
      info.raw = result;
      const { supported, availability } = normaliseSupportResult(result);
      info.supported = supported;
      info.availability = availability;
      return info;
    } catch (error) {
      info.error = error;
      return info;
    }
  }

  info.supported = true;
  info.availability = "unknown";
  return info;
}

export function normaliseSupportResult(result) {
  if (typeof result === "boolean") {
    return { supported: result, availability: result ? "readily" : "unavailable" };
  }

  if (typeof result === "string") {
    const unavailableStates = new Set(["no", "not-available", "unsupported"]);
    return {
      supported: !unavailableStates.has(result.toLowerCase()),
      availability: result,
    };
  }

  if (result && typeof result === "object") {
    let supported =
      result.supported ?? result.isSupported ?? result.available ?? null;
    let availability = result.availability ?? result.status ?? null;

    if (availability && supported == null) {
      const unavailableStates = new Set(["no", "not-available", "unsupported"]);
      supported = !unavailableStates.has(String(availability).toLowerCase());
    }

    if (supported == null) {
      supported = Boolean(result.value ?? result.ready ?? result.installed);
    }

    if (!availability) {
      availability = supported ? "readily" : "unavailable";
    }

    return { supported: Boolean(supported), availability };
  }

  return { supported: Boolean(result), availability: "unknown" };
}

export function buildSupportError(missingFeatures, supportMap) {
  const summaries = missingFeatures.map((feature) => {
    const info = supportMap?.[feature];
    if (!info) {
      return `${capitalise(feature)}: no support data returned.`;
    }
    const base = `${capitalise(feature)}: supported=${info.supported}, availability=${info.availability}`;
    if (info.error) {
      const message = info.error?.message || String(info.error);
      return `${base}, error=${message}`;
    }
    if (info.raw && typeof info.raw === "string") {
      return `${base}, raw="${info.raw}"`;
    }
    return base;
  });

  const err = new Error(
    `Chrome built-in AI missing required capabilities. ${summaries.join(" | ")}`
  );
  err.name = "AiSupportError";
  err.supportReport = supportMap;
  return err;
}

export function buildAiSupportErrorMessage(missingFeatures, supportMap) {
  const requiredFlags = new Set(BASE_AI_FLAGS);
  missingFeatures.forEach((feature) => {
    const flag = API_FLAG_MAP[feature];
    if (flag) {
      requiredFlags.add(flag);
    }
  });

  const lead =
    missingFeatures[0] === "api-surface"
      ? "Chrome's on-device Gemini Nano APIs are disabled."
      : `Missing support for: ${missingFeatures.map(capitalise).join(", ")}.`;

  const lines = [lead, ""];

  if (supportMap) {
    lines.push("Current availability report:");
    const ordered = [...REQUIRED_AI_APIS, ...OPTIONAL_AI_APIS];
    for (const name of ordered) {
      const info = supportMap[name];
      if (!info) {
        continue;
      }
      const availability = info.availability ?? "unknown";
      const status = info.supported ? "available" : "unavailable";
      const extra =
        info.error && info.error.message
          ? ` (error: ${info.error.message})`
          : info.error
          ? ` (error: ${info.error})`
          : "";
      lines.push(`- ${capitalise(name)}: ${status} (${availability})${extra}`);
    }
    lines.push("");
    lines.push(
      'If you see "after-download", keep Chrome running and connected to Wi-Fi until the model finishes downloading.'
    );
    lines.push(
      'If availability stays "no", verify the flags are enabled and that this device meets Gemini Nano requirements (64-bit, modern CPU, 16 GB RAM).'
    );
    lines.push("");
  }

  lines.push("To enable built-in AI:");
  lines.push("1. Install or update to Chrome Canary 127 or later.");
  lines.push("2. Visit each flag below, set it to Enabled, then restart Chrome:");
  for (const flag of requiredFlags) {
    lines.push(`   - ${flag}`);
  }
  lines.push("3. Re-open Web2Shorts and run the workflow again.");
  lines.push("");
  lines.push("For doc links, see https://developer.chrome.com/docs/ai/session-management.");

  return lines.join("\n");
}

function capitalise(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
