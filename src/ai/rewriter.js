import { callAiSession, getAiNamespace } from "./sessions.js";
import { deriveLanguagePlan } from "./language.js";
import { normaliseText, formatRawResponse } from "./text.js";

const FALLBACK_SYSTEM_PROMPT =
  "You are an energetic video coach focused on punchy short-form scripts.";

export async function punchUpScript(script, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage, expectedInputLanguages = [], expectedContextLanguages = [] } =
    languagePlan;

  if (!getAiNamespace("rewriter")) {
    return punchUpScriptFallback(script, languagePlan);
  }

  const key = `rewriter:${expectedContextLanguages.join("+") || "default"}:${resolvedOutputLanguage}`;

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("rewriter").create({
        tone: "more-casual",
        outputLanguage: resolvedOutputLanguage,
        expectedInputLanguages: expectedInputLanguages.length
          ? expectedInputLanguages
          : [resolvedOutputLanguage],
        expectedContextLanguages: expectedContextLanguages.length
          ? expectedContextLanguages
          : [resolvedOutputLanguage],
      }),
    method: "rewrite",
    argsVariants: [
      () => [
        script,
        {
          instructions:
            "Revise this script for a 60-second YouTube Short. Use punchy sentences, no more than 6 sections, and suggest on-screen text cues in parentheses.",
          outputLanguage: resolvedOutputLanguage,
        },
      ],
      () => [script],
    ],
  });

  // console.debug("[Rewriter] raw response:", response);
  const cleaned = normaliseText(response, script);
  const raw = formatRawResponse(response);
  return {
    value: cleaned || script,
    raw,
  };
}

export async function punchUpScriptFallback(script, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage } = languagePlan;
  const key = `languageModel:rewrite:${resolvedOutputLanguage}`;

  const directive = [
    "Act as a short-form video coach.",
    "Rewrite the following script for a 60-second vertical video.",
    "Keep the tone energetic, split into concise sections, and add on-screen text cues in parentheses.",
    "Return only the revised script.",
    "",
    script,
  ].join("\n");

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("languageModel").create({
        systemPrompt: FALLBACK_SYSTEM_PROMPT,
        outputLanguage: resolvedOutputLanguage,
      }),
    method: "prompt",
    argsVariants: [
      () => [
        {
          input: directive,
          outputLanguage: resolvedOutputLanguage,
        },
      ],
      () => [
        directive,
        {
          outputLanguage: resolvedOutputLanguage,
        },
      ],
    ],
  });

  // console.debug("[Rewriter Fallback] raw response:", response);
  const cleaned = normaliseText(response, script);
  const raw = formatRawResponse(response);
  return {
    value: cleaned || script,
    raw,
  };
}
