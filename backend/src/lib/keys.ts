import { createHash, randomBytes } from "node:crypto";

// Crockford base32: no I, L, O or U, so keys are easy to read and type.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** MKOS-XXXX-XXXX-XXXX-XXXX (16 random characters = 80 bits of entropy). */
export function generateInvitationKey(): string {
  // 256 is divisible by 32, so (byte & 31) is unbiased.
  const chars = Array.from(randomBytes(16), (b) => ALPHABET[b & 31]).join("");
  return `MKOS-${chars.match(/.{4}/g)!.join("-")}`;
}

/** Case, spaces and dashes are ignored when a key is typed in. */
export function canonicalKey(key: string): string {
  return key.trim().toUpperCase().replace(/[\s-]/g, "");
}

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

/** Hash used to STORE new keys. */
export function hashKey(key: string): string {
  return sha256(canonicalKey(key));
}

/**
 * Hashes to try when LOOKING UP a key. The second entry keeps keys created
 * before this change (format MOS-<hex>, hashed with dashes intact) working.
 */
export function keyHashCandidates(key: string): string[] {
  return [...new Set([hashKey(key), sha256(key.trim().toUpperCase())])];
}