export const MITRA_SERVICE_SHARE = 0.7;
export const MIN_WITHDRAWAL_AMOUNT = 10000;
export const MAX_WITHDRAWAL_AMOUNT = 100000000;
export const FREE_MONTHLY_TRANSFERS = 8;
export const BI_FAST_FEE = 2500;
export const POINTS_EXCHANGE_RATE = 1000;
export const WALLET_HOLD_HOURS = 24;

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toAmount(value) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? number : 0;
}

export function rupiahToPoints(amount) {
  return Math.round((toAmount(amount) / POINTS_EXCHANGE_RATE) * 100) / 100;
}

export function formatPoints(amount) {
  return `${rupiahToPoints(amount).toFixed(2).replace(".", ",")} poin`;
}

export function calculateWithdrawalFee(transfersUsedThisMonth = 0) {
  return Number(transfersUsedThisMonth || 0) < FREE_MONTHLY_TRANSFERS ? 0 : BI_FAST_FEE;
}

export function jakartaMonthStart(now = new Date()) {
  const shifted = new Date(now.getTime() + JAKARTA_OFFSET_MS);
  return new Date(Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), 1) - JAKARTA_OFFSET_MS);
}

/**
 * Menghitung komposisi saldo Mitra sesuai Proposal Subbab 7.3 & 10.4.f:
 * - Penghasilan masuk tertahan 1x24 jam (masa klaim).
 * - Bila pesanan terkait memiliki klaim OPEN / APPEAL, saldo pesanan dibekukan.
 */
export function computeWalletHoldBreakdown({
  balance = 0,
  ledgerEntries = [],
  activeClaimBookingIds = new Set(),
  now = new Date()
}) {
  const totalBalance = Math.max(0, Math.round(toAmount(balance) * 100) / 100);
  const claimIds = activeClaimBookingIds instanceof Set
    ? activeClaimBookingIds
    : new Set(activeClaimBookingIds || []);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);

  let heldBySettlement = 0;
  let heldByClaims = 0;
  for (const entry of ledgerEntries) {
    if (entry.type !== "EARNING") continue;
    const amt = Math.max(0, toAmount(entry.amount));
    if (!amt) continue;
    if (entry.bookingId && claimIds.has(entry.bookingId)) {
      heldByClaims += amt;
      continue;
    }
    if (entry.availableAt) {
      const availMs = new Date(entry.availableAt).getTime();
      if (Number.isFinite(availMs) && availMs > nowMs) {
        heldBySettlement += amt;
      }
    }
  }

  const rawHeld = Math.round((heldBySettlement + heldByClaims) * 100) / 100;
  const heldBalance = Math.min(totalBalance, rawHeld);
  const withdrawableBalance = Math.max(0, Math.round((totalBalance - heldBalance) * 100) / 100);

  return {
    totalBalance,
    totalPoints: rupiahToPoints(totalBalance),
    heldBySettlement: Math.min(totalBalance, Math.round(heldBySettlement * 100) / 100),
    heldByClaims: Math.min(totalBalance, Math.round(heldByClaims * 100) / 100),
    heldBalance,
    withdrawableBalance,
    withdrawablePoints: rupiahToPoints(withdrawableBalance)
  };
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
