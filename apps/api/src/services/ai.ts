import { env } from "../config/env";

/**
 * One way to talk to a language model.
 *
 * The platform has two providers and both are free tiers, which is the whole
 * reason this file exists. Groq hosts Llama and is fast; Gemini is Google's.
 * Either one can start refusing requests halfway through a demo because the
 * day's quota ran out, and neither is worth paying for. So: Groq answers first,
 * and if it rate limits or falls over, the same question goes to Gemini
 * instead. Two free tiers behave like one reliable one.
 *
 * The message vocabulary here is OpenAI's ("system" / "user" / "assistant" /
 * "tool"), because Groq speaks it natively. Gemini's format — including its
 * function calling — is different and is converted in one place each way,
 * toGeminiBody and fromGeminiResponse, rather than leaking into every caller.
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
   * Gemini's opaque thought signature for this call, when Gemini made it. It
   * has to be sent back with the call on the next request of the same turn or
   * Gemini 3 rejects the conversation. Never sent to Groq (see toGroqMessages).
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
    readonly retryable: boolean,
    /** The provider's HTTP status, when the failure was an HTTP answer. */
    readonly status?: number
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

/**
 * Our messages as Groq wants them: OpenAI's shape, minus the one field we add.
 * A Gemini thought signature riding on a tool call is meaningless to Groq and
 * an unknown property is something an OpenAI-compatible API may reject.
 */
function toGroqMessages(messages: AiMessage[]) {
  return messages.map((m) =>
    m.tool_calls
      ? {
          ...m,
          tool_calls: m.tool_calls.map(({ id, type, function: fn }) => ({
            id,
            type,
            function: fn,
          })),
        }
      : m
  );
}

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
        messages: toGroqMessages(opts.messages),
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
    // 429 and 5xx are worth retrying elsewhere. 400/401/403 are our bug.
    const retryable = res.status === 429 || res.status >= 500;
    throw new AiError(
      res.status === 429
        ? "The assistant is busy, try again in a minute"
        : "The assistant couldn't answer just now",
      retryable,
      res.status
    );
  }

  const body = (await res.json()) as {
    choices?: { message?: { content?: string; tool_calls?: AiToolCall[] } }[];
  };
  const message = body.choices?.[0]?.message;
  const text = message?.content?.trim() ?? "";
  const toolCalls = message?.tool_calls ?? [];

  // No text and no tool calls means nothing usable came back.
  if (!text && toolCalls.length === 0) {
    throw new AiError("The assistant couldn't answer just now", true);
  }

  return { text, toolCalls, provider: "groq" };
}

/* -------------------------------------------------------------- Gemini ---- */

/**
 * What Gemini accepts in place of a thought signature on a function call it
 * did not generate — here, one Groq made earlier in the same turn before it
 * failed over. Gemini 3 rejects a current-turn call without a signature, and
 * Google documents this value for exactly the case of a trace from another
 * model.
 */
const FOREIGN_CALL_SIGNATURE = "skip_thought_signature_validator";

type GeminiPart = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { name: string; args?: Record<string, unknown>; id?: string };
  functionResponse?: { name: string; response: Record<string, unknown>; id?: string };
};

type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

/** A tool call's JSON-string arguments as the object Gemini wants. */
function parseArgs(raw: string): Record<string, unknown> {
  try {
    const value: unknown = raw ? JSON.parse(raw) : {};
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * Our tool specs as Gemini function declarations. A tool with no parameters
 * gets no `parameters` at all: Gemini rejects an object schema whose
 * `properties` is empty, and three of our tools take nothing.
 */
function toGeminiTools(tools: AiToolSpec[]) {
  return [
    {
      functionDeclarations: tools.map((t) => {
        const props = (t.parameters as { properties?: Record<string, unknown> }).properties;
        const hasParams = props && Object.keys(props).length > 0;
        return {
          name: t.name,
          description: t.description,
          ...(hasParams ? { parameters: t.parameters } : {}),
        };
      }),
    },
  ];
}

/**
 * Converts our OpenAI-shaped messages into Gemini's request body.
 *
 * The differences being bridged:
 *   - the system prompt is its own field, not a message;
 *   - the assistant is "model";
 *   - a tool call is a `functionCall` part on the model's turn, carrying the
 *     thought signature Gemini issued with it (only the first call of a
 *     parallel batch has one — that is Gemini's own rule);
 *   - tool results are `functionResponse` parts on a *user* turn, and every
 *     result for one batch of calls must sit in that one turn, so consecutive
 *     "tool" messages are merged rather than sent one turn each.
 *
 * Exported for tests.
 */
export function toGeminiBody(
  messages: AiMessage[],
  maxTokens: number,
  temperature: number,
  tools?: AiToolSpec[]
) {
  const systemParts: string[] = [];
  const contents: GeminiContent[] = [];

  for (const m of messages) {
    if (m.role === "system") {
      systemParts.push(m.content);
      continue;
    }

    if (m.role === "tool") {
      const part: GeminiPart = {
        functionResponse: {
          name: m.name ?? "lookup",
          // Our tools answer in plain text; Gemini wants an object.
          response: { result: m.content },
          ...(m.tool_call_id ? { id: m.tool_call_id } : {}),
        },
      };
      const previous = contents[contents.length - 1];
      if (previous?.role === "user" && previous.parts.every((p) => p.functionResponse)) {
        previous.parts.push(part);
      } else {
        contents.push({ role: "user", parts: [part] });
      }
      continue;
    }

    if (m.role === "assistant" && m.tool_calls?.length) {
      // A batch Gemini produced keeps its own signature; a batch Groq produced
      // has none anywhere and gets the documented stand-in on its first call.
      const fromGemini = m.tool_calls.some((c) => c.thoughtSignature);
      const parts: GeminiPart[] = m.content ? [{ text: m.content }] : [];
      m.tool_calls.forEach((call, i) => {
        const signature = fromGemini
          ? call.thoughtSignature
          : i === 0
            ? FOREIGN_CALL_SIGNATURE
            : undefined;
        parts.push({
          functionCall: {
            name: call.function.name,
            args: parseArgs(call.function.arguments),
            id: call.id,
          },
          ...(signature ? { thoughtSignature: signature } : {}),
        });
      });
      contents.push({ role: "model", parts });
      continue;
    }

    contents.push({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    });
  }

  return {
    ...(systemParts.length
      ? { systemInstruction: { parts: [{ text: systemParts.join("\n\n") }] } }
      : {}),
    contents,
    ...(tools?.length
      ? {
          tools: toGeminiTools(tools),
          toolConfig: { functionCallingConfig: { mode: "AUTO" } },
        }
      : {}),
    generationConfig: { temperature, maxOutputTokens: maxTokens },
  };
}

/**
 * Reads Gemini's answer into our shape: the visible text, plus any function
 * calls as OpenAI-style tool calls the loop already knows how to run. Thought
 * summaries are skipped — they are the model's working, not its answer.
 *
 * Exported for tests.
 */
export function fromGeminiResponse(body: {
  candidates?: { content?: { parts?: GeminiPart[] } }[];
}): { text: string; toolCalls: AiToolCall[] } {
  const parts = body.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();

  const toolCalls: AiToolCall[] = [];
  parts.forEach((p, i) => {
    if (!p.functionCall?.name) return;
    toolCalls.push({
      // Gemini 3 always sends an id; older models don't, and the loop needs
      // one to pair each result with its call.
      id: p.functionCall.id ?? `gemini-call-${i}`,
      type: "function",
      function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args ?? {}) },
      ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}),
    });
  });

  return { text, toolCalls };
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
      body: JSON.stringify(
        toGeminiBody(opts.messages, opts.maxTokens, opts.temperature, opts.tools)
      ),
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
      retryable,
      res.status
    );
  }

  const { text, toolCalls } = fromGeminiResponse(
    (await res.json()) as Parameters<typeof fromGeminiResponse>[0]
  );

  // No text and no calls is nothing usable — a safety block, or a malformed
  // function call Gemini gave up on.
  if (!text && toolCalls.length === 0) {
    throw new AiError("The assistant couldn't answer just now", true);
  }

  return { text, toolCalls, provider: "gemini" };
}

/* ----------------------------------------------------------------- API ---- */

/**
 * The note added when lookups really are unavailable, so the model says it
 * can't check rather than answering a data question with no data.
 */
const NO_TOOLS_NOTE =
  "Tool lookups are unavailable right now. Answer only from the conversation and the context above. If the question needs a database lookup you cannot do, say so plainly instead of guessing.";

/**
 * Ask a model. Tries Groq, falls back to Gemini when Groq fails in a way that
 * the other provider might survive.
 *
 * Both providers get the same tools, so a Groq rate limit mid-demo no longer
 * turns the assistant into one that can't look anything up. Groq's tool calls
 * and Gemini's are translated into one shape (OpenAI's), so a single turn can
 * even start on one provider and finish on the other.
 *
 * One last resort is kept: if Gemini refuses the *tool* request itself (a 400
 * — a model without function calling, say), the question is asked once more
 * without tools and with an honest note, which is how the fallback behaved
 * before it could call tools at all.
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

  try {
    return await askGeminiProvider({
      messages: opts.messages,
      tools: opts.tools,
      maxTokens,
      temperature,
    });
  } catch (err) {
    const toolRequestRejected = opts.tools?.length && err instanceof AiError && err.status === 400;
    if (!toolRequestRejected) throw err;
    console.warn("[ai] gemini rejected the tool request, answering without lookups");
    return askGeminiProvider({
      messages: [...opts.messages, { role: "system", content: NO_TOOLS_NOTE }],
      maxTokens,
      temperature,
    });
  }
}
