import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Gemini tool-calling parity.
 *
 * `fetch` is stubbed, so each test decides what Groq and Gemini say and then
 * inspects exactly what was sent to them. The two things that matter most:
 * the Gemini fallback receives the same tools Groq would have, and a lookup
 * that failed is never presented as one the answer rests on.
 */

vi.mock("../config/env", () => ({
  env: {
    GROQ_API_KEY: "groq-test-key",
    GROQ_MODEL: "groq-model",
    GEMINI_API_KEY: "gemini-test-key",
    GEMINI_MODEL: "gemini-model",
  },
}));

const { askAi, fromGeminiResponse, toGeminiBody } = await import("./ai");
const { runAiConversation, LOOKUP_FAILED } = await import("./aiLoop");

type Call = { url: string; body: Record<string, unknown> };
let calls: Call[];

/** Queue of responses per provider; each fetch takes the next one. */
function stubProviders(handlers: { groq?: () => Response; gemini: (() => Response)[] }) {
  const gemini = [...handlers.gemini];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      if (url.includes("groq.com")) {
        return handlers.groq?.() ?? new Response("rate limited", { status: 429 });
      }
      const next = gemini.shift();
      if (!next) throw new Error("unexpected Gemini call");
      return next();
    })
  );
}

const json =
  (body: unknown, status = 200) =>
  () =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const geminiText = (text: string) => json({ candidates: [{ content: { parts: [{ text }] } }] });

const lookupSpec = {
  name: "get_project_status",
  description: "Read one project",
  parameters: {
    type: "object",
    properties: { projectId: { type: "string" } },
    required: ["projectId"],
  },
};
const noArgSpec = {
  name: "list_my_projects",
  description: "List projects",
  parameters: { type: "object", properties: {} },
};

beforeEach(() => {
  calls = [];
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("toGeminiBody", () => {
  it("declares tools, omitting parameters for a tool that takes none", () => {
    const body = toGeminiBody([{ role: "user", content: "hi" }], 100, 0.2, [lookupSpec, noArgSpec]);
    const decls = (body.tools as { functionDeclarations: Record<string, unknown>[] }[])[0]!
      .functionDeclarations;
    expect(decls[0]).toMatchObject({
      name: "get_project_status",
      parameters: lookupSpec.parameters,
    });
    expect(decls[1]).toEqual({ name: "list_my_projects", description: "List projects" });
    expect(body.toolConfig).toEqual({ functionCallingConfig: { mode: "AUTO" } });
  });

  it("sends no tools key at all when there are none", () => {
    const body = toGeminiBody([{ role: "user", content: "hi" }], 100, 0.2);
    expect(body).not.toHaveProperty("tools");
  });

  it("turns tool calls and results into functionCall / functionResponse parts, merging results", () => {
    const body = toGeminiBody(
      [
        { role: "system", content: "rules" },
        { role: "user", content: "status of both?" },
        {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "c1",
              type: "function",
              function: { name: "get_project_status", arguments: '{"projectId":"a"}' },
              thoughtSignature: "SIG-1",
            },
            {
              id: "c2",
              type: "function",
              function: { name: "get_project_status", arguments: '{"projectId":"b"}' },
            },
          ],
        },
        { role: "tool", tool_call_id: "c1", name: "get_project_status", content: "Stage: DRAFT" },
        { role: "tool", tool_call_id: "c2", name: "get_project_status", content: "Stage: POSTED" },
      ],
      100,
      0.2
    );

    expect(body.systemInstruction).toEqual({ parts: [{ text: "rules" }] });
    const [, model, results] = body.contents;
    expect(model).toEqual({
      role: "model",
      parts: [
        {
          functionCall: { name: "get_project_status", args: { projectId: "a" }, id: "c1" },
          thoughtSignature: "SIG-1",
        },
        { functionCall: { name: "get_project_status", args: { projectId: "b" }, id: "c2" } },
      ],
    });
    // Both results in ONE user turn, in call order — Gemini's requirement.
    expect(results).toEqual({
      role: "user",
      parts: [
        {
          functionResponse: {
            name: "get_project_status",
            response: { result: "Stage: DRAFT" },
            id: "c1",
          },
        },
        {
          functionResponse: {
            name: "get_project_status",
            response: { result: "Stage: POSTED" },
            id: "c2",
          },
        },
      ],
    });
  });

  it("gives a Groq-made call the documented stand-in signature, on the first call only", () => {
    const body = toGeminiBody(
      [
        {
          role: "assistant",
          content: "",
          tool_calls: [
            { id: "g1", type: "function", function: { name: "a", arguments: "{}" } },
            { id: "g2", type: "function", function: { name: "b", arguments: "not json" } },
          ],
        },
      ],
      100,
      0.2
    );
    const parts = body.contents[0]!.parts;
    expect(parts[0]!.thoughtSignature).toBe("skip_thought_signature_validator");
    expect(parts[1]).not.toHaveProperty("thoughtSignature");
    // Unparseable arguments become an empty object rather than a crash.
    expect(parts[1]!.functionCall!.args).toEqual({});
  });
});

describe("fromGeminiResponse", () => {
  it("reads function calls, keeping the id and signature, and skips thought text", () => {
    const parsed = fromGeminiResponse({
      candidates: [
        {
          content: {
            parts: [
              { text: "planning…", thought: true },
              {
                functionCall: { name: "get_project_status", args: { projectId: "p1" }, id: "x9" },
                thoughtSignature: "SIG",
              },
            ],
          },
        },
      ],
    });
    expect(parsed.text).toBe("");
    expect(parsed.toolCalls).toEqual([
      {
        id: "x9",
        type: "function",
        function: { name: "get_project_status", arguments: '{"projectId":"p1"}' },
        thoughtSignature: "SIG",
      },
    ]);
  });
});

describe("askAi fallback", () => {
  it("hands Gemini the same tools when Groq is rate limited", async () => {
    stubProviders({
      gemini: [
        json({
          candidates: [
            {
              content: {
                parts: [{ functionCall: { name: "list_my_projects", args: {}, id: "f1" } }],
              },
            },
          ],
        }),
      ],
    });

    const reply = await askAi({
      messages: [{ role: "user", content: "my projects?" }],
      tools: [noArgSpec],
    });

    expect(reply.provider).toBe("gemini");
    expect(reply.toolCalls[0]!.function.name).toBe("list_my_projects");
    const geminiCall = calls.find((c) => c.url.includes("generativelanguage"))!;
    expect(geminiCall.body.tools).toBeDefined();
  });

  it("never sends a Gemini thought signature to Groq", async () => {
    stubProviders({ groq: json({ choices: [{ message: { content: "ok" } }] }), gemini: [] });
    await askAi({
      messages: [
        {
          role: "assistant",
          content: "",
          tool_calls: [
            {
              id: "c",
              type: "function",
              function: { name: "a", arguments: "{}" },
              thoughtSignature: "S",
            },
          ],
        },
        { role: "tool", tool_call_id: "c", name: "a", content: "x" },
      ],
    });
    expect(JSON.stringify(calls[0]!.body)).not.toContain("thoughtSignature");
  });

  it("answers without lookups, and says so, if Gemini rejects the tool request itself", async () => {
    stubProviders({
      gemini: [json({ error: "bad tools" }, 400), geminiText("I can't check that now.")],
    });

    const reply = await askAi({ messages: [{ role: "user", content: "q" }], tools: [lookupSpec] });

    expect(reply.text).toBe("I can't check that now.");
    const retry = calls.filter((c) => c.url.includes("generativelanguage"))[1]!;
    expect(retry.body).not.toHaveProperty("tools");
    expect(JSON.stringify(retry.body.systemInstruction)).toContain("Tool lookups are unavailable");
  });
});

describe("runAiConversation on the Gemini fallback", () => {
  const auth = { sub: "user-1", role: "LAND_OWNER" } as never;

  it("runs the lookup Gemini asks for, authorised as the caller, and grounds the answer on it", async () => {
    stubProviders({
      gemini: [
        json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "get_project_status",
                      args: { projectId: "p1" },
                      id: "call-1",
                    },
                    thoughtSignature: "SIG-A",
                  },
                ],
              },
            },
          ],
        }),
        geminiText("Your project is in the draft stage."),
      ],
    });
    const run = vi.fn(async () => "Stage: DRAFT");

    const result = await runAiConversation({
      messages: [{ role: "user", content: "where is my project?" }],
      tools: [{ spec: lookupSpec, run }],
      auth,
    });

    expect(run).toHaveBeenCalledWith({ projectId: "p1" }, auth, []);
    expect(result.reply).toBe("Your project is in the draft stage.");
    expect(result.usedTools).toEqual(["get_project_status"]);

    // The follow-up carries the call with its signature and the result with its id.
    const followUp = calls.filter((c) => c.url.includes("generativelanguage"))[1]!;
    const sent = JSON.stringify(followUp.body.contents);
    expect(sent).toContain('"thoughtSignature":"SIG-A"');
    expect(sent).toContain(
      '"functionResponse":{"name":"get_project_status","response":{"result":"Stage: DRAFT"},"id":"call-1"}'
    );
  });

  it("does not count a failed lookup as used, and tells the model nothing was retrieved", async () => {
    stubProviders({
      gemini: [
        json({
          candidates: [
            {
              content: {
                parts: [
                  {
                    functionCall: {
                      name: "get_project_status",
                      args: { projectId: "p1" },
                      id: "c",
                    },
                  },
                ],
              },
            },
          ],
        }),
        geminiText("I couldn't check that just now."),
      ],
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const result = await runAiConversation({
      messages: [{ role: "user", content: "status?" }],
      tools: [
        {
          spec: lookupSpec,
          run: async () => {
            throw new Error("db down");
          },
        },
      ],
      auth,
    });

    expect(result.usedTools).toEqual([]);
    const followUp = calls.filter((c) => c.url.includes("generativelanguage"))[1]!;
    expect(JSON.stringify(followUp.body.contents)).toContain(LOOKUP_FAILED);
  });
});
