/**
 * The rule documents: only an admin can add them, and the assistant answers
 * from them with sources. Google and the chat model are replaced by fakes, so
 * nothing leaves the machine.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";

let api: TestApi;
let admin: Awaited<ReturnType<TestApi["createUser"]>>;
let owner: Awaited<ReturnType<TestApi["createUser"]>>;

/** What the fake chat model will say, in order, and what it was sent. */
const replies: object[] = [];
const sentToModel: string[] = [];

const realFetch = globalThis.fetch;
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

/** A stand-in for meaning: one direction per topic. */
const fakeVector = (text: string) =>
  [/setback/i, /parking/i, /biryani/i].map((topic) => (topic.test(text) ? 1 : 0));

beforeAll(async () => {
  vi.stubGlobal("fetch", async (url: string, init?: { body?: string }) => {
    if (String(url).includes("batchEmbedContents")) {
      const { requests } = JSON.parse(init!.body!);
      return json({
        embeddings: requests.map((r: any) => ({ values: fakeVector(r.content.parts[0].text) })),
      });
    }
    if (String(url).includes("groq.com")) {
      sentToModel.push(init!.body!);
      return json({ choices: [{ message: replies.shift() }] });
    }
    return realFetch(url, init as RequestInit);
  });
  api = await startTestApi({ GEMINI_API_KEY: "test-key", GROQ_API_KEY: "test-key" });
  admin = await api.createUser("boss", UserRole.ADMIN);
  owner = await api.createUser("owner", UserRole.LAND_OWNER);
}, 120_000);

afterAll(async () => {
  await api?.stop();
  vi.unstubAllGlobals();
});

async function upload(token: string, fields: Record<string, string>, fileName = "rules.txt") {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.append(name, value);
  const text = fields.text ?? "A front setback of 1.5 metres is required.";
  form.append("file", new Blob([text]), fileName);
  const res = await realFetch(`${api.base}/admin/rulebook`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: res.status, body: (await res.json()) as any };
}

const askModelToSearch = (question: string) => ({
  tool_calls: [
    {
      id: "call-1",
      type: "function",
      function: { name: "search_rulebook", arguments: JSON.stringify({ question }) },
    },
  ],
});

describe("splitting a page into passages", () => {
  it("keeps passages small and repeats the sentence at each cut", async () => {
    const { splitIntoPassages } = await import("../services/rulebook");
    const sentences = Array.from({ length: 60 }, (_, i) => `Rule number ${i} applies to plots.`);
    const passages = splitIntoPassages(sentences.join(" "));

    expect(passages.length).toBeGreaterThan(1);
    expect(Math.max(...passages.map((p) => p.length))).toBeLessThanOrEqual(1200);
    const lastOfFirst = passages[0]!.split(". ").pop()!;
    expect(passages[1]!.startsWith(lastOfFirst.replace(/\.$/, ""))).toBe(true);
    // Nothing is lost, and a long run without full stops is still cut.
    for (const s of sentences) expect(passages.some((p) => p.includes(s))).toBe(true);
    expect(splitIntoPassages("x".repeat(3000)).map((p) => p.length)).toEqual([1200, 1200, 600]);
  });
});

describe("the rulebook", () => {
  it("only lets an admin add documents, and checks the file", async () => {
    expect((await upload(owner.token, { title: "My rules" })).status).toBe(403);
    expect((await upload(admin.token, { title: "Rules" }, "photo.jpg")).status).toBe(400);
    expect((await upload(admin.token, { title: "Empty", text: "   " })).status).toBe(422);

    const older = await upload(admin.token, { title: "Old rules", effectiveDate: "2016-01-01" });
    expect(older.status).toBe(201);
    expect(older.body.data.document.passageCount).toBe(1);
    await upload(admin.token, {
      title: "New rules",
      effectiveDate: "2025-01-01",
      text: "The front setback is now 2 metres.",
    });
  });

  it("answers with numbered sources, confidence and a disagreement warning", async () => {
    replies.push(
      askModelToSearch("front setback"),
      { content: "[1] says 1.5 metres but [2] says 2 metres." },
      // The model's own style of citation mark, which the app tidies up.
      { content: "The rules differ: 1.5 m 【1†L1-L3】 or 2 m [2]." }
    );
    const res = await api.call("POST", "/assistant/chat", owner.token, {
      message: "What front setback do I need?",
    });

    expect(res.status, res.text).toBe(200);
    const { evidence, reply } = res.body.data;
    expect(reply).toBe("The rules differ: 1.5 m [1] or 2 m [2].");
    expect(evidence.confidence).toBe("HIGH");
    expect(evidence.citations.map((c: any) => [c.number, c.documentTitle, c.page])).toEqual([
      [1, "Old rules", 1],
      [2, "New rules", 1],
    ]);
    expect(evidence.conflict).toContain("2 metres");
    expect(sentToModel.at(-1)).toContain("The sources disagree");

    // The sources are still there when the conversation is reopened.
    const history = await api.call("GET", "/assistant/chat", owner.token);
    expect(history.body.data.messages.at(-1).evidence.citations).toHaveLength(2);
  });

  it("says so when the documents don't cover the question", async () => {
    replies.push(askModelToSearch("parking spaces"), { content: "The documents don't say." });
    const res = await api.call("POST", "/assistant/chat", owner.token, {
      message: "How many parking spaces do I need?",
    });
    expect(res.body.data.evidence).toEqual({ confidence: "NONE", citations: [] });
    expect(sentToModel.at(-1)).toContain("don't cover this");
  });

  it("stops using a document once it is removed", async () => {
    const { searchRulebook } = await import("../services/rulebook");
    const list = await api.call("GET", "/admin/rulebook", admin.token);
    for (const doc of list.body.data.documents) {
      expect((await api.call("DELETE", `/admin/rulebook/${doc.id}`, admin.token)).status).toBe(200);
    }
    expect((await searchRulebook("front setback")).passages).toEqual([]);
  });
});
