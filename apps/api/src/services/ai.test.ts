/**
 * When Groq is unavailable the assistant must still be able to look things up
 * through Gemini. No request leaves the machine: `fetch` is replaced.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { UserRole } from "@buildora/shared";
import type { runAiConversation as Run } from "./aiLoop";

let runAiConversation: typeof Run;

beforeAll(async () => {
  // Set before importing: config/env.ts reads these once, on import.
  process.env.GROQ_API_KEY = "test-groq-key";
  process.env.GEMINI_API_KEY = "test-gemini-key";
  ({ runAiConversation } = await import("./aiLoop"));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const geminiReply = (...parts: object[]) => json({ candidates: [{ content: { parts } }] });

/** Replaces fetch: each provider hands out its queued replies in order. */
function fakeProviders(groq: Response[], gemini: Response[]) {
  const sent = { groq: [] as any[], gemini: [] as any[] };
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    const provider = url.includes("groq.com") ? "groq" : "gemini";
    sent[provider].push(JSON.parse(init.body));
    return (provider === "groq" ? groq : gemini).shift()!;
  });
  return sent;
}

const run = vi.fn(async () => "Maximum FAR 3.5");
const ask = () =>
  runAiConversation({
    messages: [
      { role: "system", content: "Be brief." },
      { role: "user", content: "What can I build in Uttara?" },
    ],
    tools: [
      {
        spec: {
          name: "get_zone",
          description: "Zoning limits",
          parameters: { type: "object", properties: { area: { type: "string" } } },
        },
        run,
      },
      {
        spec: {
          name: "list_projects",
          description: "My projects",
          parameters: { type: "object", properties: {} },
        },
        run,
      },
    ],
    auth: { sub: "user-1", role: UserRole.LAND_OWNER } as any,
  });

const busy = () => json({ error: "rate limited" }, 429);

describe("Gemini fallback with tools", () => {
  it("runs the lookup Gemini asks for and sends the result back", async () => {
    const sent = fakeProviders(
      [busy(), busy()],
      [
        geminiReply({
          functionCall: { id: "c1", name: "get_zone", args: { area: "Uttara" } },
          thoughtSignature: "signature-from-gemini",
        }),
        geminiReply({ text: "Up to FAR 3.5." }),
      ]
    );

    const result = await ask();

    expect(result.reply).toBe("Up to FAR 3.5.");
    expect(result.usedTools).toEqual(["get_zone"]);
    expect(run).toHaveBeenLastCalledWith(
      { area: "Uttara" },
      expect.anything(),
      expect.anything(),
      expect.anything()
    );

    // Both tools are declared; the one without inputs has no parameter schema.
    const declared = sent.gemini[0].tools[0].functionDeclarations;
    expect(declared.map((d: any) => [d.name, "parameters" in d])).toEqual([
      ["get_zone", true],
      ["list_projects", false],
    ]);

    const [, call, answer] = sent.gemini[1].contents;
    expect(call.parts[0].thoughtSignature).toBe("signature-from-gemini");
    expect(answer.parts[0].functionResponse).toEqual({
      id: "c1",
      name: "get_zone",
      response: { result: "Maximum FAR 3.5" },
    });

    // The second round tries Groq again, which must not see Gemini's field.
    expect(JSON.stringify(sent.groq[1])).not.toContain("thoughtSignature");
  });

  it("takes over when Groq has retired the model", async () => {
    fakeProviders(
      [json({ error: { code: "model_not_found" } }, 404)],
      [geminiReply({ text: "Still here." })]
    );

    expect((await ask()).reply).toBe("Still here.");
  });

  it("takes over after Groq has already asked for lookups", async () => {
    const groqCall = (id: string, name: string) => ({
      id,
      type: "function",
      function: { name, arguments: "{}" },
    });
    const sent = fakeProviders(
      [
        json({
          choices: [
            {
              message: {
                tool_calls: [groqCall("a", "get_zone"), groqCall("b", "list_projects")],
              },
            },
          ],
        }),
        busy(),
      ],
      [geminiReply({ text: "Here you go." })]
    );

    expect((await ask()).reply).toBe("Here you go.");

    const [, calls, answers] = sent.gemini[0].contents;
    // Only the first call gets the placeholder signature.
    expect(calls.parts.map((p: any) => p.thoughtSignature)).toEqual([
      "skip_thought_signature_validator",
      undefined,
    ]);
    // Both results travel in one turn.
    expect(answers.parts.map((p: any) => p.functionResponse.id)).toEqual(["a", "b"]);
  });
});
