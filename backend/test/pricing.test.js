import test from "node:test";
import assert from "node:assert/strict";
import { calculateAddonFee, calculateBaseTariff, roundTransportationFee } from "../src/utils/pricing.js";

test("cleaning tariff rounds up to the configured increment", () => {
  assert.equal(calculateBaseTariff(9), 35000);
  assert.equal(calculateBaseTariff(10, 10000, 1750, 1000), 28000);
});

test("transport fee starts after two kilometers and rounds half kilometers up", () => {
  assert.equal(roundTransportationFee(2), 0);
  assert.equal(roundTransportationFee(2.49), 0);
  assert.equal(roundTransportationFee(2.5), 2000);
  assert.equal(roundTransportationFee(4), 4000);
});

test("addon fees handle per-unit items and tiered quantities", () => {
  assert.equal(calculateAddonFee({
    unitPrice: 15000,
    unitQuantity: 1,
    additionalPrice: 0,
    additionalQuantity: 0
  }, 3), 45000);
  assert.equal(calculateAddonFee({
    unitPrice: 10000,
    unitQuantity: 15,
    additionalPrice: 5000,
    additionalQuantity: 10
  }, 26), 20000);
  assert.equal(calculateAddonFee({
    unitPrice: 10000,
    unitQuantity: 15,
    additionalPrice: 5000,
    additionalQuantity: 10
  }, 15), 10000);
});
