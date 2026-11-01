import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** 256-bit URL-safe random token. */
export function randomToken(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function hmac(secret: string, value: string) {
  return createHmac("sha256", secret).update(value, "utf8").digest("hex");
}

/** Constant-time string comparison (length leak only). */
export function safeEqual(a: string | null | undefined, b: string | null | undefined) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) {
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function hashEmail(email: string) {
  return sha256(normalizeEmail(email));
}

/** "jane.doe@gmail.com" → "j•••e@gmail.com" for admin display without exposing the address. */
export function maskEmail(email: string) {
  const [local, domain] = normalizeEmail(email).split("@");
  if (!domain) return "•••";
  const shown = local.length <= 2 ? local[0] ?? "" : `${local[0]}•••${local[local.length - 1]}`;
  return `${shown}@${domain}`;
}
