export const MITRA_SERVICE_SHARE = 0.7;
export const MIN_WITHDRAWAL_AMOUNT = 10000;
export const MAX_WITHDRAWAL_AMOUNT = 100000000;

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toAmount(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

/**
 * Mitra earnings: 70% of service + add-on fees, 100% of transportation fee.
 * Bookings without a usable price breakdown fall back to 70% of the total price
 * so the Mitra is never silently credited Rp0.
 */
export function calculateMitraEarnings(booking) {
  const breakdown = booking?.priceBreakdown && typeof booking.priceBreakdown === "object" ? booking.priceBreakdown : null;
  const baseCleaningFee = toAmount(breakdown?.baseCleaningFee);
  const addonFee = toAmount(breakdown?.addonFee);
  const transportationFee = toAmount(breakdown?.transportationFee);
  const hasBreakdown = baseCleaningFee + addonFee + transportationFee > 0;
  const raw = hasBreakdown
    ? (baseCleaningFee + addonFee) * MITRA_SERVICE_SHARE + transportationFee
    : toAmount(booking?.totalPrice) * MITRA_SERVICE_SHARE;
  return { amount: Math.round(raw * 100) / 100, usedFallback: !hasBreakdown };
}

/** Platform commission: 30% of service + add-on fees (0% of transportation fee). */
export function calculatePlatformCommission(booking) {
  const breakdown = booking?.priceBreakdown && typeof booking.priceBreakdown === "object" ? booking.priceBreakdown : null;
  const baseCleaningFee = toAmount(breakdown?.baseCleaningFee);
  const addonFee = toAmount(breakdown?.addonFee);
  const transportationFee = toAmount(breakdown?.transportationFee);
  const hasBreakdown = baseCleaningFee + addonFee + transportationFee > 0;
  const platformShare = 1 - MITRA_SERVICE_SHARE;
  const raw = hasBreakdown
    ? (baseCleaningFee + addonFee) * platformShare
    : toAmount(booking?.totalPrice) * platformShare;
  return Math.round(raw * 100) / 100;
}

/** Start of the current calendar day in Asia/Jakarta (WIB, UTC+7), as a UTC Date. */
export function jakartaDayStart(now = new Date()) {
  const shifted = now.getTime() + JAKARTA_OFFSET_MS;
  return new Date(Math.floor(shifted / DAY_MS) * DAY_MS - JAKARTA_OFFSET_MS);
}
