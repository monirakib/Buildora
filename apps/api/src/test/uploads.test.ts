/**
 * Proves uploads are judged by what the file really is, not by the name and
 * content-type the sender wrote on it.
 *
 * Cloudinary is not configured in the test setup, so a file that passes the
 * check reaches the controller and gets 503 "aren't configured". That is the
 * signal "the content check let it through"; a refused file gets 400 first.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UserRole } from "@buildora/shared";
import { startTestApi, type TestApi } from "./harness";
import { sniffFileKind } from "../utils/fileType";

// The smallest real beginnings of each format — enough for the magic bytes.
const PNG = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(16)]);
const JPEG = Buffer.concat([Buffer.from("ffd8ffe0", "hex"), Buffer.alloc(16)]);
const GIF = Buffer.from("GIF89a" + "\0".repeat(16), "latin1");
const WEBP = Buffer.from("RIFF\0\0\0\0WEBPVP8 " + "\0".repeat(8), "latin1");
const HEIC = Buffer.from("\0\0\0\x18ftypheic" + "\0".repeat(16), "latin1");
const AVIF = Buffer.from("\0\0\0\x18ftypavif" + "\0".repeat(16), "latin1");
const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n", "latin1");
const GLB = Buffer.concat([Buffer.from("glTF", "latin1"), Buffer.alloc(20)]);
const GLTF = Buffer.from('{ "asset": { "version": "2.0" }, "scenes": [] }', "utf8");
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
const TEXT = Buffer.from("this is not an image at all");

describe("sniffFileKind", () => {
  it("recognises each accepted format from its first bytes", () => {
    expect(sniffFileKind(JPEG)).toBe("jpeg");
    expect(sniffFileKind(PNG)).toBe("png");
    expect(sniffFileKind(GIF)).toBe("gif");
    expect(sniffFileKind(WEBP)).toBe("webp");
    expect(sniffFileKind(HEIC)).toBe("heic");
    expect(sniffFileKind(AVIF)).toBe("avif");
    expect(sniffFileKind(PDF)).toBe("pdf");
    expect(sniffFileKind(GLB)).toBe("glb");
    expect(sniffFileKind(GLTF)).toBe("gltf");
  });

  it("recognises nothing in SVG, plain text or an empty file", () => {
    expect(sniffFileKind(SVG)).toBeNull();
    expect(sniffFileKind(TEXT)).toBeNull();
    expect(sniffFileKind(Buffer.alloc(0))).toBeNull();
  });

  it("accepts a PDF with a few stray bytes before its header, as scanners produce", () => {
    expect(sniffFileKind(Buffer.concat([Buffer.from("\r\n\r\n"), PDF]))).toBe("pdf");
  });
});

describe("upload endpoints", () => {
  let api: TestApi;
  let token: string;

  beforeAll(async () => {
    api = await startTestApi();
    token = (await api.createUser("uploader", UserRole.LAND_OWNER)).token;
  }, 120_000);

  afterAll(async () => {
    await api?.stop();
  });

  /** Posts one file as multipart, claiming whatever name and content-type we give it. */
  async function upload(
    path: string,
    field: string,
    bytes: Buffer,
    filename: string,
    claimedType: string
  ) {
    const form = new FormData();
    form.append(field, new Blob([new Uint8Array(bytes)], { type: claimedType }), filename);
    const res = await fetch(api.base + path, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    return res.status;
  }

  it("refuses an SVG sent as an image, even though its content-type starts with image/", async () => {
    expect(await upload("/uploads/image", "image", SVG, "logo.svg", "image/svg+xml")).toBe(400);
  });

  it("refuses a text file renamed to .png and labelled image/png", async () => {
    expect(await upload("/uploads/image", "image", TEXT, "cat.png", "image/png")).toBe(400);
  });

  it("refuses a PDF on the image endpoint", async () => {
    expect(await upload("/uploads/image", "image", PDF, "plan.pdf", "image/png")).toBe(400);
  });

  it("lets real images through the check, whatever name they carry", async () => {
    // 503 = past the content check, stopped only by the missing Cloudinary keys.
    expect(await upload("/uploads/image", "image", PNG, "a.png", "image/png")).toBe(503);
    expect(await upload("/uploads/image", "image", JPEG, "b.jpg", "image/jpeg")).toBe(503);
    expect(await upload("/uploads/image", "image", WEBP, "c.webp", "image/webp")).toBe(503);
    expect(await upload("/uploads/image", "image", HEIC, "d.heic", "image/heic")).toBe(503);
  });

  it("accepts a PDF or an image on the document endpoint but not SVG or text", async () => {
    expect(await upload("/uploads/document", "document", PDF, "p.pdf", "application/pdf")).toBe(
      503
    );
    expect(await upload("/uploads/document", "document", PNG, "p.png", "image/png")).toBe(503);
    expect(await upload("/uploads/document", "document", SVG, "p.svg", "image/svg+xml")).toBe(400);
    expect(await upload("/uploads/document", "document", TEXT, "p.pdf", "application/pdf")).toBe(
      400
    );
  });

  it("accepts a real .glb on the model endpoint but not an image or text with a .glb name", async () => {
    expect(await upload("/uploads/model", "model", GLB, "house.glb", "model/gltf-binary")).toBe(
      503
    );
    expect(await upload("/uploads/model", "model", PNG, "house.glb", "model/gltf-binary")).toBe(
      400
    );
    expect(await upload("/uploads/model", "model", TEXT, "house.glb", "model/gltf-binary")).toBe(
      400
    );
  });
});
