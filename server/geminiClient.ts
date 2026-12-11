import { GoogleGenAI, ThinkingLevel } from '@google/genai';

/**
 * Free-tier Gemini models supported by the Gemini API.
 * Primary: gemini-4-hydrogen (general text & multimodal reasoning on the free tier)
 * Fallback: gemini-3.1-flash-lite (fast lightweight free-tier model)
 */
export const FREE_PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FREE_FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

const DEPRECATED_OR_PAID_MODEL_RE =
  /^(gemini-1\.|gemini-2\.|gemini-pro|gemini-4-(neon|carbon|argon)|gemini-3-pro|gemini-nano|gemini-omni|genie-|lyria-)/i;

export function resolveFreeGeminiModel(): string {
  const configured = String(process.env.GEMINI_MODEL || '').trim();
  if (configured && !DEPRECATED_OR_PAID_MODEL_RE.test(configured)) {
    return configured;
  }
  return FREE_PRIMARY_GEMINI_MODEL;
}

export const GEMINI_MODEL = resolveFreeGeminiModel();

export const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

/**
 * Normalizes GenerateContent config for Gemini 4 / Gemini 3.1 compatibility:
 * - Strips deprecated sampling overrides (temperature, topP, topK, candidateCount) on Gemini 4
 * - Strips thinkingBudget on Gemini 4
 * - Maps ThinkingLevel.MINIMAL -> ThinkingLevel.LOW on gemini-4-hydrogen (which rejects MINIMAL)
 */
function sanitizeConfigForModel(model: string, config?: Record<string, any>): Record<string, any> | undefined {
  if (!config) return undefined;
  const cleaned: Record<string, any> = { ...config };
  const isGemini4 = /^gemini-4/i.test(model);
  const supportsThinking = /^gemini-[34]/i.test(model);

  if (isGemini4) {
    delete cleaned.temperature;
    delete cleaned.topP;
    delete cleaned.topK;
    delete cleaned.candidateCount;
  }

  if (cleaned.thinkingConfig) {
    if (!supportsThinking) {
      delete cleaned.thinkingConfig;
    } else {
      const tc = { ...cleaned.thinkingConfig };
      if (isGemini4) {
        delete tc.thinkingBudget;
        if (tc.thinkingLevel === ThinkingLevel.MINIMAL || tc.thinkingLevel === 'MINIMAL') {
          tc.thinkingLevel = ThinkingLevel.LOW;
        }
      }
      cleaned.thinkingConfig = tc;
    }
  }

  return cleaned;
}

function shouldFallbackToSecondary(err: any): boolean {
  const status = Number(err?.status || err?.code || 0);
  const msg = String(err?.message || '').toLowerCase();
  return (
    status === 404 ||
    status === 429 ||
    status === 503 ||
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('not_found') ||
    msg.includes('no longer available') ||
    msg.includes('quota') ||
    msg.includes('overloaded') ||
    msg.includes('high demand') ||
    msg.includes('unavailable')
  );
}

function sanitizeSecretFragments(text: string): string {
  return text
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[redacted]')
    .replace(/([?&]key=)[^&\s"']+/gi, '$1[redacted]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[redacted]')
    .replace(/(x-goog-api-key[:\s=]+)[^\s"',}]+/gi, '$1[redacted]');
}

export function formatGeminiError(err: any, fallbackMessage: string): string {
  const raw = String(err?.message || '').trim();
  if (!raw) return fallbackMessage;
  let candidate = raw;
  try {
    const parsed = JSON.parse(raw);
    const nested = parsed?.error?.message || parsed?.message;
    if (nested) candidate = String(nested);
  } catch {
    // Plain-text error message
  }
  const lower = candidate.toLowerCase();
  if (
    lower.includes('api key') ||
    lower.includes('api_key') ||
    lower.includes('gemini_api_key') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('invalid_argument')
  ) {
    return 'AI service is temporarily unavailable. Please contact the platform administrator.';
  }
  const safe = sanitizeSecretFragments(candidate);
  return safe.length > 240 ? `${safe.slice(0, 240)}...` : safe;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a Gemini generateContent call using the free-tier primary model,
 * automatically falling back to the secondary free-tier model and retrying
 * briefly on transient high-demand (503) or rate-limit (429) responses.
 */
export async function generateFreeContent(params: {
  contents: any;
  config?: Record<string, any>;
  model?: string;
}) {
  if (!isGeminiConfigured()) {
    throw new Error('AI service is currently unavailable.');
  }

  const primaryModel = params.model || resolveFreeGeminiModel();
  const candidates =
    primaryModel === FREE_FALLBACK_GEMINI_MODEL
      ? [primaryModel]
      : [primaryModel, FREE_FALLBACK_GEMINI_MODEL];

  let lastError: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    for (const model of candidates) {
      try {
        return await ai.models.generateContent({
          model,
          contents: params.contents,
          config: sanitizeConfigForModel(model, params.config),
        });
      } catch (err: any) {
        lastError = err;
        if (!shouldFallbackToSecondary(err)) {
          throw err;
        }
        console.warn(
          `[Gemini] Free model (${model}) transient failure on attempt ${attempt + 1}: ${formatGeminiError(err, 'error')}`
        );
      }
    }
    if (attempt === 0) {
      await sleep(800);
    }
  }
  throw lastError;
}

export { ThinkingLevel };
