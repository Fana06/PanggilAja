import test from "node:test";
import assert from "node:assert/strict";
import {
  BI_FAST_FEE,
  calculateMitraEarnings,
  calculatePlatformCommission,
  calculateWithdrawalFee,
  computeWalletHoldBreakdown,
  jakartaDayStart,
  rupiahToPoints
} from "../src/utils/wallet.js";

test("earnings take 70% of service and add-on fees plus full transport fee", () => {
  const result = calculateMitraEarnings({
    totalPrice: 60000,
    priceBreakdown: { baseCleaningFee: 40000, addonFee: 10000, transportationFee: 10000 }
  });
  assert.equal(result.amount, 45000);
  assert.equal(result.usedFallback, false);
});

test("earnings fall back to 70% of total price when breakdown is missing", () => {
  assert.deepEqual(calculateMitraEarnings({ totalPrice: 75000, priceBreakdown: null }), { amount: 52500, usedFallback: true });
  assert.deepEqual(calculateMitraEarnings({ totalPrice: "75000.00", priceBreakdown: {} }), { amount: 52500, usedFallback: true });
});

test("WIB day starts at 17:00 UTC of the previous UTC date", () => {
  // 2026-12-16 06:00 WIB = 2026-12-15 23:00 UTC
  assert.equal(jakartaDayStart(new Date("2026-12-15T23:00:00Z")).toISOString(), "2026-12-15T17:00:00.000Z");
  // 2026-12-16 23:59 WIB = 2026-12-16 16:59 UTC
  assert.equal(jakartaDayStart(new Date("2026-12-16T16:59:00Z")).toISOString(), "2026-12-15T17:00:00.000Z");
  // 2026-12-17 00:00 WIB
  assert.equal(jakartaDayStart(new Date("2026-12-16T17:00:00Z")).toISOString(), "2026-12-16T17:00:00.000Z");
});

test("platform commission takes 30% of service and add-on fees and 0% of transport fee", () => {
  const commission = calculatePlatformCommission({
    totalPrice: 89500,
    priceBreakdown: { baseCleaningFee: 42500, addonFee: 43000, transportationFee: 4000 }
  });
  assert.equal(commission, 25650);
});

test("points conversion, 8x free monthly transfer quota, and 24h/claim hold breakdown match Proposal", () => {
  assert.equal(rupiahToPoints(24500), 24.5);
  assert.equal(rupiahToPoints(37000), 37);
  assert.equal(calculateWithdrawalFee(0), 0);
  assert.equal(calculateWithdrawalFee(7), 0);
  assert.equal(calculateWithdrawalFee(8), BI_FAST_FEE);

  const now = new Date("2026-12-20T12:00:00Z");
  const breakdown = computeWalletHoldBreakdown({
    balance: 100000,
    ledgerEntries: [
      { type: "EARNING", bookingId: "b1", amount: 30000, availableAt: new Date("2026-12-21T10:00:00Z") }, // still < 24h
      { type: "EARNING", bookingId: "b2", amount: 25000, availableAt: new Date("2026-12-19T10:00:00Z") }, // matured, but open claim
      { type: "EARNING", bookingId: "b3", amount: 45000, availableAt: new Date("2026-12-18T10:00:00Z") } // matured & withdrawable
    ],
    activeClaimBookingIds: new Set(["b2"]),
    now
  });
  assert.equal(breakdown.heldBySettlement, 30000);
  assert.equal(breakdown.heldByClaims, 25000);
  assert.equal(breakdown.withdrawableBalance, 45000);
  assert.equal(breakdown.withdrawablePoints, 45);
});
