import test from "node:test";
import assert from "node:assert/strict";
import { seedBlockedReason } from "../src/utils/seedGuard.js";

test("seed ditolak saat NODE_ENV=production", () => {
  assert.match(seedBlockedReason({ NODE_ENV: "production" }), /production/);
});

test("seed diizinkan di lingkungan lokal", () => {
  assert.equal(seedBlockedReason({ NODE_ENV: "development" }), null);
  assert.equal(seedBlockedReason({}), null);
});
