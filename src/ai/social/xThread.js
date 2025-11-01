import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseXThread,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You are a strategist writing concise, high-signal X (Twitter) threads. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tweets"],
  properties: {
    tweets: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: {
        type: "string",
        minLength: 30,
        maxLength: 280,
      },
    },
  },
};

export async function generateXThread(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).xThread;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Write a JSON object with a single property `tweets`, containing 1-3 tweets (each under 280 characters).",
    "Tweets must be punchy, informative, and may include tasteful emoji or hashtags.",
    "Do not include markdown or commentary outside of the JSON.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "x-thread",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed?.tweets) {
    return {
      value: normaliseXThread(result.parsed.tweets),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseXThread(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
