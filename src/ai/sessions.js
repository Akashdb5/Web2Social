const aiSessions = new Map();

const AI_GLOBAL_FALLBACKS = {
  languageModel: () => globalThis.LanguageModel,
  summarizer: () => globalThis.Summarizer,
  writer: () => globalThis.Writer,
  rewriter: () => globalThis.Rewriter,
  proofreader: () => globalThis.Proofreader,
  translator: () => globalThis.Translator,
  languageDetector: () => globalThis.LanguageDetector,
};

export function getAiNamespace(name) {
  const direct = globalThis.ai?.[name];
  if (direct) {
    return direct;
  }
  const fallbackFactory = AI_GLOBAL_FALLBACKS[name];
  if (typeof fallbackFactory === "function") {
    return fallbackFactory();
  }
  return undefined;
}

export async function callAiSession({ key, factory, method, argsVariants }) {
  const session = await ensureSession(key, factory);
  if (typeof session[method] !== "function") {
    throw new Error(`The ${method}() method is not available on the ${key} session.`);
  }

  let lastError = null;
  for (const buildArgs of argsVariants) {
    const args = buildArgs();
    try {
      return await session[method](...args);
    } catch (error) {
      if (error?.name === "InvalidStateError") {
        await resetSession(key);
        return callAiSession({ key, factory, method, argsVariants });
      }
      lastError = error;
    }
  }

  throw lastError ?? new Error(`Unable to execute ${method} on AI session "${key}".`);
}

export async function ensureSession(key, factory) {
  if (!aiSessions.has(key)) {
    aiSessions.set(key, await factory());
  }
  return aiSessions.get(key);
}

export async function resetSession(key) {
  const session = aiSessions.get(key);
  if (session && typeof session.destroy === "function") {
    try {
      await session.destroy();
    } catch (error) {
      console.warn("Failed to destroy AI session", key, error);
    }
  }
  aiSessions.delete(key);
}

export function clearAllSessions() {
  aiSessions.clear();
}
