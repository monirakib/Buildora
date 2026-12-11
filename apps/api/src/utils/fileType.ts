import type { NextFunction, Request, Response } from "express";

/**
 * Working out what a file really is from its first bytes.
 *
 * multer's `fileFilter` only sees the name and the content-type header the
 * browser (or a script) claimed, and both are free to lie: a file called
 * `cat.png` sent as `image/png` can be anything, and `image/svg+xml` passes a
 * "starts with image/" test even though an SVG can carry scripts. Real formats
 * start with fixed "magic" bytes, so we check those instead.
 */

export type FileKind = "jpeg" | "png" | "gif" | "webp" | "heic" | "avif" | "pdf" | "glb" | "gltf";

/** What the image endpoint accepts. SVG is deliberately not here. */
export const IMAGE_KINDS: FileKind[] = ["jpeg", "png", "gif", "webp", "heic", "avif"];
/** Permit paperwork: scanned PDFs or photographed pages. */
export const DOCUMENT_KINDS: FileKind[] = ["pdf", ...IMAGE_KINDS];
/** 3D design models. */
export const MODEL_KINDS: FileKind[] = ["glb", "gltf"];

/** Compares the bytes at `offset` with an ASCII string. */
function hasText(buf: Buffer, offset: number, text: string) {
  return (
    buf.length >= offset + text.length &&
    buf.toString("latin1", offset, offset + text.length) === text
  );
}

/** Returns the file's real kind, or null when it is none of the kinds we know. */
export function sniffFileKind(buf: Buffer): FileKind | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    return "png";
  }
  if (hasText(buf, 0, "GIF87a") || hasText(buf, 0, "GIF89a")) return "gif";
  // WebP is a RIFF container: "RIFF", a 4-byte size, then "WEBP".
  if (hasText(buf, 0, "RIFF") && hasText(buf, 8, "WEBP")) return "webp";
  // HEIC and AVIF are ISO "ftyp" files; the 4 letters after it name the brand.
  if (hasText(buf, 4, "ftyp")) {
    const brand = buf.toString("latin1", 8, 12);
    if (brand === "avif" || brand === "avis") return "avif";
    if (["heic", "heix", "hevc", "hevx", "mif1", "msf1"].includes(brand)) return "heic";
  }
  // Readers accept the PDF header anywhere in the first 1 KB, and some
  // scanners put a few stray bytes before it.
  if (buf.subarray(0, 1024).includes("%PDF-", 0, "latin1")) return "pdf";
  if (hasText(buf, 0, "glTF")) return "glb";
  // A .gltf is JSON: it opens with "{" and has an "asset" entry near the top.
  const head = buf.toString("utf8", 0, 4096).replace(/^﻿/, "").trimStart();
  if (head.startsWith("{") && head.includes('"asset"')) return "gltf";
  return null;
}

/** Recorded audio the voice diary accepts, named by the file extension it is sent as. */
export type AudioKind = "webm" | "ogg" | "wav" | "mp3" | "m4a";

/**
 * Works out what a voice recording is from its first bytes. Browsers record
 * WebM (Chrome, Firefox, Android) or MP4/M4A (Safari, iPhone); the others are
 * here for uploaded voice notes.
 */
export function sniffAudioKind(buf: Buffer): AudioKind | null {
  if (buf.length >= 4 && buf.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex"))) return "webm";
  if (hasText(buf, 0, "OggS")) return "ogg";
  if (hasText(buf, 0, "RIFF") && hasText(buf, 8, "WAVE")) return "wav";
  if (hasText(buf, 0, "ID3") || (buf[0] === 0xff && (buf[1]! & 0xe0) === 0xe0)) return "mp3";
  // MP4 audio is an ISO "ftyp" file, like HEIC photos; those brands are images.
  if (hasText(buf, 4, "ftyp")) {
    const brand = buf.toString("latin1", 8, 12);
    if (!["heic", "heix", "hevc", "hevx", "mif1", "msf1", "avif", "avis"].includes(brand)) {
      return "m4a";
    }
  }
  return null;
}

/**
 * Express middleware, placed right after multer: refuses the upload unless the
 * file's real kind is one of `allowed`. With no file attached it does nothing,
 * so the controller's own "attach a file" message still applies.
 */
export function requireFileKind(allowed: FileKind[], message: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.file) return next();
    const kind = sniffFileKind(req.file.buffer);
    if (kind && allowed.includes(kind)) return next();
    return res.status(400).json({ error: { message } });
  };
}
