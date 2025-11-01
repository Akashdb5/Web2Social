import { callAiSession, getAiNamespace } from "../sessions.js";
import { deriveLanguagePlan } from "../language.js";
import { formatRawResponse, normaliseText } from "../text.js";

export const DEFAULT_SOCIAL_SYSTEM_PROMPT = [
  "You are Web2Social, an AI content strategist who turns long-form webpages into channel-ready social content.",
  "Respect the unique tone, pacing, and audience expectations for each platform.",
  "Be concrete, specific, and actionable. Avoid generic advice.",
  "Never invent facts that are not supported by the supplied input.",
].join("\n");

export async function requestJsonFromModel({
  session,
  systemPrompt,
  prompt,
  schema,
  plan,
}) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage } = languagePlan;
  const namespace = getAiNamespace("languageModel");

  if (!namespace) {
    return {
      parsed: null,
      raw: "",
      cleaned: "",
    };
  }

  try {
    const response = await callAiSession({
      key: `languageModel:${session}:${resolvedOutputLanguage || "en"}`,
      factory: () =>
        namespace.create({
          systemPrompt,
          outputLanguage: resolvedOutputLanguage,
        }),
      method: "prompt",
      argsVariants: [
        () => [
          prompt,
          {
            responseConstraint: schema,
            omitResponseConstraintInput: true,
          },
        ],
        () => [prompt],
      ],
    });

    const raw = formatRawResponse(response);
    const cleaned = normaliseText(response, "");
    const parsed =
      parseJsonCandidate(cleaned) ??
      parseJsonCandidate(raw);

    return {
      parsed,
      raw,
      cleaned,
    };
  } catch (error) {
    console.warn(`[${session}] AI generation failed`, error);
    return {
      parsed: null,
      raw: "",
      cleaned: "",
    };
  }
}

export function buildSharedContext(context) {
  const sections = [];
  if (context.summary) {
    sections.push("Summary:\n" + context.summary);
  }
  if (context.script) {
    sections.push("Draft script:\n" + context.script);
  }
  if (context.rewrite) {
    sections.push("Short-form script:\n" + context.rewrite);
  }
  if (context.proofread) {
    sections.push("Proofread script:\n" + context.proofread);
  }
  if (context.translation && context.translation !== context.proofread) {
    sections.push("Translated script:\n" + context.translation);
  }
  if (context.scenes) {
    sections.push("Scene beats:\n" + context.scenes);
  }
  if (context.storyboard) {
    sections.push("Storyboard prompts:\n" + context.storyboard);
  }
  return sections.join("\n\n");
}

export function buildSharedPromptHeader({ pageTitle, pageUrl }) {
  return [
    `Page title: ${pageTitle || "Untitled"}`,
    `Page URL: ${pageUrl || "Unknown URL"}`,
  ].join("\n");
}

export function buildFallbackPayload(context = {}) {
  const points = deriveKeyPoints(context, 6);
  const [hook, ...rest] = points;
  const beats = rest.length ? rest : points;
  const caption = ensureString(
    context.summary,
    ensureString(context.pageTitle, "Key highlights")
  );
  const segments = beats.map((point, index) => ({
    label: `Beat ${index + 1}`,
    voiceover: point,
    visuals: `Visualise: ${point}`,
  }));

  const proofed =
    context.translation ||
    context.proofread ||
    context.rewrite ||
    context.script ||
    context.summary ||
    "";

  return {
    youtubeShort: {
      hook:
        hook ||
        "Here's the standout takeaway you need to hear.",
      durationSeconds: 50,
      segments,
      cta: "Tap follow for more quick breakdowns.",
    },
    tikTok: {
      durationSeconds: 25,
      script: segments.map((segment, index) => ({
        timestamp: `${index * 5}-${index * 5 + 5}s`,
        line: segment.voiceover,
        visuals: segment.visuals,
      })),
      cta: "Drop a like if this helps.",
    },
    xThread: points.slice(0, 3).map((point) => truncateForTweet(point)),
    instagram: {
      caption:
        caption ||
        "Here are the highlights you should save.",
      hashtags: ["#socialmedia", "#insights", "#trending"],
    },
    facebook: {
      post:
        proofed ||
        "Just read this and had to share the key takeaways.",
      prompt: "What resonates most with you?",
    },
    linkedin: {
      opening:
        hook ||
        "Leaders need to pay attention to this shift happening right now.",
      insight: beats.join(" "),
      cta: "Curious how you're tackling this—share your approach below.",
    },
    pinterest: {
      caption:
        caption ||
        "Inspiration worth saving for later.",
      keywords: ["ideas", "insight", "howto"],
    },
    reddit: {
      title: truncateForTweet(
        hook || "What do you make of this recent insight?"
      ),
      body:
        proofed ||
        "Just came across this and wanted to get the community's take.",
    },
  };
}

export function deriveKeyPoints(context, maxItems = 5) {
  const source =
    context.translation ||
    context.proofread ||
    context.rewrite ||
    context.script ||
    context.summary ||
    "";

  const sentences = source
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  if (sentences.length > 0) {
    return sentences.slice(0, maxItems);
  }

  const lines = source
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length > 0) {
    return lines.slice(0, maxItems);
  }

  return [];
}

export function ensureString(value, fallback = "") {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : fallback;
  }
  if (value == null) {
    return fallback;
  }
  const coerced = String(value).trim();
  return coerced.length > 0 ? coerced : fallback;
}

export function ensureNumber(value, fallback = null) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export function normaliseList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => ensureString(item)).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,;\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

export function normaliseYoutube(value = {}) {
  const segments = Array.isArray(value.segments) ? value.segments : [];
  return {
    hook: ensureString(value.hook),
    durationSeconds: ensureNumber(value.durationSeconds),
    segments: segments.map((segment, index) => ({
      label: ensureString(segment?.label, `Beat ${index + 1}`),
      voiceover: ensureString(segment?.voiceover),
      visuals: ensureString(segment?.visuals),
    })),
    cta: ensureString(value.cta),
  };
}

export function normaliseTikTok(value = {}) {
  const script = Array.isArray(value.script) ? value.script : [];
  return {
    durationSeconds: ensureNumber(value.durationSeconds),
    script: script.map((beat, index) => ({
      timestamp: ensureString(beat?.timestamp, `${index * 5}-${index * 5 + 5}s`),
      line: ensureString(beat?.line),
      visuals: ensureString(beat?.visuals),
    })),
    cta: ensureString(value.cta),
  };
}

export function normaliseStoryboard(value = {}) {
  const prompts = Array.isArray(value.prompts) ? value.prompts : [];
  return {
    prompts: prompts.map((prompt, index) => ({
      scene: ensureString(prompt?.scene, `Scene ${index + 1}`),
      prompt: ensureString(prompt?.prompt),
    })),
  };
}

export function normaliseXThread(value) {
  return normaliseList(value);
}

export function normaliseInstagram(value = {}) {
  return {
    caption: ensureString(value.caption),
    hashtags: normaliseList(value.hashtags),
  };
}

export function normaliseFacebook(value = {}) {
  return {
    post: ensureString(value.post),
    prompt: ensureString(value.prompt),
  };
}

export function normaliseLinkedIn(value = {}) {
  return {
    opening: ensureString(value.opening),
    insight: ensureString(value.insight),
    cta: ensureString(value.cta),
  };
}

export function normalisePinterest(value = {}) {
  return {
    caption: ensureString(value.caption),
    keywords: normaliseList(value.keywords),
  };
}

export function normaliseReddit(value = {}) {
  return {
    title: ensureString(value.title),
    body: ensureString(value.body),
  };
}

export function truncateForTweet(text, limit = 260) {
  const cleaned = ensureString(text);
  if (cleaned.length <= limit) {
    return cleaned;
  }
  return `${cleaned.slice(0, limit - 1).trim()}…`;
}

function parseJsonCandidate(value) {
  if (!value || typeof value !== "string") {
    return null;
  }
  try {
    return JSON.parse(value);
  } catch (error) {
    const firstBrace = value.indexOf("{");
    const lastBrace = value.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      return null;
    }
    const snippet = value.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(snippet);
    } catch (innerError) {
      try {
        const repaired = snippet.replace(/,\s*([}\]])/g, "$1");
        return JSON.parse(repaired);
      } catch (secondaryError) {
        return null;
      }
    }
  }
}
