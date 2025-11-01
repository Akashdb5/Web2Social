import { callAiSession, getAiNamespace } from "./sessions.js";

export async function detectLanguageFromText(text) {
  const namespace = getAiNamespace("languageDetector");
  if (!namespace) {
    return { language: "unknown", confidence: 0 };
  }

  try {
    const detection = await callAiSession({
      key: "languageDetector",
      factory: () => namespace.create(),
      method: "detect",
      argsVariants: [
        () => [{ input: text }],
        () => [text],
      ],
    });

    if (Array.isArray(detection) && detection.length > 0) {
      return detection[0];
    }
    return detection;
  } catch (error) {
    console.warn("Language detection failed", error);
    return { language: "unknown", confidence: 0 };
  }
}
