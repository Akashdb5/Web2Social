import { callAiSession, getAiNamespace } from "./sessions.js";
import { deriveLanguagePlan } from "./language.js";
import { normaliseText, formatRawResponse } from "./text.js";

export async function draftScript(summary, pageTitle, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const { resolvedOutputLanguage, expectedInputLanguages = [], expectedContextLanguages = [] } =
    languagePlan;

  const key = `writer:${expectedInputLanguages.join("+") || "auto"}:${resolvedOutputLanguage}`;
  const prompt = [
    "Turn the following bullet summary into a 60-second vertical video script.",
    "Keep it conversational, energetic, and include a strong hook in the first line.",
    "Wrap up with a clear call to action.",
    "",
    `Page title: ${pageTitle || "Untitled"}`,
    "Summary:",
    summary,
  ].join("\n");

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("writer").create({
        tone: "casual",
        format: "markdown",
        outputLanguage: resolvedOutputLanguage,
        expectedInputLanguages,
        expectedContextLanguages,
      }),
    method: "write",
    argsVariants: [
      () => [
        prompt,
        {
          outputLanguage: resolvedOutputLanguage,
        },
      ],
      () => [prompt],
    ],
  });

  // console.debug("[Writer] raw response:", response);
  const cleaned = normaliseText(response, "");
  const raw = formatRawResponse(response);
  const value = cleaned || manualScript(summary, pageTitle);

  return {
    value,
    raw,
  };
}

function manualScript(summary, pageTitle) {
  const bullets = summary
    .split(/\n+/)
    .map((b) => b.replace(/^[\-\*\d\.\)\(]+\s*/, "").trim())
    .map((b) => b.replace(/\[object Object\]/gi, "").trim())
    .filter(Boolean);

  const hook = bullets[0] || "Here's what you need to know in 60 seconds.";
  const keyPoints = bullets.slice(1, 4);
  const outro = "Hit follow for more quick breakdowns.";

  const lines = [
    `# ${pageTitle || "Quick Breakdown"}`,
    "",
    `**Hook:** ${hook}`,
    "",
    "**Key Points:**",
    ...(keyPoints.length
      ? keyPoints.map((point, index) => `${index + 1}. ${point}`)
      : ["1. Key insight from the article.", "2. Why it matters for you.", "3. What to do next."]),
    "",
    `**Outro:** ${outro}`,
  ];

  return lines.join("\n");
}
