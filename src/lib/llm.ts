import { z } from "zod";

/**
 * Minimal Ollama chat client. Works against Ollama Cloud (default) or a local Ollama:
 * the API is the same, only OLLAMA_HOST and the key change.
 */
export const OLLAMA_HOST = (process.env.OLLAMA_HOST ?? "https://ollama.com").replace(/\/$/, "");
export const TEXT_MODEL = process.env.OLLAMA_MODEL ?? "gpt-oss:120b";
export const VISION_MODEL = process.env.OLLAMA_VISION_MODEL ?? "gemma4:31b";

export class LLMError extends Error {}

/** Tunables for slow (e.g. CPU-only local) models. */
export const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS ?? 240_000);
export const LLM_CONCURRENCY = Math.max(1, Number(process.env.LLM_CONCURRENCY ?? 3));

interface ChatOpts {
  model?: string;
  system: string;
  user: string;
  /** Base64-encoded images (no data: prefix), for vision models. */
  images?: string[];
  temperature?: number;
  timeoutMs?: number;
}

function headers(): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (process.env.OLLAMA_API_KEY) h.Authorization = `Bearer ${process.env.OLLAMA_API_KEY}`;
  return h;
}

async function rawChat(body: Record<string, unknown>, timeoutMs: number) {
  let res: Response;
  try {
    res = await fetch(`${OLLAMA_HOST}/api/chat`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ ...body, stream: false }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (e) {
    throw new LLMError(`Could not reach Ollama at ${OLLAMA_HOST}: ${(e as Error).message}`);
  }
  if (res.status === 401 || res.status === 403) {
    throw new LLMError("Ollama rejected the request. Check OLLAMA_API_KEY (Ollama Cloud) or OLLAMA_HOST.");
  }
  if (res.status === 402) throw new LLMError("Ollama Cloud needs usage credits or a subscription for this model (HTTP 402). Add credits at ollama.com/plans, or point OLLAMA_HOST at a local Ollama.");
  if (res.status === 429) throw new LLMError("Ollama usage limit reached. Wait, or check your plan's limits.");
  if (!res.ok) throw new LLMError(`Ollama returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content ?? "";
}

function extractJSON(text: string): unknown {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    // Some models wrap JSON in prose or code fences; take the outermost object.
    const start = t.indexOf("{");
    const end = t.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(t.slice(start, end + 1));
    throw new Error("No JSON object in model output");
  }
}

/**
 * Chat with structured output: the schema is sent as Ollama's `format`, and the reply is
 * validated with zod. One retry feeds the validation error back to the model.
 */
export async function chatJSON<S extends z.ZodType>(schema: S, opts: ChatOpts): Promise<z.infer<S>> {
  const model = opts.model ?? TEXT_MODEL;
  const { $schema: _drop, ...format } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _drop;
  // Hosted models may treat `format` as a hint, so the schema also goes in the prompt.
  const user = `${opts.user}

Respond with only a JSON object (no prose, no code fences) that matches this JSON Schema exactly, using these property names:
${JSON.stringify(format)}`;
  const messages: { role: string; content: string; images?: string[] }[] = [
    { role: "system", content: opts.system },
    { role: "user", content: user, ...(opts.images?.length ? { images: opts.images } : {}) },
  ];
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    let content: string;
    try {
      content = await rawChat(
        { model, messages, format, options: { temperature: attempt ? 0.7 : (opts.temperature ?? 0.2) } },
        Math.max(opts.timeoutMs ?? 0, LLM_TIMEOUT_MS),
      );
    } catch (e) {
      // Models occasionally loop and Ollama aborts them; a warmer second try usually escapes.
      if (attempt === 0 && /repeat limit|prediction aborted/i.test((e as Error).message)) continue;
      throw e;
    }
    try {
      return schema.parse(extractJSON(content));
    } catch (e) {
      lastErr = e instanceof z.ZodError ? z.prettifyError(e) : (e as Error).message;
      messages.push({ role: "assistant", content });
      messages.push({
        role: "user",
        content: `Your reply did not match the required JSON schema:\n${lastErr}\nReply again with only valid JSON.`,
      });
    }
  }
  throw new LLMError(`Model ${model} did not return valid JSON: ${lastErr.slice(0, 300)}`);
}

/** Cheap round-trip used by the settings check. */
export async function probe(model: string): Promise<{ ok: boolean; ms: number; error?: string }> {
  const t = Date.now();
  try {
    await rawChat({ model, messages: [{ role: "user", content: "Reply with the word ok." }], options: { num_predict: 8 } }, 60_000);
    return { ok: true, ms: Date.now() - t };
  } catch (e) {
    return { ok: false, ms: Date.now() - t, error: (e as Error).message };
  }
}

/** Run async work over items with a fixed number of workers. */
export async function pool<T, R>(items: T[], workers: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(workers, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}
