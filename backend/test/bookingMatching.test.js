import test from "node:test";
import assert from "node:assert/strict";
import {
  mitraIsAvailable,
  mitraMatchesBooking,
  mitraMatchesWorkSchedule,
  mitraRatingEligible,
  sortMatchingCandidates,
  validateScheduleUpdateConflict
} from "../src/utils/bookingMatching.js";

test("matching requires a service area and honors explicit gender preferences", () => {
  const profile = { city: "Yogyakarta", serviceArea: "Sleman; Bantul", gender: "FEMALE" };

  assert.equal(mitraMatchesBooking(profile, { serviceCity: "Sleman", genderPreference: "FEMALE" }), true);
  assert.equal(mitraMatchesBooking(profile, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), true);
  assert.equal(mitraMatchesBooking(profile, { serviceCity: "Yogyakarta", genderPreference: "MALE" }), false);
  assert.equal(mitraMatchesBooking({ ...profile, city: "Kota Yogyakarta" }, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), true);
  assert.equal(mitraMatchesBooking({ ...profile, serviceArea: null, city: null }, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), false);
  assert.equal(mitraMatchesBooking({ ...profile, isAvailable: false }, { serviceCity: "Yogyakarta", genderPreference: "ANY" }), false);
});

test("matching excludes schedule overlaps and bookings without a known end time", () => {
  const baseMs = Date.now() + 2 * 24 * 60 * 60 * 1000;
  const requested = new Date(baseMs).toISOString();
  const overlapping = new Date(baseMs + 30 * 60000).toISOString();
  const nonOverlapping = new Date(baseMs + 60 * 60000).toISOString();

  assert.equal(mitraIsAvailable([], requested, 60), true);
  assert.equal(mitraIsAvailable([
    { scheduledAt: overlapping, service: { estimatedMinutes: 45 } }
  ], requested, 60), false);
  assert.equal(mitraIsAvailable([
    { scheduledAt: nonOverlapping, service: { estimatedMinutes: 45 } }
  ], requested, 60), true);
  assert.equal(mitraIsAvailable([
    { scheduledAt: null, service: { estimatedMinutes: 45 } }
  ], requested, 60), false);
  assert.equal(mitraIsAvailable([], "2020-12-20T10:00:00.000Z", 60), false);
});

test("rating eligibility accepts rating >= 4 and new Mitra with zero reviews", () => {
  assert.equal(mitraRatingEligible(null), true);
  assert.equal(mitraRatingEligible({ count: 0, average: 0 }), true);
  assert.equal(mitraRatingEligible({ count: 3, average: 4 }), true);
  assert.equal(mitraRatingEligible({ count: 2, average: 4.5 }), true);
  assert.equal(mitraRatingEligible({ count: 4, average: 3.99 }), false);
});

test("work schedule and availability matching enforces WIB days and hours", () => {
  // 2026-12-21 is Monday (day 1). 10:00 WIB = 03:00 UTC
  const monday10Wib = "2026-12-21T03:00:00.000Z";
  const monday17Wib = "2026-12-21T10:00:00.000Z";
  const profile = { isAvailable: true, workDays: [1, 2, 3, 4, 5], workStartHour: 8, workEndHour: 16 };

  assert.equal(mitraMatchesWorkSchedule(profile, monday10Wib), true);
  assert.equal(mitraMatchesWorkSchedule(profile, monday17Wib), false);
  assert.equal(mitraMatchesWorkSchedule({ ...profile, workDays: [2, 3] }, monday10Wib), false);
  assert.equal(mitraMatchesWorkSchedule({ ...profile, isAvailable: false }, monday10Wib), false);

  const conflicts = validateScheduleUpdateConflict([{ scheduledAt: monday17Wib }], profile);
  assert.equal(conflicts.length, 1);
});

test("sequential candidate sorting prefers higher rated Mitra and fewer active bookings", () => {
  const ordered = sortMatchingCandidates([
    { id: "low", ratingCount: 5, ratingAverage: 4.1, activeBookingCount: 0, createdAt: "2026-01-01T00:00:00Z" },
    { id: "new", ratingCount: 0, ratingAverage: 0, activeBookingCount: 0, createdAt: "2026-01-02T00:00:00Z" },
    { id: "top", ratingCount: 3, ratingAverage: 4.9, activeBookingCount: 1, createdAt: "2026-01-03T00:00:00Z" }
  ]);
  assert.deepEqual(ordered.map((c) => c.id), ["top", "new", "low"]);
});
