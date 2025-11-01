import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normalisePinterest,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You write visually descriptive Pinterest pin captions. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["caption", "keywords"],
  properties: {
    caption: { type: "string", minLength: 20, maxLength: 160 },
    keywords: {
      type: "array",
      minItems: 3,
      maxItems: 5,
      items: {
        type: "string",
        minLength: 2,
        maxLength: 40,
      },
    },
  },
};

export async function generatePinterest(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).pinterest;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Return a JSON object with:",
    "- caption: 1-2 sentences focusing on inspiration, aesthetics, or how-to framing.",
    "- keywords: 3-5 SEO-friendly tags (no #).",
    "Keep tone descriptive and saveable. Do not include markdown.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "pinterest-pin",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normalisePinterest(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normalisePinterest(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
