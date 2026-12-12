import test from "node:test";
import assert from "node:assert/strict";
import { canAuthenticateUser, hasActiveOperationalAccess } from "../src/utils/accountAccess.js";

const user = (role, status, verificationStatus) => ({
  role,
  status,
  mitraProfile: verificationStatus
    ? { verificationStatus, businessType: "CLEANING" }
    : null
});

test("pending and rejected Mitra may authenticate but cannot use operational routes", () => {
  for (const status of ["PENDING", "REJECTED"]) {
    const mitra = user("MITRA", status, status);
    assert.equal(canAuthenticateUser(mitra), true);
    assert.equal(hasActiveOperationalAccess(mitra), false);
  }
});

test("only active approved Mitra gets operational access", () => {
  assert.equal(hasActiveOperationalAccess(user("MITRA", "ACTIVE", "APPROVED")), true);
  assert.equal(hasActiveOperationalAccess(user("MITRA", "ACTIVE", "PENDING")), false);
  assert.equal(canAuthenticateUser(user("MITRA", "SUSPENDED", "APPROVED")), false);
  assert.equal(canAuthenticateUser({ role: "MITRA", status: "ACTIVE", mitraProfile: { businessType: "ERRAND", verificationStatus: "APPROVED" } }), false);
  assert.equal(hasActiveOperationalAccess({ role: "MITRA", status: "ACTIVE", mitraProfile: { businessType: "ERRAND", verificationStatus: "APPROVED" } }), false);
});

test("customer and admin session access remains status-gated", () => {
  assert.equal(canAuthenticateUser(user("CUSTOMER", "ACTIVE")), true);
  assert.equal(hasActiveOperationalAccess(user("ADMIN", "ACTIVE")), true);
  assert.equal(canAuthenticateUser(user("CUSTOMER", "PENDING")), false);
  assert.equal(canAuthenticateUser(user("ADMIN", "SUSPENDED")), false);
});
