import { callAiSession, getAiNamespace } from "./sessions.js";

const LANGUAGE_MODEL_CONTEXT =
  "You are a transcription assistant. Convert spoken audio into accurate, well-punctuated plain text.";

const PROMPT_EXPECTED_INPUTS = [
  { type: "audio" },
  { type: "text", languages: ["en"] },
];

const PROMPT_EXPECTED_OUTPUTS = [{ type: "text", languages: ["en"] }];

export const TRANSCRIPTION_SUPPORTED = true;

/**
 * Transcribe an uploaded audio file into text.
 * @param {File} file - An audio file (mp3, wav, m4a, ogg, webm)
 * @returns {Promise<string>} - The transcribed text
 */
export async function transcribeAudioFile(file) {
  if (!(file instanceof File)) {
    throw new Error("Please choose a valid audio file.");
  }
  if (file.size === 0) {
    throw new Error("The selected audio file is empty.");
  }


  const audioBuffer = await file.arrayBuffer();
  const audioBytes = Array.from(new Uint8Array(audioBuffer));
  const audioFormat = normaliseAudioFormat(file.type);

  const promptMessages = [
    {
      role: "user",
      content: [
        {
          type: "text",
          value:
            "Transcribe the attached audio into accurate, well-punctuated plain text.",
        },
        {
          type: "audio",
          format: audioFormat,
          value: new Uint8Array(audioBuffer),
        },
      ],
    },
  ];
  

  const response = await callAiSession({
    key: "prompt:transcriber",
    factory: async () => {
      const languageModel = getAiNamespace("languageModel");
      if (!languageModel?.create) {
        throw new Error(
          "Audio transcription is unavailable in this environment."
        );
      }

      if (typeof languageModel.availability === "function") {
        const availability = await languageModel.availability({
          expectedInputs: PROMPT_EXPECTED_INPUTS,
          expectedOutputs: PROMPT_EXPECTED_OUTPUTS,
        });
        if (availability === "unavailable") {
          throw new Error("The on-device model is unavailable for transcription.");
        }
      }

      return languageModel.create({
        expectedInputs: PROMPT_EXPECTED_INPUTS,
        expectedOutputs: PROMPT_EXPECTED_OUTPUTS,
        initialPrompts: [
          {
            role: "system",
            content: LANGUAGE_MODEL_CONTEXT,
          },
        ],
      });
    },
    method: "prompt",
    argsVariants: [() => [promptMessages]],
  });


  const transcript = extractTextFromResponse(response)?.trim();
  if (!transcript) {
    throw new Error("No transcript returned from the AI runtime.");
  }

  return transcript;
}

function extractTextFromResponse(response) {
  if (!response) return "";
  if (typeof response === "string") return response;
  if (typeof response.text === "string") return response.text;
  if (typeof response.outputText === "string") return response.outputText;
  if (typeof response.result === "string") return response.result;

  const tryExtractFromContent = (content) => {
    if (!content) return "";
    if (typeof content === "string") return content;

    if (Array.isArray(content)) {
      for (const entry of content) {
        const extracted = tryExtractFromContent(entry);
        if (extracted) return extracted;
      }
      return "";
    }

    if (typeof content.text === "string") return content.text;
    if (typeof content.value === "string") return content.value;
    if (typeof content.outputText === "string") return content.outputText;

    if (Array.isArray(content.parts)) {
      for (const part of content.parts) {
        const extracted = tryExtractFromContent(part);
        if (extracted) return extracted;
      }
    }

    if (Array.isArray(content.content)) {
      for (const nested of content.content) {
        const extracted = tryExtractFromContent(nested);
        if (extracted) return extracted;
      }
    }

    return "";
  };

  const outputs = Array.isArray(response.outputs)
    ? response.outputs
    : Array.isArray(response.output)
    ? response.output
    : [];

  for (const output of outputs) {
    const extracted = tryExtractFromContent(output?.content);
    if (extracted) {
      return extracted;
    }
  }

  if (Array.isArray(response.candidates)) {
    for (const candidate of response.candidates) {
      const extracted = tryExtractFromContent(candidate?.content);
      if (extracted) {
        return extracted;
      }
    }
  }

  const fallbackContent = tryExtractFromContent(response.content);
  if (fallbackContent) {
    return fallbackContent;
  }

  return "";
}

function normaliseAudioFormat(mimeType = "") {
  if (!mimeType) return "wav";
  const lower = mimeType.toLowerCase();
  if (lower.includes("wav")) return "wav";
  if (lower.includes("mp3")) return "mp3";
  if (lower.includes("ogg")) return "ogg";
  if (lower.includes("m4a")) return "m4a";
  if (lower.includes("webm")) return "webm";
  if (lower.includes("aac")) return "aac";
  return "wav";
}
