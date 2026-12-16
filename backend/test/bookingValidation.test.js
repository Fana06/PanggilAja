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
