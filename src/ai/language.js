export const SUPPORTED_LANGUAGES = new Set(["en"]);
export const TARGET_OUTPUT_LANGUAGE = "en";

export function normaliseLanguageCode(code) {
  if (typeof code !== "string") {
    return null;
  }
  const trimmed = code.trim().toLowerCase();
  if (!/^[a-z]{2}(?:-[a-z]{2})?$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function resolveLanguage(preferred, fallback = TARGET_OUTPUT_LANGUAGE) {
  const preferredNormalised = normaliseLanguageCode(preferred);
  if (preferredNormalised && SUPPORTED_LANGUAGES.has(preferredNormalised)) {
    return preferredNormalised;
  }

  const fallbackNormalised = normaliseLanguageCode(fallback);
  if (fallbackNormalised && SUPPORTED_LANGUAGES.has(fallbackNormalised)) {
    return fallbackNormalised;
  }

  return TARGET_OUTPUT_LANGUAGE;
}

export function pickSupportedLanguages(...codes) {
  const seen = new Set();
  const list = [];
  codes.forEach((code) => {
    const normalised = normaliseLanguageCode(code);
    if (normalised && SUPPORTED_LANGUAGES.has(normalised) && !seen.has(normalised)) {
      seen.add(normalised);
      list.push(normalised);
    }
  });
  return list;
}

export function deriveLanguagePlan({ inputLanguage, outputLanguage } = {}) {
  const resolvedOutputLanguage = resolveLanguage(outputLanguage);
  const normalisedInput = normaliseLanguageCode(inputLanguage);
  const resolvedInputLanguage =
    normalisedInput && SUPPORTED_LANGUAGES.has(normalisedInput) ? normalisedInput : undefined;
  const expectedInputLanguages = pickSupportedLanguages(
    resolvedInputLanguage,
    resolvedOutputLanguage
  );
  const expectedContextLanguages =
    expectedInputLanguages.length > 0 ? expectedInputLanguages : [resolvedOutputLanguage];

  return {
    resolvedInputLanguage,
    resolvedOutputLanguage,
    expectedInputLanguages,
    expectedContextLanguages,
  };
}
