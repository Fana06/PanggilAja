import test from "node:test";
import assert from "node:assert/strict";
import { mitraIsAvailable, mitraMatchesBooking } from "../src/utils/bookingMatching.js";

test("matching requires a service area and honors explicit gender preferences", () => {
  const profile = { city: "Yogyakarta", serviceArea: "Sleman; Bantul", gender: "FEMALE" };

  assert.equal(mitraMatchesBooking(profile, { serviceCity: "Sleman", genderPreference: "FEMALE" }), true);
  assert.equal(mitraMatchesBooking(profile, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), true);
  assert.equal(mitraMatchesBooking(profile, { serviceCity: "Yogyakarta", genderPreference: "MALE" }), false);
  assert.equal(mitraMatchesBooking({ ...profile, city: "Kota Yogyakarta" }, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), true);
  assert.equal(mitraMatchesBooking({ ...profile, serviceArea: null, city: null }, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), false);
});

test("matching excludes schedule overlaps and bookings without a known end time", () => {
  const requested = "2026-12-20T10:00:00.000Z";
  assert.equal(mitraIsAvailable([], requested, 60), true);
  assert.equal(mitraIsAvailable([
    { scheduledAt: "2026-12-20T10:30:00.000Z", service: { estimatedMinutes: 45 } }
  ], requested, 60), false);
  assert.equal(mitraIsAvailable([
    { scheduledAt: "2026-12-20T11:00:00.000Z", service: { estimatedMinutes: 45 } }
  ], requested, 60), true);
  assert.equal(mitraIsAvailable([
    { scheduledAt: null, service: { estimatedMinutes: 45 } }
  ], requested, 60), false);
  assert.equal(mitraIsAvailable([], "2020-12-20T10:00:00.000Z", 60), false);
});
