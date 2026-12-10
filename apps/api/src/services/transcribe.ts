import { env } from "../config/env";
import type { AudioKind } from "../utils/fileType";

/**
 * Speech to text with Groq's hosted Whisper model, for the voice site diary.
 *
 * The recording is sent once and never stored, here or anywhere else: only
 * the text comes back, and the supervisor edits the diary built from it
 * before anything is saved.
 */

const TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const TIMEOUT_MS = 60_000;

export function isTranscriptionConfigured(): boolean {
  return Boolean(env.GROQ_API_KEY);
}

/**
 * Returns what was said. `language` is a hint ("bn" for Bangla); Whisper still
 * copes with the English words a Bangladeshi site report is full of ("rod",
 * "shuttering", "cement"). Throws a message meant for the user on failure.
 */
export async function transcribeAudio(
  audio: Buffer,
  kind: AudioKind,
  language = "bn"
): Promise<string> {
  if (!env.GROQ_API_KEY) throw new Error("Voice notes aren't configured (GROQ_API_KEY)");

  const form = new FormData();
  // Whisper works the format out from the file name's extension.
  form.append("file", new Blob([new Uint8Array(audio)]), `diary.${kind}`);
  form.append("model", env.GROQ_WHISPER_MODEL);
  form.append("language", language);
  form.append("response_format", "json");
  form.append("temperature", "0");

  let res: Response;
  try {
    res = await fetch(TRANSCRIBE_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    // A timeout or a dropped connection: the raw message means nothing to a user.
    console.error("[transcribe] request failed:", err);
    throw new Error("Couldn't reach the voice reader, try again");
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[transcribe] ${res.status}: ${detail.slice(0, 300)}`);
    throw new Error(
      res.status === 429
        ? "The voice reader is busy, try again in a minute"
        : "Couldn't turn the recording into text"
    );
  }
  const body = (await res.json()) as { text?: string };
  return (body.text ?? "").trim();
}
