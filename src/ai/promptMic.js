const systemPromptEl = document.getElementById("systemPrompt");
const promptFileInput = document.getElementById("promptAudioFile");
const promptTranscribeBtn = document.getElementById("promptAudioTranscribeBtn");
const promptUploadStatusEl = document.getElementById("promptUploadStatus");
const promptFileLabel = document.getElementById("promptAudioFileLabel");

if (
  promptFileInput &&
  promptTranscribeBtn &&
  promptUploadStatusEl &&
  systemPromptEl
) {
  let selectedFileName = "";

  // start disabled — no file yet
  promptTranscribeBtn.disabled = true;

  // ---------- FILE CHANGE ----------
  promptFileInput.addEventListener("change", () => {
    const file = promptFileInput.files?.[0];

    if (!file) {
      // user cleared / cancelled
      promptUploadStatusEl.textContent = "";
      promptUploadStatusEl.title = "";
      promptTranscribeBtn.disabled = true;
      selectedFileName = "";
      if (promptFileLabel) {
        promptFileLabel.textContent = "Select audio file";
        promptFileLabel.title = "Select audio file";
      }
      return;
    }

    // we have a file
    selectedFileName = file.name || "Audio file selected";
    promptTranscribeBtn.disabled = false;

    // 1) show in status line
    const label = `Selected: ${selectedFileName}`;
    promptUploadStatusEl.textContent = label;
    promptUploadStatusEl.title = selectedFileName;

    // 2) show in the label text itself
    if (promptFileLabel) {
      promptFileLabel.textContent = selectedFileName;
      promptFileLabel.title = selectedFileName;
    }
  });

  // ---------- TRANSCRIBE CLICK ----------
  promptTranscribeBtn.addEventListener("click", async () => {
    const file = promptFileInput.files?.[0];

    if (!file) {
      // extra guard
      promptUploadStatusEl.textContent = "Choose an audio file first.";
      promptUploadStatusEl.title = "";
      promptTranscribeBtn.disabled = true;
      selectedFileName = "";
      if (promptFileLabel) {
        promptFileLabel.textContent = "Select audio file";
        promptFileLabel.title = "Select audio file";
      }
      return;
    }

    const fileName = file.name || selectedFileName || "audio file";

    // ⬇️ lazy-load here so that label updates still work even if AI files are missing
    let transcribeAudioFile;
    let TRANSCRIPTION_SUPPORTED = false;
    try {
      const mod = await import("./speechToText.js");
      transcribeAudioFile = mod.transcribeAudioFile;
      TRANSCRIPTION_SUPPORTED =
        typeof mod.TRANSCRIPTION_SUPPORTED === "boolean"
          ? mod.TRANSCRIPTION_SUPPORTED
          : true;
    } catch (err) {
      console.error("[PromptMic] Failed to load speechToText.js", err);
      promptUploadStatusEl.textContent =
        "Audio transcription is unavailable in this environment.";
      promptUploadStatusEl.title = "";
      return;
    }

    if (!TRANSCRIPTION_SUPPORTED) {
      promptUploadStatusEl.textContent =
        "Audio transcription is unavailable in this environment111.";
      promptUploadStatusEl.title = "";
      return;
    }

    // tell the user what we're doing
    promptUploadStatusEl.textContent = `Transcribing ${fileName}...`;
    promptUploadStatusEl.title = fileName;
    promptTranscribeBtn.disabled = true;

    try {
      const transcript = await transcribeAudioFile(file);
      appendTranscript(transcript);

      // success message
      promptUploadStatusEl.textContent = `Transcription complete for ${fileName}.`;
      promptUploadStatusEl.title = fileName;

      // reset the file input so user can pick the same file again
      promptFileInput.value = "";
      selectedFileName = "";

      // reset label to default prompt
      if (promptFileLabel) {
        promptFileLabel.textContent = "Select audio file";
        promptFileLabel.title = "Select audio file";
      }
    } catch (error) {
      console.error("[PromptMic] transcription failed", error);

      let msg =
        error?.message || "Failed to transcribe audio file.";
      if (fileName) {
        msg += ` (${fileName})`;
      }

      promptUploadStatusEl.textContent = msg;
      promptUploadStatusEl.title = fileName;

      // show the name in the label too, so user knows what failed
      if (promptFileLabel && fileName) {
        promptFileLabel.textContent = fileName;
        promptFileLabel.title = fileName;
      }
    } finally {
      // re-enable only if there's still a file selected
      promptTranscribeBtn.disabled = !promptFileInput.files?.length;
    }
  });
} else {
  console.warn("[PromptMic] Missing required prompt upload elements.");
}

// set initial label text if empty in HTML
if (promptFileLabel && !promptFileLabel.textContent.trim()) {
  promptFileLabel.textContent = "Select audio file";
  promptFileLabel.title = "Select audio file";
}

// ---- Helper to append transcript ----
function appendTranscript(transcript) {
  if (!transcript || !systemPromptEl) return;

  const existing = systemPromptEl.value.trim();
  systemPromptEl.value = existing
    ? `${existing}\n${transcript.trim()}`
    : transcript.trim();
}
