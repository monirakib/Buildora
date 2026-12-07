/**
 * Measures how well the rulebook handles a fixed set of questions.
 *
 *   pnpm --filter @buildora/api eval:rulebook                  the made-up sample
 *   pnpm --filter @buildora/api eval:rulebook <folder>         your own documents
 *   ... add --answers to also have the assistant write each answer
 *
 * A folder holds the documents and an eval.json like eval/sample/eval.json:
 * `expect` is a pattern the right passage (and answer) must contain,
 * `unanswerable` marks a question the documents don't cover, and `conflict`
 * one where two documents disagree.
 *
 * It uses a temporary database, never the real one. It does call Google and the
 * chat model, so it needs their keys and counts against their free limits.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server-core";

interface EvalFile {
  documents: { file: string; title: string; effectiveDate?: string }[];
  questions: { question: string; expect?: string; unanswerable?: boolean; conflict?: boolean }[];
}

async function main() {
  const args = process.argv.slice(2);
  const withAnswers = args.includes("--answers");
  const folder = path.resolve(args.find((a) => !a.startsWith("--")) ?? "eval/sample");
  const spec: EvalFile = JSON.parse(await readFile(path.join(folder, "eval.json"), "utf8"));

  const server = await MongoMemoryServer.create();
  // Set before any app code is imported, so .env can't point us at the real database.
  process.env.MONGODB_URI = server.getUri("rulebook_eval");

  const { default: mongoose, Types } = await import("mongoose");
  const { connectDb } = await import("../db/mongoose");
  const { addRuleDocument, findConflict, searchRulebook } = await import("../services/rulebook");
  await connectDb();

  try {
    for (const doc of spec.documents) {
      await addRuleDocument(await readFile(path.join(folder, doc.file)), doc.file, {
        title: doc.title,
        effectiveDate: doc.effectiveDate,
        uploadedBy: String(new Types.ObjectId()),
      });
    }

    const score = { found: 0, first: 0, answerable: 0, refused: 0, unanswerable: 0 };
    const conflicts = { caught: 0, expected: 0, falseAlarms: 0 };
    const answers = { good: 0, written: 0 };

    for (const q of spec.questions) {
      const result = await searchRulebook(q.question);
      const wanted = q.expect ? new RegExp(q.expect, "i") : null;
      const rank = wanted ? result.passages.findIndex((p) => wanted.test(p.text)) : -1;
      const best = result.passages[0]?.score.toFixed(3) ?? "  -  ";

      if (q.unanswerable) {
        score.unanswerable += 1;
        if (result.confidence === "NONE") score.refused += 1;
      } else {
        score.answerable += 1;
        if (rank >= 0) score.found += 1;
        if (rank === 0) score.first += 1;
      }

      const conflict = await findConflict(
        q.question,
        result.passages.map((p, i) => ({ ...p, number: i + 1 }))
      );
      if (q.conflict) conflicts.expected += 1;
      if (q.conflict && conflict) conflicts.caught += 1;
      if (!q.conflict && conflict) conflicts.falseAlarms += 1;

      console.log(
        `${result.confidence.padEnd(6)} best ${best}  rank ${rank < 0 ? "-" : rank + 1}  ` +
          `${conflict ? "CONFLICT " : ""}${q.question}`
      );

      if (withAnswers) {
        try {
          const reply = await answer(q.question);
          const good = q.unanswerable
            ? !/\[\d\]/.test(reply) // must not pretend to have a source
            : /\[\d\]/.test(reply) && wanted!.test(reply);
          answers.written += 1;
          if (good) answers.good += 1;
          console.log(`       ${good ? "ok " : "BAD"} ${reply.replace(/\s+/g, " ").slice(0, 160)}`);
        } catch (err) {
          console.log(`       no answer: ${err instanceof Error ? err.message : err}`);
        }
        // Stay under the chat model's free per-minute limit.
        await new Promise((resume) => setTimeout(resume, 20_000));
      }
    }

    console.log(`\nRight passage was found:     ${score.found}/${score.answerable}`);
    console.log(`Right passage ranked first:  ${score.first}/${score.answerable}`);
    console.log(`Off-topic questions refused: ${score.refused}/${score.unanswerable}`);
    console.log(`Disagreements caught:        ${conflicts.caught}/${conflicts.expected}`);
    console.log(`False disagreement warnings: ${conflicts.falseAlarms}`);
    if (withAnswers) console.log(`Good cited answers:          ${answers.good}/${answers.written}`);
  } finally {
    await mongoose.disconnect();
    await server.stop();
  }
}

/** The assistant's own loop, offered only the rulebook search. */
async function answer(question: string): Promise<string> {
  const { UserRole } = await import("@buildora/shared");
  const { runAiConversation } = await import("../services/aiLoop");
  const { toolsForRole } = await import("../services/aiTools");
  const result = await runAiConversation({
    messages: [
      { role: "system", content: "You answer questions about building rules. Be brief." },
      { role: "user", content: question },
    ],
    tools: toolsForRole(UserRole.LAND_OWNER).filter((t) => t.spec.name === "search_rulebook"),
    auth: { sub: "eval", role: UserRole.LAND_OWNER } as never,
  });
  return result.reply;
}

main().catch((err) => {
  console.error("[eval] failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
