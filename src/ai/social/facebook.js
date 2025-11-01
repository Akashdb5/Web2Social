import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseFacebook,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You write friendly, community-driven Facebook posts. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["post", "prompt"],
  properties: {
    post: { type: "string", minLength: 40 },
    prompt: { type: "string", minLength: 8 },
  },
};

export async function generateFacebook(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).facebook;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Return a JSON object with:",
    "- post: a conversational paragraph summarising the main takeaway, optionally using emoji.",
    "- prompt: a question, link mention, or invitation for discussion.",
    "Do not include markdown or surrounding commentary.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "facebook-post",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normaliseFacebook(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseFacebook(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
