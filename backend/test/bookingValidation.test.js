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
  // 08:30 UTC = 15:30 WIB
  const now = new Date("2026-12-16T08:30:00.000Z");
  const wib = (iso) => new Date(`${iso}+07:00`);
  assert.match(validateBookingSchedule(wib("2026-12-15T15:00:00"), now), /sudah lewat/);
  assert.match(validateBookingSchedule(wib("2026-12-16T15:00:00"), now), /sudah lewat/);
  assert.match(validateBookingSchedule(wib("2026-12-16T16:00:00"), now), /paling cepat/);
  assert.equal(validateBookingSchedule(wib("2026-12-16T17:00:00"), now), null);
  assert.equal(validateBookingSchedule(wib("2027-01-14T15:00:00"), now), null);
  assert.match(validateBookingSchedule(wib("2027-01-16T09:00:00"), now), /paling lambat/);
  assert.match(validateBookingSchedule(new Date("invalid"), now), /tidak valid/);
});

test("booking schedule only accepts hourly WIB slots from 07:00 to 18:00", async () => {
  const { validateBookingSchedule } = await import("../src/utils/bookingValidation.js");
  const now = new Date("2026-12-16T00:00:00.000Z"); // 07:00 WIB
  const wib = (iso) => new Date(`${iso}+07:00`);
  assert.equal(validateBookingSchedule(wib("2026-12-17T07:00:00"), now), null);
  assert.equal(validateBookingSchedule(wib("2026-12-17T18:00:00"), now), null);
  assert.match(validateBookingSchedule(wib("2026-12-17T06:00:00"), now), /WIB/);
  assert.match(validateBookingSchedule(wib("2026-12-17T19:00:00"), now), /WIB/);
  assert.match(validateBookingSchedule(wib("2026-12-17T09:30:00"), now), /tepat setiap jam/);
  // 07:00 WITA = 06:00 WIB: tidak boleh lolos hanya karena jam perangkat customer berbeda.
  assert.match(validateBookingSchedule(new Date("2026-12-17T07:00:00+08:00"), now), /WIB/);
});

test("booking input rejects short addresses and non-letter city names", () => {
  assert.throws(() => bookingInput.parse({ ...validBooking, serviceAddress: "Jl. A" }), (error) => error.name === "ZodError");
  assert.throws(() => bookingInput.parse({ ...validBooking, serviceCity: "12345" }), (error) => error.name === "ZodError");
  assert.equal(bookingInput.parse({ ...validBooking, serviceCity: "Kab. Sleman" }).serviceCity, "Kab. Sleman");
});
