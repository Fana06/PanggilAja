import test from "node:test";
import assert from "node:assert/strict";
import { ALLOWED_ADMIN_EMAIL, canAuthenticateUser, getAuthRejectionMessage, hasActiveOperationalAccess, isAllowedAdminAccount } from "../src/utils/accountAccess.js";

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
  assert.equal(getAuthRejectionMessage(user("CUSTOMER", "SUSPENDED")), "Akun Anda dinonaktifkan. Hubungi administrator.");
  assert.equal(getAuthRejectionMessage(user("MITRA", "SUSPENDED", "APPROVED")), "Akun Anda dinonaktifkan. Hubungi administrator.");
  assert.equal(
    getAuthRejectionMessage(user("MITRA", "ACTIVE", "PENDING")),
    "Akun tidak dapat digunakan atau status verifikasi tidak konsisten. Hubungi administrator."
  );
  assert.equal(getAuthRejectionMessage(user("CUSTOMER", "ACTIVE")), null);
});

test("admin login is restricted to panggilaja.admin@gmail.com (plus local demo outside production)", () => {
  assert.equal(ALLOWED_ADMIN_EMAIL, "panggilaja.admin@gmail.com");
  assert.equal(isAllowedAdminAccount({ role: "ADMIN", email: "panggilaja.admin@gmail.com" }, { NODE_ENV: "production" }), true);
  assert.equal(isAllowedAdminAccount({ role: "ADMIN", email: "PanggilAja.Admin@gmail.com" }, { NODE_ENV: "production" }), true);
  assert.equal(isAllowedAdminAccount({ role: "ADMIN", email: "admin@panggilaja.local" }, { NODE_ENV: "development" }), true);
  assert.equal(isAllowedAdminAccount({ role: "ADMIN", email: "admin@panggilaja.local" }, { NODE_ENV: "production" }), false);
  assert.equal(isAllowedAdminAccount({ role: "ADMIN", email: "other@gmail.com" }, { NODE_ENV: "production" }), false);
  assert.equal(isAllowedAdminAccount({ role: "ADMIN", email: "other@gmail.com" }, { NODE_ENV: "development" }), false);
  assert.equal(isAllowedAdminAccount({ role: "CUSTOMER", email: "other@gmail.com" }, { NODE_ENV: "production" }), true);
});
