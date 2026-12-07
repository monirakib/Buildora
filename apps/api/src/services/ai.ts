import { env } from "../config/env";

/**
 * One way to talk to a language model.
 *
 * The platform has two providers and both are free tiers, which is the whole
 * reason this file exists. Groq is fast; Gemini is Google's.
 * Either one can start refusing requests halfway through a demo because the
 * day's quota ran out, and neither is worth paying for. So: Groq answers first,
 * and if it rate limits or falls over, the same question goes to Gemini
 * instead. Two free tiers behave like one reliable one.
 *
 * The message vocabulary here is OpenAI's ("system" / "user" / "assistant" /
 * "tool"), because Groq speaks it natively. Gemini's format is different and is
 * converted here, in toGeminiBody and askGeminiProvider, rather than leaking
 * into every caller. Both providers can call tools.
 *
 * Keys are read here and never leave the server.
 */

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";

/** Long enough for a slow answer, short enough not to hang a request. */
const TIMEOUT_MS = 25000;

export type AiRole = "system" | "user" | "assistant" | "tool";

/** A model's request to run one of our functions. `arguments` is a JSON string. */
export interface AiToolCall {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
  /**
   * Gemini only: an opaque token it attaches to a call and expects back with
   * the history, or it rejects the next request.
   */
  thoughtSignature?: string;
}

export interface AiMessage {
  role: AiRole;
  content: string;
  /** Present only on an assistant message that asked for tools. */
  tool_calls?: AiToolCall[];
  /** Present only on a "tool" message, naming the call it answers. */
  tool_call_id?: string;
  /** The tool's name, on a "tool" message. */
  name?: string;
}

/** A function the model is allowed to call, in JSON Schema. */
export interface AiToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface AiReply {
  text: string;
  toolCalls: AiToolCall[];
  provider: "groq" | "gemini";
}

/**
 * Errors carry whether it's worth trying the other provider. A 429 or a network
 * blip is worth retrying elsewhere; a malformed request or a bad key is a bug in
 * our code, and quietly spending the other provider's quota on it would hide
 * that instead of surfacing it.
 */
class AiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean
  ) {
    super(message);
    this.name = "AiError";
  }
}

/** True when at least one provider is usable, so callers can 503 with a reason. */
export function isAiConfigured(): boolean {
  return Boolean(env.GROQ_API_KEY || env.GEMINI_API_KEY);
}

/**
 * A rough tally of how many model calls this process has made, logged so we can
 * answer "how much of the free tier does a demo cost?" with a number instead of
 * a shrug. Deliberately in memory: a restart resetting it costs nothing.
 */
const callCount = { groq: 0, gemini: 0 };

export function aiCallCount() {
  return { ...callCount };
}

/* ---------------------------------------------------------------- Groq ---- */

async function askGroqProvider(opts: {
  messages: AiMessage[];
  tools?: AiToolSpec[];
  maxTokens: number;
  temperature: number;
}): Promise<AiReply> {
  callCount.groq += 1;

  let res: Response;
  try {
    res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.GROQ_MODEL,
        max_tokens: opts.maxTokens,
        temperature: opts.temperature,
        // The gpt-oss models think before answering, and that thinking counts
        // against max_tokens. "low" keeps it short; other models reject it.
        ...(env.GROQ_MODEL.startsWith("openai/gpt-oss") ? { reasoning_effort: "low" } : {}),
        // thoughtSignature is Gemini's own field; Groq rejects unknown ones.
        messages: opts.messages.map((m) =>
          m.tool_calls
            ? { ...m, tool_calls: m.tool_calls.map(({ thoughtSignature: _, ...call }) => call) }
            : m
        ),
        // Only send the tools key when there are tools; some models behave
        // differently when handed an empty array.
        ...(opts.tools?.length
          ? {
              tools: opts.tools.map((t) => ({ type: "function", function: t })),
              tool_choice: "auto",
            }
          : {}),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    // Network failure or timeout — the other provider might be fine.
    throw new AiError("Couldn't reach the assistant, try again in a moment", true);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[ai] groq ${res.status}: ${detail.slice(0, 300)}`);
    // 429 and 5xx are worth retrying elsewhere, and so is 404: Groq retires
    // models, and Gemini can answer until GROQ_MODEL is updated. 400/401/403
    // are our bug.
    const retryable = res.status === 429 || res.status === 404 || res.status >= 500;
    throw new AiError(
      res.status === 429
        ? "The assistant is busy, try again in a minute"
        : "The assistant couldn't answer just now",
      retryable
    );
  }

  const body = (await res.json()) as {
    choices?: { message?: { content?: string; tool_calls?: AiToolCall[] } }[];
  };
  const message = body.choices?.[0]?.message;
  // The gpt-oss models like to write a citation as 【1†L2-L4】; we show [1].
  const text = (message?.content ?? "").replace(/【(\d+)[^】]*】/g, "[$1]").trim();
  const toolCalls = message?.tool_calls ?? [];

  // No text and no tool calls means nothing usable came back.
  if (!text && toolCalls.length === 0) {
    throw new AiError("The assistant couldn't answer just now", true);
  }

  return { text, toolCalls, provider: "groq" };
}

/* -------------------------------------------------------------- Gemini ---- */

type GeminiPart = {
  text?: string;
  /** True on the model's private reasoning, which is not part of the answer. */
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};

/**
 * Gemini's documented placeholder for a tool call it didn't make itself. Needed
 * when Groq asked for the lookup and then failed before it could answer.
 */
const FOREIGN_CALL_SIGNATURE = "skip_thought_signature_validator";

/**
 * Converts our OpenAI-shaped messages into Gemini's request body.
 *
 * The differences to bridge: the system prompt goes in its own field, the
 * assistant is called "model", a tool call is a `functionCall` part, and the
 * results of one round of calls go back together in a single "user" turn.
 */
function toGeminiBody(opts: {
  messages: AiMessage[];
  tools?: AiToolSpec[];
  maxTokens: number;
  temperature: number;
}) {
  const systemParts: string[] = [];
  const contents: { role: "user" | "model"; parts: GeminiPart[] }[] = [];

  for (const m of opts.messages) {
    if (m.role === "system") {
      systemParts.push(m.content);
    } else if (m.role === "tool") {
      const part = {
        functionResponse: {
          id: m.tool_call_id,
          name: m.name ?? "lookup",
          response: { result: m.content },
        },
      };
      const previous = contents[contents.length - 1];
      if (previous?.parts[0]?.functionResponse) previous.parts.push(part);
      else contents.push({ role: "user", parts: [part] });
    } else if (m.tool_calls?.length) {
      // Only the first call of a round carries a signature.
      const signed = m.tool_calls.some((c) => c.thoughtSignature);
      const calls = m.tool_calls.map((c, i) => ({
        functionCall: {
          id: c.id,
          name: c.function.name,
          args: JSON.parse(c.function.arguments || "{}") as Record<string, unknown>,
        },
        thoughtSignature:
          c.thoughtSignature ?? (!signed && i === 0 ? FOREIGN_CALL_SIGNATURE : undefined),
      }));
      contents.push({
        role: "model",
        parts: m.content ? [{ text: m.content }, ...calls] : calls,
      });
    } else {
      contents.push({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      });
    }
  }

  return {
    ...(systemParts.length
      ? { systemInstruction: { parts: [{ text: systemParts.join("\n\n") }] } }
      : {}),
    contents,
    ...(opts.tools?.length
      ? {
          tools: [
            {
              functionDeclarations: opts.tools.map(({ name, description, parameters }) => {
                // A tool with no inputs is declared without a parameter schema.
                const takesInput = Object.keys(parameters.properties ?? {}).length > 0;
                return { name, description, ...(takesInput ? { parameters } : {}) };
              }),
            },
          ],
        }
      : {}),
    generationConfig: { temperature: opts.temperature, maxOutputTokens: opts.maxTokens },
  };
}

async function askGeminiProvider(opts: {
  messages: AiMessage[];
  tools?: AiToolSpec[];
  maxTokens: number;
  temperature: number;
}): Promise<AiReply> {
  callCount.gemini += 1;

  let res: Response;
  try {
    res = await fetch(`${GEMINI_URL}/${env.GEMINI_MODEL}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY!,
      },
      body: JSON.stringify(toGeminiBody(opts)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new AiError("Couldn't reach the assistant, try again in a moment", true);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[ai] gemini ${res.status}: ${detail.slice(0, 300)}`);
    const retryable = res.status === 429 || res.status >= 500;
    throw new AiError(
      res.status === 429
        ? "The assistant is busy, try again in a minute"
        : "The assistant couldn't answer just now",
      retryable
    );
  }

  const body = (await res.json()) as {
    candidates?: { content?: { parts?: GeminiPart[] } }[];
  };
  const parts = body.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => !p.thought)
    .map((p) => p.text ?? "")
    .join("")
    .trim();
  const toolCalls: AiToolCall[] = parts.flatMap((p, i) =>
    p.functionCall
      ? [
          {
            id: p.functionCall.id ?? `gemini-${callCount.gemini}-${i}`,
            type: "function" as const,
            function: {
              name: p.functionCall.name,
              arguments: JSON.stringify(p.functionCall.args ?? {}),
            },
            thoughtSignature: p.thoughtSignature,
          },
        ]
      : []
  );

  if (!text && toolCalls.length === 0) {
    throw new AiError("The assistant couldn't answer just now", true);
  }

  return { text, toolCalls, provider: "gemini" };
}

/* ----------------------------------------------------------------- API ---- */

/**
 * Ask a model. Tries Groq, falls back to Gemini when Groq fails in a way that
 * the other provider might survive. The same tools are offered to both, so a
 * fallback answer is built from the same database lookups.
 */
export async function askAi(opts: {
  messages: AiMessage[];
  tools?: AiToolSpec[];
  maxTokens?: number;
  temperature?: number;
}): Promise<AiReply> {
  const maxTokens = opts.maxTokens ?? 700;
  const temperature = opts.temperature ?? 0.4;

  if (!isAiConfigured()) {
    throw new AiError("The assistant isn't configured (no model API key set)", false);
  }

  if (env.GROQ_API_KEY) {
    try {
      return await askGroqProvider({
        messages: opts.messages,
        tools: opts.tools,
        maxTokens,
        temperature,
      });
    } catch (err) {
      const retryable = err instanceof AiError ? err.retryable : true;
      // Nothing to fall back to, or the failure was our fault — let it through.
      if (!retryable || !env.GEMINI_API_KEY) throw err;
      console.warn("[ai] groq failed, falling back to gemini");
    }
  }

  if (!env.GEMINI_API_KEY) {
    throw new AiError("The assistant isn't configured (no model API key set)", false);
  }

  return askGeminiProvider({
    messages: opts.messages,
    tools: opts.tools,
    maxTokens,
    temperature,
  });
}
