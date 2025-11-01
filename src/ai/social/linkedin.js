import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  normaliseLinkedIn,
  buildFallbackPayload,
} from "./common.js";

const SYSTEM_PROMPT =
  "You craft professional, insight-driven LinkedIn posts. Respond with structured JSON only.";

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["opening", "insight", "cta"],
  properties: {
    opening: { type: "string", minLength: 20 },
    insight: { type: "string", minLength: 40 },
    cta: { type: "string", minLength: 12 },
  },
};

export async function generateLinkedIn(context, plan) {
  const fallbackBundle = buildFallbackPayload(context).linkedin;

  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Return a JSON object with:",
    "- opening: authoritative lead sentence hook.",
    "- insight: key takeaway or practical analysis for professionals.",
    "- cta: invitation for engagement (question, prompt to comment, etc.).",
    "Avoid emoji overload; stay concise and high-signal.",
    "",
    buildSharedPromptHeader(context),
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "linkedin-post",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed) {
    return {
      value: normaliseLinkedIn(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseLinkedIn(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}
