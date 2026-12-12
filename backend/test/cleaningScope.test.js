import test from "node:test";
import assert from "node:assert/strict";
import { isCleaningServiceTitle } from "../src/utils/cleaningScope.js";

test("cleaning service titles accept cleaning work and target-area descriptions", () => {
  for (const title of [
    "Pembersihan Rumah Menyeluruh",
    "Deep Cleaning Kamar Mandi",
    "Cuci Sofa dan Kasur",
    "Sanitasi Dapur"
  ]) {
    assert.equal(isCleaningServiceTitle(title), true, title);
  }
});

test("unrelated repair and vehicle service titles are outside the cleaning scope", () => {
  for (const title of ["Servis AC Rumah", "Perbaikan Keran & Pipa", "Servis Motor"]) {
    assert.equal(isCleaningServiceTitle(title), false, title);
  }
});
