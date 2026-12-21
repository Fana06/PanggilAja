import test from "node:test";
import assert from "node:assert/strict";
import { getPaymentInstructions } from "../src/utils/paymentInstructions.js";

test("getPaymentInstructions falls back cleanly to simulation channels when env is unconfigured", () => {
  const result = getPaymentInstructions({});
  assert.equal(result.configured, false);
  assert.equal(result.isDemo, true);
  assert.equal(result.channels.length, 2);
  assert.equal(result.qrisImageUrl, null);
  assert.ok(result.note.length > 10);
});

test("getPaymentInstructions returns configured bank, e-wallet, and QRIS from env", () => {
  const result = getPaymentInstructions({
    PAYMENT_BANK_NAME: "BRI",
    PAYMENT_ACCOUNT_NUMBER: "001122334455",
    PAYMENT_ACCOUNT_HOLDER: "CV PanggilAja",
    PAYMENT_EWALLET_NAME: "DANA",
    PAYMENT_EWALLET_NUMBER: "081234567890",
    PAYMENT_QRIS_IMAGE_URL: "/qris.png",
    PAYMENT_QRIS_MERCHANT: "PanggilAja UMY"
  });
  assert.equal(result.configured, true);
  assert.equal(result.isDemo, false);
  assert.equal(result.channels.length, 2);
  assert.deepEqual(result.channels[0], {
    type: "BANK",
    label: "BRI",
    accountNumber: "001122334455",
    accountHolder: "CV PanggilAja"
  });
  assert.deepEqual(result.channels[1], {
    type: "EWALLET",
    label: "DANA",
    accountNumber: "081234567890",
    accountHolder: "CV PanggilAja"
  });
  assert.equal(result.qrisImageUrl, "/qris.png");
  assert.equal(result.qrisMerchant, "PanggilAja UMY");
});
