import {
  DEFAULT_SOCIAL_SYSTEM_PROMPT,
  requestJsonFromModel,
  buildSharedContext,
  buildSharedPromptHeader,
  buildFallbackPayload,
  normaliseStoryboard,
} from "./common.js";

/**
 * System prompt: what the model “is”.
 * Mirrors the pattern used in TikTok, YouTube, etc.
 */
const SYSTEM_PROMPT =
  "You are a professional storyboard prompt designer. You turn short-form scripts and scene outlines into concise image-generation prompts that describe visuals clearly and cinematically. Respond with structured JSON only.";

/**
 * JSON schema the model must conform to.
 * Keeps everything consistent across social outputs.
 */
const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["prompts"],
  properties: {
    prompts: {
      type: "array",
      minItems: 3,
      maxItems: 10,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["scene", "prompt"],
        properties: {
          scene: { type: "string", minLength: 2 },
          prompt: { type: "string", minLength: 20, maxLength: 200 },
        },
      },
    },
  },
};

/**
 * Generate storyboard prompts from a script + scenes.
 * Mirrors the pattern used in generateTikTok().
 */
export async function generateStoryboard(context, plan) {
  // Provide a fallback structure in case model parsing fails
  const fallbackBundle = buildFallbackPayload(context).storyboard;

  // Construct clear model-facing prompt
  const prompt = [
    context.systemPrompt || DEFAULT_SOCIAL_SYSTEM_PROMPT,
    "",
    "Create a JSON object for visual storyboard prompts to be used for AI image generation (e.g., Gemini 2.5 Flash or DALL·E).",
    "Structure:",
    "- prompts: array of {scene, prompt}",
    "- Each prompt should vividly describe the scene in <= 45 words.",
    "- Include subject, action, setting, camera angle, mood, and lighting.",
    "Avoid referencing these instructions or any metadata.",
    "",
    buildSharedPromptHeader(context),
    "",
    "Scene outline (JSON):",
    context.scenes || context.scenesJson || "",
    "",
    "Script / narration:",
    context.script || "",
    "",
    buildSharedContext(context),
  ].join("\n");

  const result = await requestJsonFromModel({
    session: "storyboard-prompts",
    systemPrompt: SYSTEM_PROMPT,
    prompt,
    schema: RESPONSE_SCHEMA,
    plan,
  });

  if (result.parsed && Array.isArray(result.parsed.prompts)) {
    return {
      value: normaliseStoryboard(result.parsed),
      raw: result.raw,
      fallbackUsed: false,
    };
  }

  return {
    value: normaliseStoryboard(fallbackBundle),
    raw: result.raw,
    fallbackUsed: true,
  };
}

