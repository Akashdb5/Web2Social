import { callAiSession, getAiNamespace } from "./sessions.js";
import { deriveLanguagePlan } from "./language.js";
import { normaliseText, formatRawResponse } from "./text.js";

const PROOFREADER_FALLBACK_SYSTEM_PROMPT =
  "You are a Veo 3.1 storyboard editor who polishes scripts and returns concise scene beats.";

const VEO_PROOFREAD_INSTRUCTIONS = [
  "Polish the narration for Veo 3.1 video generation.",
  "Return Markdown with an overview and a numbered scene timeline suitable for storyboard imports.",
  "Structure the response exactly as follows:",
  "## Overview",
  "- Format: Vertical 9:16",
  "- Duration: <= 60 seconds",
  "- Tone: Energetic, conversational",
  "- Audience: Social video viewers",
  "## Scene Timeline",
  "Provide 4-6 scenes. For each scene output a heading `### Scene {index}: {5-word hook} ({duration}s)` and four bullet lines:",
  "- Visuals: concise description of on-screen action",
  "- Camera: movement or framing guidance",
  "- Audio: polished narration <= 20 words",
  "- On-screen text: short text cue <= 8 words",
  "Keep each scene duration between 4 and 10 seconds and keep the total under 60 seconds.",
  "Do not add extra commentary or apologise; assume the input is valid.",
].join("\n");

export async function proofreadScript(script, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage } = languagePlan;

  if (!getAiNamespace("proofreader")) {
    return proofreadScriptFallback(script, languagePlan);
  }

  const key = `proofreader:${resolvedOutputLanguage}`;

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("proofreader").create({
        outputLanguage: resolvedOutputLanguage,
        expectedInputLanguages: [resolvedOutputLanguage],
        expectedContextLanguages: [resolvedOutputLanguage],
      }),
    method: "proofread",
    argsVariants: [
      () => [
        script,
        {
          instructions: VEO_PROOFREAD_INSTRUCTIONS,
          outputLanguage: resolvedOutputLanguage,
        },
      ],
      () => [script],
    ],
  });

  const resolved = normaliseText(response, script);
  const cleaned = await ensureReadableProofread(resolved, script);
  return {
    value: cleaned,
    raw: formatRawResponse(response),
  };
}

export async function proofreadScriptFallback(script, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage } = languagePlan;
  const key = `languageModel:proofread:${resolvedOutputLanguage}`;

  const directive = [
    "You are polishing a narration for Veo 3.1 video generation.",
    VEO_PROOFREAD_INSTRUCTIONS,
    "",
    script,
  ].join("\n");

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("languageModel").create({
        systemPrompt: PROOFREADER_FALLBACK_SYSTEM_PROMPT,
        outputLanguage: resolvedOutputLanguage,
      }),
    method: "prompt",
    argsVariants: [
      () => [
        directive,
        {
          outputLanguage: resolvedOutputLanguage,
        },
      ],
      () => [directive],
    ],
  });

  const resolved = normaliseText(response, script);
  // console.debug("[Proofreader Fallback] raw response:", response);
  const cleaned = await ensureReadableProofread(resolved, script);
  return {
    value: cleaned,
    raw: formatRawResponse(response),
  };
}

async function ensureReadableProofread(result, originalScript) {
  if (!result) {
    return originalScript;
  }

  return result;
}
