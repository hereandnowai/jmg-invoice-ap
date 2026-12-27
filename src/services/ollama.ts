/**
 * Thin client for a locally-running Ollama server (default http://localhost:11434).
 * Uses the /api/chat endpoint with structured JSON output and multimodal (vision)
 * support so a vision model like gemma3:12b can read an invoice image directly.
 *
 * NOTE ON CORS: to call Ollama from a browser you must start it allowing this
 * origin, e.g.  OLLAMA_ORIGINS='*' ollama serve  (see README).
 */

export interface OllamaConfig {
  baseUrl: string;
  model: string;
}

const CONFIG_STORAGE_KEY = 'invoice-ingest.ollama-config';

export const DEFAULT_OLLAMA_CONFIG: OllamaConfig = {
  baseUrl: 'http://localhost:11434',
  model: 'gemma3:12b',
};

export function loadOllamaConfig(): OllamaConfig {
  const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
  if (!raw) return DEFAULT_OLLAMA_CONFIG;
  try {
    return { ...DEFAULT_OLLAMA_CONFIG, ...(JSON.parse(raw) as Partial<OllamaConfig>) };
  } catch {
    return DEFAULT_OLLAMA_CONFIG;
  }
}

export function saveOllamaConfig(config: OllamaConfig): void {
  localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export interface OllamaHealth {
  online: boolean;
  models: string[];
  hasModel: boolean;
  message: string;
}

export async function checkOllama(config: OllamaConfig): Promise<OllamaHealth> {
  try {
    const res = await fetch(`${config.baseUrl.replace(/\/$/, '')}/api/tags`, { method: 'GET' });
    if (!res.ok) {
      return { online: false, models: [], hasModel: false, message: `Ollama responded ${res.status}` };
    }
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    const models = (data.models ?? []).map((m) => m.name);
    const hasModel = models.some((m) => m === config.model || m.startsWith(config.model.split(':')[0]));
    return {
      online: true,
      models,
      hasModel,
      message: hasModel ? 'Ready' : `Model "${config.model}" not pulled`,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Cannot reach Ollama';
    return { online: false, models: [], hasModel: false, message };
  }
}

/** Strip a `data:...;base64,` prefix — Ollama wants raw base64. */
function toRawBase64(dataUrl: string): string {
  const comma = dataUrl.indexOf(',');
  return comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl;
}

interface ChatOptions {
  system?: string;
  prompt: string;
  /** Data URLs of images to attach (multimodal). */
  images?: string[];
  /** JSON schema passed to Ollama's `format` for structured output. */
  schema?: object;
  temperature?: number;
}

export async function ollamaChat(config: OllamaConfig, opts: ChatOptions): Promise<string> {
  const messages: Array<Record<string, unknown>> = [];
  if (opts.system) messages.push({ role: 'system', content: opts.system });
  messages.push({
    role: 'user',
    content: opts.prompt,
    ...(opts.images?.length ? { images: opts.images.map(toRawBase64) } : {}),
  });

  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    stream: false,
    options: { temperature: opts.temperature ?? 0 },
  };
  if (opts.schema) body.format = opts.schema;

  const res = await fetch(`${config.baseUrl.replace(/\/$/, '')}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Ollama /api/chat returned ${res.status}: ${text || res.statusText}`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? '';
}

/** Parse a JSON object out of an LLM response, tolerating stray prose/fences. */
export function parseJsonLoose<T>(raw: string): T {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as T;
    }
    throw new Error('Model did not return valid JSON');
  }
}
