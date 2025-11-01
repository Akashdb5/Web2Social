import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseYoutube,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You are a vertical video editor who specialises in YouTube Shorts. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["hook", "durationSeconds", "segments", "cta"],
  properties: {
    hook: { type: "string", minLength: 8 },
    durationSeconds: { type: "number", minimum: 30, maximum: 70 },
    segments: {
      type: "array",
      minItems: 3,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "voiceover", "visuals"],
        properties: {
          label: { type: "string", minLength: 3 },
          voiceover: { type: "string", minLength: 8 },
          visuals: { type: "string", minLength: 8 },
        },
      },
    },
    cta: { type: "string", minLength: 8 },
  },
};

export async function generateYoutubeShort(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).youtubeShort;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Create a JSON object describing a 45-60 second YouTube Short script.",
    "Structure:",
    "- hook: strong first line that grabs attention.",
    "- durationSeconds: approximate run time.",
    "- segments: ordered array where each item has {label, voiceover, visuals}.",
    "- cta: action-oriented closing line.",
    "Keep the tone energetic, specific, and aligned with the supplied context. Do not include markdown.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "youtube-short",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normaliseYoutube(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseYoutube(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
