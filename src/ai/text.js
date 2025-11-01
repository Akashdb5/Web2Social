function resolveToString(value, visited = new Set()) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  if (value == null) {
    return null;
  }

  if (Array.isArray(value)) {
    const parts = value
      .map((item) => resolveToString(item, visited))
      .filter(Boolean);
    return parts.length ? parts.join("\n") : null;
  }

  if (typeof value === "object") {
    if (visited.has(value)) {
      return null;
    }
    visited.add(value);

    const preferredKeys = [
      "text",
      "output",
      "summary",
      "correctedText",
      "translation",
      "content",
      "value",
      "message",
      "data",
    ];

    for (const key of preferredKeys) {
      if (key in value) {
        const resolved = resolveToString(value[key], visited);
        if (resolved) {
          return resolved;
        }
      }
    }

    for (const child of Object.values(value)) {
      const resolved = resolveToString(child, visited);
      if (resolved) {
        return resolved;
      }
    }
  }

  return null;
}

export function formatRawResponse(response) {
  if (response === undefined || response === null) {
    return "";
  }

  if (typeof response === "string") {
    return response;
  }

  try {
    return JSON.stringify(response, null, 2);
  } catch (error) {
    return String(response);
  }
}

export function normaliseText(result, fallback) {
  const resolved = resolveToString(result);
  if (resolved) {
    return resolved;
  }
  return fallback;
}

export function normaliseScenes(response) {
  const raw =
    typeof response === "string"
      ? response
      : response?.output || response?.text || response;

  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) {
      return JSON.stringify(parsed, null, 2);
    }

    const lines = parsed.map((scene, index) => {
      const idx = typeof scene.index === "number" ? scene.index : index + 1;
      const caption = scene.caption || scene.title || scene.text || "Scene";
      const narration = scene.narration || scene.voiceover || scene.script || "";
      const duration =
        typeof scene.durationSeconds === "number"
          ? `${scene.durationSeconds}s`
          : scene.duration || "";
      return [`${idx}. ${caption}${duration ? ` (${duration})` : ""}`, narration]
        .filter(Boolean)
        .join("\n   ");
    });

    return lines.join("\n\n");
  } catch (error) {
    console.warn("Failed to parse scenes", error);
    return normaliseText(response, "Scene outline unavailable.");
  }
}
