import { callAiSession, getAiNamespace } from "./sessions.js";
import { deriveLanguagePlan } from "./language.js";
import { normaliseScenes, formatRawResponse } from "./text.js";

const SCENE_SYSTEM_PROMPT =
  "You are a precise video director. Always respond with valid minified JSON unless instructed otherwise.";
const SCENE_RESPONSE_SCHEMA = {
  type: "array",
  minItems: 3,
  maxItems: 8,
  items: {
    type: "object",
    additionalProperties: false,
    required: ["index", "caption", "narration", "durationSeconds"],
    properties: {
      index: { type: "integer", minimum: 1 },
      caption: { type: "string", minLength: 1, maxLength: 120 },
      narration: { type: "string", minLength: 1 },
      durationSeconds: { type: "integer", minimum: 1, maximum: 15 },
    },
  },
};
export async function buildScenes(script, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage } = languagePlan;
  const key = `languageModel:scenes:${resolvedOutputLanguage}`;

  const directive = [
    "Create a JSON array describing 4-6 short scenes for a vertical video.",
    "Each item must include: index (number), caption (string <= 80 chars), narration (string), durationSeconds (integer).",
    "Base the scenes on the following script:",
    script,
  ].join("\n\n");

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("languageModel").create({
        systemPrompt: SCENE_SYSTEM_PROMPT,
        outputLanguage: resolvedOutputLanguage,
      }),
    method: "prompt",
    argsVariants: [
      () => [
        directive,
        {
          responseConstraint: SCENE_RESPONSE_SCHEMA,
          omitResponseConstraintInput: true,
        },
      ],
      () => [
        directive,
      ],
      ],
  });

  // console.debug("[Scene Planner] raw response:", response);
  return {
    value: normaliseScenes(response),
    raw: formatRawResponse(response),
  };
}


