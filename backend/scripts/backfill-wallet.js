// One-time backfill: credit Mitra wallets for COMPLETED bookings that have no EARNING ledger entry
// (bookings completed before the wallet feature existed).
//
// Dry run (default, changes nothing):  node scripts/backfill-wallet.js
// Apply:                               node scripts/backfill-wallet.js --apply
//
// Safe to run more than once: mitra_wallet_ledger.bookingId is unique, so a booking is never credited twice.
// Back up the database before running with --apply in production.
import { prisma } from "../src/config/prisma.js";
import { calculateMitraEarnings } from "../src/utils/wallet.js";

const apply = process.argv.includes("--apply");

const bookings = await prisma.booking.findMany({
  where: { status: "COMPLETED", mitraId: { not: null }, walletLedger: null },
  select: { id: true, mitraId: true, totalPrice: true, priceBreakdown: true, updatedAt: true, history: { where: { status: "COMPLETED" }, orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true } } },
  orderBy: { createdAt: "asc" }
});

console.log(`${bookings.length} pesanan selesai belum tercatat di saldo Mitra.${apply ? "" : " (dry run, tidak ada perubahan)"}`);
let credited = 0;
let total = 0;
for (const booking of bookings) {
  const { amount, usedFallback } = calculateMitraEarnings(booking);
  console.log(`- ${booking.id} mitra=${booking.mitraId} pendapatan=Rp${amount}${usedFallback ? " (fallback 70% total harga)" : ""}`);
  if (!apply || amount <= 0) continue;
  const done = await prisma.$transaction(async (tx) => {
    const wallet = await tx.mitraWallet.upsert({
      where: { mitraId: booking.mitraId },
      create: { mitraId: booking.mitraId, balance: 0 },
      update: {}
    });
    await tx.$queryRaw`SELECT "id" FROM "mitra_wallets" WHERE "id" = ${wallet.id}::uuid FOR UPDATE`;
    const existing = await tx.mitraWalletLedger.findUnique({ where: { bookingId: booking.id } });
    if (existing) return false;
    await tx.mitraWalletLedger.create({
      data: {
        walletId: wallet.id,
        bookingId: booking.id,
        type: "EARNING",
        amount,
        // Date the ledger row at the booking's completion so history stays in order.
        createdAt: booking.history[0]?.createdAt ?? booking.updatedAt,
        description: usedFallback
          ? "Pendapatan 70% dari total harga (dicatat susulan)."
          : "Pendapatan 70% jasa/add-on dan 100% ongkos perjalanan (dicatat susulan)."
      }
    });
    await tx.mitraWallet.update({ where: { id: wallet.id }, data: { balance: { increment: amount } } });
    return true;
  });
  if (done) { credited += 1; total += amount; }
}
if (apply) console.log(`Selesai: ${credited} pesanan dikreditkan, total Rp${total}.`);
await prisma.$disconnect();
