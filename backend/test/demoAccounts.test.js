import test from "node:test";
import assert from "node:assert/strict";
import { isDemoAccountBlocked, isDemoAccountEmail } from "../src/utils/demoAccounts.js";

test("email berdomain demo dikenali, tanpa peduli huruf besar/kecil", () => {
  assert.equal(isDemoAccountEmail("admin@panggilaja.local"), true);
  assert.equal(isDemoAccountEmail(" Mitra@PanggilAja.Local "), true);
  assert.equal(isDemoAccountEmail("budi@gmail.com"), false);
  assert.equal(isDemoAccountEmail("panggilaja.local@gmail.com"), false);
  assert.equal(isDemoAccountEmail(undefined), false);
});

test("akun demo diblokir hanya pada production", () => {
  const demo = { email: "admin@panggilaja.local" };
  assert.equal(isDemoAccountBlocked(demo, { NODE_ENV: "production" }), true);
  assert.equal(isDemoAccountBlocked(demo, { NODE_ENV: "development" }), false);
  assert.equal(isDemoAccountBlocked(demo, {}), false);
});

test("akun biasa tidak pernah diblokir", () => {
  assert.equal(isDemoAccountBlocked({ email: "budi@gmail.com" }, { NODE_ENV: "production" }), false);
});
