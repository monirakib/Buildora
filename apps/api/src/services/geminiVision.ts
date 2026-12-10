import { env } from "../config/env";

/**
 * Asks Gemini a question about one or more images and returns its JSON answer.
 *
 * The images are always our own Cloudinary uploads (callers check that with
 * `isOwnUpload` before getting here), so the server only ever downloads from
 * Cloudinary, never from an address a user typed.
 */

const IMAGE_TIMEOUT_MS = 15_000;
const GEMINI_TIMEOUT_MS = 45_000;
/** A downscaled site photo is a few hundred KB; anything bigger is refused. */
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export function isGeminiConfigured(): boolean {
  return Boolean(env.GEMINI_API_KEY);
}

/**
 * Asks Cloudinary for a copy no wider than 1280 px. A phone photo is often
 * 4000 px across; the model doesn't need that much to recognise a slab, and a
 * smaller image is faster to download and cheaper to send.
 */
export function smallerImageUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "res.cloudinary.com") return url;
    parsed.pathname = parsed.pathname.replace("/image/upload/", "/image/upload/w_1280,c_limit/");
    return parsed.toString();
  } catch {
    return url;
  }
}

/** Downloads one image and returns it the way Gemini wants it: base64 inline. */
async function downloadImage(url: string) {
  const res = await fetch(smallerImageUrl(url), { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Couldn't fetch a photo (${res.status})`);

  const type = res.headers.get("content-type") ?? "image/jpeg";
  if (!type.startsWith("image/")) throw new Error("One of the uploads isn't an image");

  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.byteLength > MAX_IMAGE_BYTES) throw new Error("A photo is too large to read");

  return { mime_type: type.split(";")[0]!, data: buffer.toString("base64") };
}

/**
 * Sends the prompt and the images in one request and parses the JSON reply.
 *
 * Throws when Gemini can't be reached or refuses, so the caller can record
 * "couldn't check" rather than a wrong answer. Returns undefined when a reply
 * came back but wasn't JSON.
 */
export async function askGeminiWithImages<T>(
  prompt: string,
  imageUrls: string[]
): Promise<T | undefined> {
  if (!env.GEMINI_API_KEY) throw new Error("The photo reader isn't configured (GEMINI_API_KEY)");

  const images = await Promise.all(imageUrls.map(downloadImage));

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }, ...images.map((image) => ({ inline_data: image }))],
          },
        ],
        // Describing what is in a photo, not writing: no room for invention.
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    }
  );

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error(`[gemini] ${res.status}: ${detail.slice(0, 300)}`);
    throw new Error(
      res.status === 429
        ? "The photo reader is busy, try again shortly"
        : "The photo reader couldn't be reached"
    );
  }

  const body = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

  try {
    return JSON.parse(text) as T;
  } catch {
    console.error(`[gemini] unparseable reply: ${text.slice(0, 200)}`);
    return undefined;
  }
}
