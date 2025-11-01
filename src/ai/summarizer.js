import { callAiSession, getAiNamespace } from "./sessions.js";
import { deriveLanguagePlan } from "./language.js";
import { normaliseText, formatRawResponse } from "./text.js";

export const SUMMARIZER_SHARED_CONTEXT =
  "Summaries power a Web2Shorts workflow that creates short-form video scripts.";

const CHUNK_CHAR_LIMIT = 2800;
const CHUNK_OVERLAP = 300;
export async function summarizeText(text, plan) {
  const languagePlan = plan ?? deriveLanguagePlan();
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) {
    return {
      value: "No readable text found to summarise.",
      raw: "",
    };
  }

  const initialChunks = chunkText(trimmed, CHUNK_CHAR_LIMIT, CHUNK_OVERLAP);
  const rawOutputs = [];
  const firstPassSummaries = [];
  for (const chunk of initialChunks) {
    const summaryResult = await summarizeChunk(chunk, languagePlan);
    rawOutputs.push(summaryResult.raw);
    if (summaryResult.value) {
      firstPassSummaries.push(summaryResult.value);
    }
  }
  if (firstPassSummaries.length === 0) {
    const fallbackResult = await summarizeChunk(trimmed, languagePlan);
    rawOutputs.push(fallbackResult.raw);
    return {
      value: fallbackResult.value,
      raw: mergeRawOutputs(rawOutputs),
    };
  }
  if (firstPassSummaries.length === 1) {
    return {
      value: firstPassSummaries[0],
      raw: mergeRawOutputs(rawOutputs),
    };
  }
  const finalValue = await recursiveSummaries(firstPassSummaries, languagePlan, rawOutputs);
  return {
    value: finalValue,
    raw: mergeRawOutputs(rawOutputs),
  };
}

async function recursiveSummaries(parts, languagePlan, rawOutputs) {
  if (parts.length === 1) {
    return parts[0];
  }

  const combinedSections = [];
  let buffer = "";

  for (const part of parts) {
    const candidate = buffer.length
      ? `${buffer}\n\n${part}`
      : part;
    if (candidate.length > CHUNK_CHAR_LIMIT && buffer) {
      combinedSections.push(buffer.trim());
      buffer = part;
    } else {
      buffer = candidate;
    }
  }
  if (buffer.trim()) {
    combinedSections.push(buffer.trim());
  }

  const nextPass = [];
  for (const section of combinedSections) {
    const sectionResult = await summarizeChunk(section, languagePlan);
    rawOutputs.push(sectionResult.raw);
    nextPass.push(sectionResult.value);
  }

  const filtered = nextPass
    .map((entry) => (entry ? entry.trim() : ""))
    .filter(Boolean);

  if (filtered.length === 0) {
    return combinedSections.join("\n\n").trim();
  }

  return recursiveSummaries(filtered, languagePlan, rawOutputs);
}

async function summarizeChunk(chunk, languagePlan) {
  const {
    resolvedInputLanguage,
    resolvedOutputLanguage,
    expectedInputLanguages = [],
    expectedContextLanguages = [],
  } = languagePlan;

  const key = `summarizer:${expectedInputLanguages.join("+") || "auto"}:${resolvedOutputLanguage}`;
  const summarizeOptions = {
    context: "Summarise the article for a Web2Shorts video script.",
    outputLanguage: resolvedOutputLanguage || "en",
  };

  const response = await callAiSession({
    key,
    factory: () =>
      getAiNamespace("summarizer").create({
        type: "teaser",
        format: "plain-text",
        length: "long",
        outputLanguage: resolvedOutputLanguage,
        expectedInputLanguages,
        expectedContextLanguages,
        sharedContext: SUMMARIZER_SHARED_CONTEXT,
      }),
    method: "summarize",
    argsVariants: [
      () => [chunk, summarizeOptions],
    ],
  });

  // console.debug(
  //   `[Summarizer] chunk length=${chunk.length}, raw response:`,
  //   response
  // );

  let cleaned = normaliseText(response, "");
  let rawString = formatRawResponse(response);
  if (!cleaned) {
    console.warn("[Summarizer] Empty summary detected. Using fallback.");
    cleaned = manualSummary(chunk);
    rawString = rawString
      ? `${rawString}\n\n[Manual fallback applied]`
      : "[Manual fallback applied]";
  }
  return {
    value: cleaned,
    raw: rawString,
  };
}

function chunkText(text, limit, overlap) {
  const sections = text
    .split(/\n{2,}/)
    .map((section) => section.trim())
    .filter(Boolean);

  if (sections.length === 0) {
    return [text];
  }

  const chunks = [];
  let buffer = "";

  for (const section of sections) {
    const candidate = buffer.length
      ? `${buffer}\n\n${section}`
      : section;
    if (candidate.length > limit && buffer) {
      chunks.push(buffer.trim());
      buffer = section;
    } else {
      buffer = candidate;
    }
  }

  if (buffer.trim()) {
    chunks.push(buffer.trim());
  }

  if (overlap > 0 && chunks.length > 1) {
    for (let i = 1; i < chunks.length; i++) {
      const previous = chunks[i - 1];
      const overlapText = previous.slice(-overlap);
      chunks[i] = `${overlapText}\n\n${chunks[i]}`.trim();
    }
  }

  return chunks;
}

function manualSummary(text, maxItems = 5) {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.replace(/\[object Object\]/gi, "").trim())
    .filter(Boolean);

  if (sentences.length === 0) {
    const paragraphs = cleaned
      .split(/\n+/)
      .map((p) => p.replace(/\[object Object\]/gi, "").trim())
      .filter(Boolean);
    if (paragraphs.length === 0) {
      return cleaned.slice(0, 280);
    }
    return paragraphs
      .slice(0, maxItems)
      .map((p) => `- ${p}`)
      .join("\n");
  }

  const bullets = sentences
    .slice(0, maxItems)
    .map((sentence) => `- ${sentence}`)
    .join("\n");

  return bullets || cleaned.slice(0, 280);
}

function mergeRawOutputs(rawOutputs) {
  return rawOutputs
    .filter(Boolean)
    .join("\n\n-----\n\n");
}
