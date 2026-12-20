import test from "node:test";
import assert from "node:assert/strict";
import { bookingInput } from "../src/utils/bookingValidation.js";
import { DEFAULT_CLEANING_ADDONS, SEEDED_SERVICE_ID } from "../src/utils/defaultAddons.js";
import { calculateAddonFee } from "../src/utils/pricing.js";

test("seeded service ID passes bookingInput RFC 4122 UUID validation", () => {
  const parsed = bookingInput.shape.serviceId.safeParse(SEEDED_SERVICE_ID);
  assert.equal(parsed.success, true);
});

test("default cleaning add-ons match PanggilAja pricing rules", () => {
  const byKey = Object.fromEntries(DEFAULT_CLEANING_ADDONS.map((addon) => [addon.key, addon]));
  assert.deepEqual(Object.keys(byKey).sort(), ["bathroom", "bedding", "clothes", "dishes"]);
  assert.equal(calculateAddonFee(byKey.bathroom, 1), 15000);
  assert.equal(calculateAddonFee(byKey.clothes, 15), 10000);
  assert.equal(calculateAddonFee(byKey.clothes, 25), 15000);
  assert.equal(calculateAddonFee(byKey.dishes, 10), 5000);
  assert.equal(calculateAddonFee(byKey.dishes, 20), 8000);
  assert.equal(calculateAddonFee(byKey.bedding, 1), 5000);
});
