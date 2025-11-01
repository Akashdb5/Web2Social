import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseInstagram,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You craft engaging Instagram captions with on-brand hashtags. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["caption", "hashtags"],
  properties: {
    caption: { type: "string", minLength: 24 },
    hashtags: {
      type: "array",
      minItems: 5,
      maxItems: 7,
      items: {
        type: "string",
        pattern: "^#?[A-Za-z0-9_]{2,30}$",
      },
    },
  },
};

export async function generateInstagram(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).instagram;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Create a JSON object with:",
    '- caption: storytelling, emotionally resonant, and formatted for Instagram (no markdown).',
    "- hashtags: 5-7 relevant tags as plain strings (without spaces).",
    "Hashtags may already include the # symbol; if not, add it. Do not add commentary.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "instagram-caption",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normaliseInstagram(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseInstagram(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
