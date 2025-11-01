import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseReddit,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You write authentic, discussion-friendly Reddit posts. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "body"],
  properties: {
    title: { type: "string", minLength: 12, maxLength: 120 },
    body: { type: "string", minLength: 60 },
  },
};

export async function generateReddit(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).reddit;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Return a JSON object with:",
    "- title: hook that invites discussion, no clickbait.",
    "- body: friendly, community-style text post with paragraph breaks. No self-promotion.",
    "Avoid markdown headings beyond simple paragraph spacing. No commentary outside the JSON.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "reddit-post",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normaliseReddit(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseReddit(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
