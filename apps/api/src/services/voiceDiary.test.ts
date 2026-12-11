/**
 * The voice diary trusts neither the recording nor the model: these pin down
 * how a file is recognised as audio and how the model's draft is checked
 * before it fills the form. No database and no network.
 */
import { describe, expect, it } from "vitest";
import { LabourTrade } from "@buildora/shared";
import { normaliseDraft } from "./voiceDiary";
import { sniffAudioKind } from "../utils/fileType";

describe("normaliseDraft", () => {
  const transcript = "আজকে তিন তলার ছাদ ঢালাই হয়েছে";

  it("keeps a clean draft", () => {
    const draft = normaliseDraft(
      {
        workDone: "তিন তলার ছাদ ঢালাই",
        labour: [
          { trade: "MASON", count: 6 },
          { trade: "HELPER", count: 10 },
        ],
        materials: [{ item: "সিমেন্ট", quantity: 120, unit: "bag" }],
        equipment: "মিক্সার মেশিন",
        issues: null,
      },
      transcript
    );
    expect(draft).toEqual({
      workDone: "তিন তলার ছাদ ঢালাই",
      labour: [
        { trade: LabourTrade.MASON, count: 6 },
        { trade: LabourTrade.HELPER, count: 10 },
      ],
      materials: [{ item: "সিমেন্ট", quantity: 120, unit: "bag" }],
      equipment: "মিক্সার মেশিন",
      issues: undefined,
    });
  });

  it("reads Bangla digits, merges a trade said twice and maps unknown trades to OTHER", () => {
    const draft = normaliseDraft(
      {
        labour: [
          { trade: "mason", count: "৪" },
          { trade: "MASON", count: 2 },
          { trade: "welder", count: 1 },
          { trade: "HELPER", count: 0 },
          { trade: "HELPER", count: -3 },
        ],
        materials: [{ item: "রড", quantity: "১.৫", unit: "ton" }],
      },
      transcript
    );
    expect(draft.labour).toEqual([
      { trade: LabourTrade.MASON, count: 6 },
      { trade: LabourTrade.OTHER, count: 1 },
    ]);
    expect(draft.materials).toEqual([{ item: "রড", quantity: 1.5, unit: "ton" }]);
  });

  it("falls back to the transcript and drops junk rows", () => {
    const draft = normaliseDraft(
      {
        workDone: "   ",
        labour: "lots of people",
        materials: [
          { item: "", quantity: 3, unit: "bag" },
          { item: "sand", quantity: -1, unit: "cft" },
          { item: "brick", quantity: 2000 },
        ],
      },
      transcript
    );
    expect(draft.workDone).toBe(transcript);
    expect(draft.labour).toEqual([]);
    expect(draft.materials).toEqual([{ item: "brick", quantity: 2000, unit: "unit" }]);
  });

  it("keeps every field inside the limits the save endpoint enforces", () => {
    const draft = normaliseDraft(
      {
        workDone: "x".repeat(5000),
        labour: [{ trade: "MASON", count: 99999 }],
        materials: Array.from({ length: 60 }, (_, i) => ({
          item: `item ${i}`,
          quantity: 1,
          unit: "u".repeat(50),
        })),
        equipment: "e".repeat(500),
      },
      transcript
    );
    expect(draft.workDone).toHaveLength(3000);
    expect(draft.labour[0]!.count).toBe(2000);
    expect(draft.materials).toHaveLength(40);
    expect(draft.materials[0]!.unit).toHaveLength(20);
    expect(draft.equipment).toHaveLength(300);
  });
});

describe("sniffAudioKind", () => {
  const bytes = (hex: string, text = "") =>
    Buffer.concat([Buffer.from(hex, "hex"), Buffer.from(text, "latin1")]);

  it("recognises what browsers record", () => {
    expect(sniffAudioKind(bytes("1a45dfa3", "rest"))).toBe("webm");
    expect(sniffAudioKind(bytes("00000020", "ftypM4A isom"))).toBe("m4a");
    expect(sniffAudioKind(bytes("", "OggS\0\0"))).toBe("ogg");
    expect(sniffAudioKind(bytes("", "RIFF\0\0\0\0WAVEfmt "))).toBe("wav");
    expect(sniffAudioKind(bytes("", "ID3\x04"))).toBe("mp3");
  });

  it("refuses photos and documents", () => {
    expect(sniffAudioKind(bytes("ffd8ffe0"))).toBeNull(); // JPEG
    expect(sniffAudioKind(bytes("00000018", "ftypheic"))).toBeNull(); // iPhone photo
    expect(sniffAudioKind(bytes("", "RIFF\0\0\0\0WEBPVP8 "))).toBeNull();
    expect(sniffAudioKind(bytes("", "%PDF-1.7"))).toBeNull();
  });
});
