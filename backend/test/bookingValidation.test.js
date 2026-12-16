import test from "node:test";
import assert from "node:assert/strict";
import { bookingInput } from "../src/utils/bookingValidation.js";

const validBooking = {
  serviceId: "9df0b8d5-2d55-476d-a056-37a5100907f7",
  serviceAddress: "Jl. Contoh No. 10",
  serviceCity: "Yogyakarta",
  scheduledAt: "2026-12-20T10:00:00.000Z",
  roomLength: 4,
  roomWidth: 3,
  transportationDistance: 0,
  genderPreference: "ANY",
  photoPermission: false,
  approved: true,
  addons: []
};

test("booking input requires every operational choice but leaves notes optional", () => {
  assert.equal(bookingInput.parse(validBooking).notes, undefined);
  assert.throws(() => bookingInput.parse({}), (error) =>
    error.name === "ZodError" && error.issues.some((issue) => issue.path[0] === "scheduledAt")
  );
  assert.throws(() => bookingInput.parse({ ...validBooking, photoPermission: undefined }), (error) => error.name === "ZodError");
  assert.throws(() => bookingInput.parse({ ...validBooking, transportationDistance: "" }), (error) => error.name === "ZodError");
  assert.throws(() => bookingInput.parse({ ...validBooking, addons: undefined }), (error) => error.name === "ZodError");
});

test("booking input rejects invalid schedules, dimensions, and duplicate add-ons", () => {
  assert.throws(() => bookingInput.parse({ ...validBooking, scheduledAt: "not-a-date" }), (error) => error.name === "ZodError");
  assert.throws(() => bookingInput.parse({ ...validBooking, roomLength: 0 }), (error) => error.name === "ZodError");
  assert.throws(() => bookingInput.parse({
    ...validBooking,
    addons: [{ key: "windows", quantity: 1 }, { key: "windows", quantity: 2 }]
  }), (error) => error.name === "ZodError");
});

test("booking schedule rejects yesterday, too-soon, and too-far dates", async () => {
  const { validateBookingSchedule } = await import("../src/utils/bookingValidation.js");
  const now = new Date("2026-12-16T08:00:00.000Z");
  const minutes = (value) => new Date(now.getTime() + value * 60000);
  assert.match(validateBookingSchedule(minutes(-24 * 60), now), /sudah lewat/);
  assert.match(validateBookingSchedule(minutes(-1), now), /sudah lewat/);
  assert.match(validateBookingSchedule(minutes(30), now), /paling cepat/);
  assert.equal(validateBookingSchedule(minutes(60), now), null);
  assert.equal(validateBookingSchedule(minutes(29 * 24 * 60), now), null);
  assert.match(validateBookingSchedule(minutes(31 * 24 * 60), now), /paling lambat/);
  assert.match(validateBookingSchedule(new Date("invalid"), now), /tidak valid/);
});

test("booking input rejects short addresses and non-letter city names", () => {
  assert.throws(() => bookingInput.parse({ ...validBooking, serviceAddress: "Jl. A" }), (error) => error.name === "ZodError");
  assert.throws(() => bookingInput.parse({ ...validBooking, serviceCity: "12345" }), (error) => error.name === "ZodError");
  assert.equal(bookingInput.parse({ ...validBooking, serviceCity: "Kab. Sleman" }).serviceCity, "Kab. Sleman");
});
