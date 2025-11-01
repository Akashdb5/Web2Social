import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseTikTok,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You are a short-form creator who specialises in high-energy TikTok videos. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["durationSeconds", "script", "cta"],
  properties: {
    durationSeconds: { type: "number", minimum: 10, maximum: 40 },
    cta: { type: "string", minLength: 6 },
    script: {
      type: "array",
      minItems: 3,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["timestamp", "line", "visuals"],
        properties: {
          timestamp: { type: "string", minLength: 2, maxLength: 12 },
          line: { type: "string", minLength: 6 },
          visuals: { type: "string", minLength: 6 },
        },
      },
    },
  },
};

export async function generateTikTok(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).tikTok;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Create a JSON object for a 15-30 second TikTok script.",
    "Structure:",
    "- durationSeconds: approximate run time.",
    "- script: ordered beats with {timestamp, line, visuals}. Use conversational, trend-aware language.",
    "- cta: end with a playful call to action.",
    "Keep lines tight and energetic. Avoid markdown. Do not reference these instructions.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "tiktok-script",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normaliseTikTok(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseTikTok(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
