import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const MAX_PHOTO_BYTES = 50 * 1024; // 50 KB exact decoded cap
const WEBP_DATA_URL_PREFIX = "data:image/webp;base64,";
const BASE64_BODY_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * Hash a club join code using scrypt with a 16-byte random salt.
 * Stored as `<saltHex>:<hashHex>`.
 */
export function hashJoinCode(code: string): string {
  const normalized = code.trim();
  const salt = randomBytes(16);
  const derived = scryptSync(normalized, salt, 32);
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

/**
 * Verify a candidate join code against a stored `<saltHex>:<hashHex>` value
 * using constant-time comparison.
 */
export function verifyJoinCode(candidate: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [saltHex, hashHex] = parts;
  if (!saltHex || !hashHex) return false;
  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(hashHex, "hex");
    if (salt.length === 0 || expected.length !== 32) return false;
    const actual = scryptSync(candidate.trim(), salt, 32);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export interface PhotoValidationResult {
  ok: boolean;
  error?: string;
  byteLength?: number;
}

/**
 * Strictly validate an optional client-compressed WebP data URL:
 * - Must start with `data:image/webp;base64,`
 * - Must contain valid base64 body
 * - Decoded size must be > 0 and <= 50 KB (51,200 bytes)
 * - Magic bytes must be `RIFF....WEBP` (rejects spoofed PNG/JPEG/SVG headers)
 */
export function validateWebpPhotoDataUrl(value: string): PhotoValidationResult {
  if (!value.startsWith(WEBP_DATA_URL_PREFIX)) {
    return {
      ok: false,
      error: "photo_data_url must use the data:image/webp;base64, format.",
    };
  }

  const base64Body = value.slice(WEBP_DATA_URL_PREFIX.length);
  if (base64Body.length === 0 || !BASE64_BODY_RE.test(base64Body)) {
    return { ok: false, error: "photo_data_url contains invalid base64 data." };
  }

  // Fast pre-check before decoding oversized payloads
  if (base64Body.length > Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 4) {
    return { ok: false, error: "photo_data_url exceeds the 50 KB limit." };
  }

  const bytes = Buffer.from(base64Body, "base64");
  if (bytes.byteLength === 0) {
    return { ok: false, error: "photo_data_url image payload is empty." };
  }
  if (bytes.byteLength > MAX_PHOTO_BYTES) {
    return { ok: false, error: "photo_data_url exceeds the 50 KB limit." };
  }

  if (bytes.byteLength < 12) {
    return { ok: false, error: "photo_data_url is not a valid WebP image." };
  }
  const riff = bytes.subarray(0, 4).toString("ascii");
  const webp = bytes.subarray(8, 12).toString("ascii");
  if (riff !== "RIFF" || webp !== "WEBP") {
    return { ok: false, error: "photo_data_url failed WebP signature check." };
  }

  return { ok: true, byteLength: bytes.byteLength };
}

export const ANTI_SPOILER_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
  "X-Robots-Tag": "noindex, nofollow",
};
