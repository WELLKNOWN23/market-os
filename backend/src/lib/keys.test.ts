import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  generateInvitationKey,
  hashKey,
  keyHashCandidates,
} from "./keys";

test("generated keys match MKOS-XXXX-XXXX-XXXX-XXXX and are unique", () => {
  const keys = new Set(Array.from({ length: 500 }, generateInvitationKey));
  assert.equal(keys.size, 500);
  for (const k of keys) {
    assert.match(k, /^MKOS(-[0-9A-HJKMNP-TV-Z]{4}){4}$/);
  }
});

test("typed variations hash to the same value", () => {
  const k = generateInvitationKey();
  assert.equal(hashKey(k), hashKey(k.toLowerCase()));
  assert.equal(hashKey(k), hashKey(k.replace(/-/g, " ")));
  assert.ok(keyHashCandidates(` ${k.toLowerCase()} `).includes(hashKey(k)));
});

test("legacy MOS-<hex> keys still resolve to their stored hash", () => {
  const legacy = "MOS-" + "AB12".repeat(9);
  const storedHash = createHash("sha256").update(legacy).digest("hex");
  assert.ok(keyHashCandidates(legacy.toLowerCase()).includes(storedHash));
});