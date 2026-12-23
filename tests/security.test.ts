import { describe, expect, it } from "vitest";
import { isAdminEmail, parseAdminEmails } from "@/lib/env";
import {
  MAX_PHOTO_BYTES,
  hashJoinCode,
  validateWebpPhotoDataUrl,
  verifyJoinCode,
} from "@/lib/security";
import { formatUtcToIstInput, parseIstInputToUtcIso } from "@/lib/time";

function makeMinimalWebp(totalBytes: number): Buffer {
  const buf = Buffer.alloc(totalBytes, 0);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(Math.max(4, totalBytes - 8), 4);
  buf.write("WEBP", 8, "ascii");
  return buf;
}

describe("A4 — Security & photo validation", () => {
  it("hashes and verifies club join codes with constant-time scrypt", () => {
    const hash = hashJoinCode("XPLOR2026");
    expect(hash).not.toContain("XPLOR2026");
    expect(verifyJoinCode("XPLOR2026", hash)).toBe(true);
    expect(verifyJoinCode("  XPLOR2026  ", hash)).toBe(true);
    expect(verifyJoinCode("WRONG", hash)).toBe(false);
    expect(verifyJoinCode("XPLOR2026", "malformed")).toBe(false);
  });

  it("accepts valid WebP data URLs <= 50 KB", () => {
    const tiny = makeMinimalWebp(64);
    expect(validateWebpPhotoDataUrl(`data:image/webp;base64,${tiny.toString("base64")}`).ok).toBe(
      true,
    );

    const exactLimit = makeMinimalWebp(MAX_PHOTO_BYTES);
    const res = validateWebpPhotoDataUrl(
      `data:image/webp;base64,${exactLimit.toString("base64")}`,
    );
    expect(res.ok).toBe(true);
    expect(res.byteLength).toBe(MAX_PHOTO_BYTES);
  });

  it("rejects non-WebP, spoofed WebP headers, and > 50 KB images", () => {
    expect(
      validateWebpPhotoDataUrl("data:image/png;base64,iVBORw0KGgo=").ok,
    ).toBe(false);
    expect(validateWebpPhotoDataUrl("https://evil.example/a.webp").ok).toBe(false);

    // Spoofed PNG bytes wearing data:image/webp;base64, header
    const fakePng = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    expect(
      validateWebpPhotoDataUrl(`data:image/webp;base64,${fakePng.toString("base64")}`).ok,
    ).toBe(false);

    const tooBig = makeMinimalWebp(MAX_PHOTO_BYTES + 1);
    expect(
      validateWebpPhotoDataUrl(`data:image/webp;base64,${tooBig.toString("base64")}`).ok,
    ).toBe(false);
  });

  it("parses ADMIN_EMAILS and requires emailVerified === true", () => {
    const set = parseAdminEmails(" Alice@Vnr.in , bob@vnr.in ,,");
    expect(set.has("alice@vnr.in")).toBe(true);
    expect(set.has("bob@vnr.in")).toBe(true);
    expect(set.size).toBe(2);

    expect(isAdminEmail("ALICE@vnr.in", true, "alice@vnr.in")).toBe(true);
    expect(isAdminEmail("alice@vnr.in", false, "alice@vnr.in")).toBe(false);
    expect(isAdminEmail("eve@vnr.in", true, "alice@vnr.in")).toBe(false);
  });

  it("round-trips IST (+05:30) datetime inputs accurately", () => {
    const utc = parseIstInputToUtcIso("2026-12-25T18:30");
    expect(utc).toBe("2026-12-25T13:00:00.000Z");
    expect(formatUtcToIstInput(utc)).toBe("2026-12-25T18:30");

    const utcExplicit = parseIstInputToUtcIso("2026-12-25T00:15+05:30");
    expect(utcExplicit).toBe("2026-12-24T18:45:00.000Z");
    expect(formatUtcToIstInput(utcExplicit)).toBe("2026-12-25T00:15");
  });
});
