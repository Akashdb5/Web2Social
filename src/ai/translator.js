import { callAiSession, getAiNamespace } from "./sessions.js";
import { deriveLanguagePlan, normaliseLanguageCode, resolveLanguage } from "./language.js";
import { normaliseText, formatRawResponse } from "./text.js";

export async function translateText(text, sourceLanguage, targetLanguage) {
  const resolvedSource = normaliseLanguageCode(sourceLanguage);
  const resolvedTarget = resolveLanguage(targetLanguage);

  if (!getAiNamespace("translator")) {
    return {
      value: text,
      raw: "",
    };
  }

  const key = `translator:${resolvedSource || "auto"}->${resolvedTarget}`;

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("translator").create({
        sourceLanguage: resolvedSource || undefined,
        targetLanguage: resolvedTarget,
      }),
    method: "translate",
    argsVariants: [
      () => [{ input: text, targetLanguage: resolvedTarget }],
      () => [
        text,
        {
          targetLanguage: resolvedTarget,
        },
      ],
    ],
  });

  // console.debug("[Translator] raw response:", response);
  const cleaned = normaliseText(response, text);
  return {
    value: cleaned,
    raw: formatRawResponse(response),
  };
}

export async function translateWithPlan(text, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  return translateText(
    text,
    languagePlan.resolvedInputLanguage,
    languagePlan.resolvedOutputLanguage
  );
}


