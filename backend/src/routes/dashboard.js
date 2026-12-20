import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { authenticate, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { writeAudit } from "../utils/audit.js";
import { z } from "zod";
import {
  BI_FAST_FEE,
  FREE_MONTHLY_TRANSFERS,
  MAX_WITHDRAWAL_AMOUNT,
  MIN_WITHDRAWAL_AMOUNT,
  calculatePlatformCommission,
  calculateWithdrawalFee,
  computeWalletHoldBreakdown,
  jakartaDayStart,
  jakartaMonthStart,
  rupiahToPoints
} from "../utils/wallet.js";
import { summarizeMitraRating } from "../utils/bookingMatching.js";
import { nextFeatureCode } from "../utils/codes.js";

const router = Router();
router.get("/summary", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  const monthStart = jakartaMonthStart();
  const prevMonthStart = jakartaMonthStart(new Date(monthStart.getTime() - 24 * 60 * 60 * 1000));

  if (req.user.role === "ADMIN") {
    const [
      totalUsers, totalMitras, pendingMitras, totalBookings, activeBookings, completedBookings,
      pendingPayments, activeClaims, pendingWithdrawals, revenue, completedBookingRows,
      protectionSum, monthlyCompletedBookings, activeVerifiedMitras, allReviews,
      claimsTotalCount, arrivedBookings, recentPfComps
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "MITRA" } }),
      prisma.mitraProfile.count({ where: { verificationStatus: "PENDING" } }),
      prisma.booking.count(),
      prisma.booking.count({ where: { status: { in: ["PENDING", "ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] } } }),
      prisma.booking.count({ where: { status: "COMPLETED" } }),
      prisma.paymentProof.count({ where: { status: "PENDING" } }),
      prisma.claim.count({ where: { status: { in: ["OPEN", "APPEAL"] } } }),
      prisma.mitraWithdrawal.count({ where: { status: "PENDING" } }),
      prisma.booking.aggregate({ where: { status: "COMPLETED" }, _sum: { totalPrice: true } }),
      prisma.booking.findMany({ where: { status: "COMPLETED" }, select: { totalPrice: true, priceBreakdown: true, customerId: true } }),
      prisma.protectionFundLedger.aggregate({ _sum: { amount: true } }),
      prisma.booking.count({ where: { status: "COMPLETED", updatedAt: { gte: monthStart } } }),
      prisma.user.count({ where: { role: "MITRA", status: "ACTIVE", mitraProfile: { is: { verificationStatus: "APPROVED" } } } }),
      prisma.review.findMany({ select: { rating: true } }),
      prisma.claim.count(),
      prisma.booking.findMany({ where: { arrivedAt: { not: null }, scheduledAt: { not: null } }, select: { arrivedAt: true, scheduledAt: true } }),
      prisma.protectionFundLedger.findMany({ where: { type: "COMPENSATION", createdAt: { gte: prevMonthStart } }, select: { amount: true, createdAt: true } })
    ]);

    const platformCommission = completedBookingRows.reduce((sum, item) => sum + calculatePlatformCommission(item), 0);
    const avgMitraRating = allReviews.length
      ? Math.round((allReviews.reduce((s, r) => s + Number(r.rating), 0) / allReviews.length) * 100) / 100
      : 0;
    const onTimeCount = arrivedBookings.filter((b) => (b.arrivedAt.getTime() - b.scheduledAt.getTime()) <= 15 * 60000).length;
    const onTimeRate = arrivedBookings.length ? Math.round((onTimeCount / arrivedBookings.length) * 100) : 100;
    const bookingsPerCustomer = new Map();
    for (const row of completedBookingRows) {
      bookingsPerCustomer.set(row.customerId, (bookingsPerCustomer.get(row.customerId) || 0) + 1);
    }
    const repeatCustomers = [...bookingsPerCustomer.values()].filter((c) => c >= 2).length;
    const repeatCustomerRate = bookingsPerCustomer.size ? Math.round((repeatCustomers / bookingsPerCustomer.size) * 100) : 0;
    const claimRate = completedBookings ? Math.round((claimsTotalCount / completedBookings) * 1000) / 10 : 0;

    const currentMonthClaimOut = Math.abs(recentPfComps.filter((e) => e.createdAt >= monthStart).reduce((s, e) => s + toNumber(e.amount), 0));
    const prevMonthClaimOut = Math.abs(recentPfComps.filter((e) => e.createdAt < monthStart).reduce((s, e) => s + toNumber(e.amount), 0));
    const protectionMonthlyAlert = currentMonthClaimOut > 500000 && prevMonthClaimOut > 500000;

    return res.json({
      summary: {
        totalUsers, totalMitras, pendingMitras, totalBookings, activeBookings, completedBookings,
        pendingPayments, activeClaims, pendingWithdrawals,
        grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0,
        platformCommission: Math.round(platformCommission * 100) / 100,
        protectionFundBalance: toNumber(protectionSum._sum.amount) || 0,
        kpis: {
          monthlyCompletedBookings,
          bepTarget: 140,
          bepEarlyTarget: 167,
          onTimeRate,
          targetOnTimeRate: 90,
          avgMitraRating,
          targetRating: 4.3,
          activeMitrasCount: activeVerifiedMitras,
          targetActiveMitras: 6,
          claimRate,
          targetClaimRateMax: 5,
          repeatCustomerRate,
          targetRepeatRate: 30,
          protectionMonthlyAlert
        }
      }
    });
  }

  if (req.user.role === "MITRA") {
    const todayStart = jakartaDayStart();
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
    const [totalBookings, pendingBookings, acceptedBookings, inProgressBookings, completed, todayBookings, revenue, mitraReviews] = await Promise.all([
      prisma.booking.count({ where: { mitraId: req.user.id } }),
      prisma.booking.count({
        where: {
          status: "PENDING",
          OR: [
            { mitraId: req.user.id },
            { offers: { some: { mitraId: req.user.id, status: "PENDING" } } }
          ]
        }
      }),
      prisma.booking.count({ where: { mitraId: req.user.id, status: "ACCEPTED" } }),
      prisma.booking.count({ where: { mitraId: req.user.id, status: "IN_PROGRESS" } }),
      prisma.booking.count({ where: { mitraId: req.user.id, status: "COMPLETED" } }),
      prisma.booking.count({ where: { mitraId: req.user.id, scheduledAt: { gte: todayStart, lt: todayEnd }, status: { not: "CANCELLED" } } }),
      prisma.mitraWalletLedger.aggregate({ where: { type: "EARNING", wallet: { mitraId: req.user.id } }, _sum: { amount: true } }),
      prisma.review.findMany({ where: { booking: { mitraId: req.user.id } }, orderBy: { createdAt: "desc" }, take: 20, select: { rating: true } })
    ]);
    const [wallet, withdrawals, payoutAccount, legacyPending, transfersUsedThisMonth, activeClaimRows] = await Promise.all([
      prisma.mitraWallet.findUnique({ where: { mitraId: req.user.id } }),
      prisma.mitraWithdrawal.findMany({
        where: { mitraId: req.user.id },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, code: true, amount: true, transferFee: true, netAmount: true, channel: true, status: true, bankName: true, accountNumber: true, rejectionReason: true, processedAt: true, createdAt: true }
      }),
      prisma.mitraPayoutAccount.findUnique({ where: { mitraId: req.user.id }, select: { bankName: true, accountNumber: true, accountHolder: true } }),
      prisma.mitraWithdrawal.aggregate({ where: { mitraId: req.user.id, status: "PENDING", balanceReserved: false }, _sum: { amount: true } }),
      prisma.mitraWithdrawal.count({ where: { mitraId: req.user.id, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: monthStart } } }),
      prisma.claim.findMany({ where: { status: { in: ["OPEN", "APPEAL"] }, booking: { mitraId: req.user.id } }, select: { bookingId: true } })
    ]);

    const rawAvailableBalance = Math.max(0, (toNumber(wallet?.balance) || 0) - (toNumber(legacyPending._sum.amount) || 0));
    const earningLedger = wallet
      ? await prisma.mitraWalletLedger.findMany({
          where: { walletId: wallet.id, type: "EARNING" },
          select: { bookingId: true, type: true, amount: true, availableAt: true }
        })
      : [];
    const breakdown = computeWalletHoldBreakdown({
      balance: rawAvailableBalance,
      ledgerEntries: earningLedger,
      activeClaimBookingIds: new Set(activeClaimRows.map((c) => c.bookingId))
    });
    const ratingStats = summarizeMitraRating(mitraReviews);

    return res.json({ summary: {
      totalBookings, pendingBookings, acceptedBookings, inProgressBookings, todayBookings,
      completedBookings: completed,
      completedEarnings: toNumber(revenue._sum.amount) || 0,
      walletBalance: breakdown.withdrawableBalance,
      totalWalletBalance: breakdown.totalBalance,
      heldBalance: breakdown.heldBalance,
      heldBySettlement: breakdown.heldBySettlement,
      heldByClaims: breakdown.heldByClaims,
      walletPoints: breakdown.withdrawablePoints,
      totalWalletPoints: breakdown.totalPoints,
      pointsExchangeRate: 1000,
      freeTransfersLimit: FREE_MONTHLY_TRANSFERS,
      transfersUsedThisMonth,
      freeTransfersRemaining: Math.max(0, FREE_MONTHLY_TRANSFERS - transfersUsedThisMonth),
      nextWithdrawalFee: calculateWithdrawalFee(transfersUsedThisMonth),
      biFastFee: BI_FAST_FEE,
      ratingStats,
      minWithdrawalAmount: MIN_WITHDRAWAL_AMOUNT,
      payoutAccount,
      withdrawals: withdrawals.map((item) => ({
        ...item,
        amount: toNumber(item.amount),
        transferFee: toNumber(item.transferFee),
        netAmount: toNumber(item.netAmount) || toNumber(item.amount)
      }))
    } });
  }

  const customerId = req.user.id;
  const [totalBookings, waitingBookings, completedBookings, needsPayment, awaitingConfirmation, needsReview] = await Promise.all([
    prisma.booking.count({ where: { customerId } }),
    prisma.booking.count({ where: { customerId, status: { in: ["PENDING", "ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] } } }),
    prisma.booking.count({ where: { customerId, status: "COMPLETED" } }),
    prisma.booking.count({
      where: {
        customerId,
        status: { in: ["PENDING", "ACCEPTED"] },
        OR: [{ payment: { is: null } }, { payment: { is: { status: "REJECTED" } } }]
      }
    }),
    prisma.booking.count({ where: { customerId, status: "AWAITING_CONFIRMATION" } }),
    prisma.booking.count({ where: { customerId, status: "COMPLETED", review: { is: null } } })
  ]);
  return res.json({ summary: { totalBookings, waitingBookings, completedBookings, needsPayment, awaitingConfirmation, needsReview } });
}));

router.post("/wallet/withdraw", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  if (req.user.role !== "MITRA") return res.status(403).json({ message: "Hanya Mitra yang dapat mengajukan pencairan." });
  const input = z.object({
    amount: z.coerce.number()
      .int("Jumlah pencairan harus dalam rupiah bulat.")
      .min(MIN_WITHDRAWAL_AMOUNT, `Minimal pencairan Rp${MIN_WITHDRAWAL_AMOUNT.toLocaleString("id-ID")}.`)
      .max(MAX_WITHDRAWAL_AMOUNT)
  }).parse(req.body);
  const payoutAccount = await prisma.mitraPayoutAccount.findUnique({ where: { mitraId: req.user.id } });
  if (!payoutAccount) {
    return res.status(409).json({ message: "Lengkapi rekening pencairan di halaman Profil sebelum mengajukan pencairan.", code: "PAYOUT_ACCOUNT_REQUIRED" });
  }
  const todayStart = jakartaDayStart();
  const monthStart = jakartaMonthStart();
  const result = await prisma.$transaction(async (tx) => {
    const currentWallet = await tx.mitraWallet.upsert({
      where: { mitraId: req.user.id },
      create: { mitraId: req.user.id, balance: 0 },
      update: {}
    });
    await tx.$queryRaw`SELECT "id" FROM "mitra_wallets" WHERE "id" = ${currentWallet.id}::uuid FOR UPDATE`;
    const todayPaidOrPending = await tx.mitraWithdrawal.count({
      where: { mitraId: req.user.id, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: todayStart } }
    });
    if (todayPaidOrPending > 0) {
      const error = new Error("Mitra hanya dapat mengajukan pencairan satu kali per hari.");
      error.status = 409;
      throw error;
    }
    const [lockedWallet, legacyPending, transfersUsedThisMonth, earningLedger, activeClaims] = await Promise.all([
      tx.mitraWallet.findUnique({ where: { id: currentWallet.id }, select: { balance: true } }),
      tx.mitraWithdrawal.aggregate({ where: { mitraId: req.user.id, status: "PENDING", balanceReserved: false }, _sum: { amount: true } }),
      tx.mitraWithdrawal.count({ where: { mitraId: req.user.id, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: monthStart } } }),
      tx.mitraWalletLedger.findMany({ where: { walletId: currentWallet.id, type: "EARNING" }, select: { bookingId: true, type: true, amount: true, availableAt: true } }),
      tx.claim.findMany({ where: { status: { in: ["OPEN", "APPEAL"] }, booking: { mitraId: req.user.id } }, select: { bookingId: true } })
    ]);
    const rawAvailable = (toNumber(lockedWallet?.balance) || 0) - (toNumber(legacyPending._sum.amount) || 0);
    const breakdown = computeWalletHoldBreakdown({
      balance: rawAvailable,
      ledgerEntries: earningLedger,
      activeClaimBookingIds: new Set(activeClaims.map((c) => c.bookingId))
    });
    if (breakdown.withdrawableBalance + 1e-9 < input.amount) {
      const msg = breakdown.heldBalance > 0
        ? `Jumlah melebihi saldo siap cair (Rp${breakdown.withdrawableBalance.toLocaleString("id-ID")}). Sebesar Rp${breakdown.heldBalance.toLocaleString("id-ID")} masih tertahan masa tunggu 1×24 jam atau klaim aktif.`
        : "Jumlah pencairan melebihi saldo tersedia.";
      const error = new Error(msg);
      error.status = 409;
      throw error;
    }
    const transferFee = calculateWithdrawalFee(transfersUsedThisMonth);
    const netAmount = input.amount - transferFee;
    if (netAmount <= 0) {
      const error = new Error(`Nominal pencairan tidak cukup menutup biaya transfer BI-FAST Rp${transferFee.toLocaleString("id-ID")}.`);
      error.status = 400;
      throw error;
    }
    const crCode = await nextFeatureCode(tx, { prefix: "CR", model: "mitraWithdrawal" });
    const withdrawal = await tx.mitraWithdrawal.create({
      data: {
        code: crCode,
        walletId: currentWallet.id,
        mitraId: req.user.id,
        amount: input.amount,
        transferFee,
        netAmount,
        channel: "MANUAL",
        status: "PENDING",
        balanceReserved: true,
        bankName: payoutAccount.bankName,
        accountNumber: payoutAccount.accountNumber,
        accountHolder: payoutAccount.accountHolder
      }
    });
    await tx.mitraWallet.update({ where: { id: currentWallet.id }, data: { balance: { decrement: input.amount } } });
    await tx.mitraWalletLedger.create({
      data: {
        walletId: currentWallet.id,
        withdrawalId: withdrawal.id,
        type: "WITHDRAWAL",
        amount: -input.amount,
        description: transferFee > 0
          ? `Pencairan ${crCode} ke ${payoutAccount.bankName} ${payoutAccount.accountNumber} (BI-FAST Rp${transferFee.toLocaleString("id-ID")})`
          : `Pencairan ${crCode} ke ${payoutAccount.bankName} ${payoutAccount.accountNumber} (kuota gratis)`
      }
    });
    return { withdrawal, transferFee, transfersUsedThisMonth };
  });
  await writeAudit({ actorId: req.user.id, action: "WITHDRAWAL_REQUESTED", entityType: "MitraWithdrawal", entityId: result.withdrawal.id, details: result.withdrawal.code });
  res.status(201).json({
    withdrawal: {
      ...result.withdrawal,
      amount: toNumber(result.withdrawal.amount),
      transferFee: toNumber(result.withdrawal.transferFee),
      netAmount: toNumber(result.withdrawal.netAmount)
    },
    message: result.transferFee > 0
      ? `Permintaan pencairan ${result.withdrawal.code} diajukan. Kuota 8× transfer gratis bulan ini habis sehingga dikenakan biaya BI-FAST Rp${result.transferFee.toLocaleString("id-ID")} (dana bersih diterima Rp${toNumber(result.withdrawal.netAmount).toLocaleString("id-ID")}).`
      : `Permintaan pencairan ${result.withdrawal.code} berhasil diajukan (bebas biaya transfer; sisa kuota gratis bulan ini: ${Math.max(0, FREE_MONTHLY_TRANSFERS - (result.transfersUsedThisMonth + 1))}).`
  });
}));

const HISTORY_PAGE_SIZE = 20;
const historyQuery = (types) => z.object({
  type: z.enum(types).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1)
});
const requireMitra = (req, res, next) => req.user.role === "MITRA"
  ? next()
  : res.status(403).json({ message: "Riwayat saldo hanya tersedia untuk Mitra." });

router.get("/wallet/transactions", authenticate, requireActiveAccount, requireMitra, asyncHandler(async (req, res) => {
  const input = historyQuery(["EARNING", "WITHDRAWAL", "REFUND", "ADJUSTMENT"]).parse(req.query);
  const wallet = await prisma.mitraWallet.findUnique({ where: { mitraId: req.user.id } });
  if (!wallet) {
    return res.json({ transactions: [], total: 0, page: input.page, pageSize: HISTORY_PAGE_SIZE, totals: { EARNING: 0, WITHDRAWAL: 0, REFUND: 0, ADJUSTMENT: 0 }, balance: 0, points: 0 });
  }
  const where = { walletId: wallet.id, ...(input.type ? { type: input.type } : {}) };
  const [rows, total, grouped, activeClaimRows] = await Promise.all([
    prisma.mitraWalletLedger.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * HISTORY_PAGE_SIZE,
      take: HISTORY_PAGE_SIZE,
      include: {
        booking: { select: { id: true, code: true, scheduledAt: true, service: { select: { title: true } }, customer: { select: { name: true } } } },
        withdrawal: { select: { id: true, code: true, status: true } }
      }
    }),
    prisma.mitraWalletLedger.count({ where }),
    prisma.mitraWalletLedger.groupBy({ by: ["type"], where: { walletId: wallet.id }, _sum: { amount: true } }),
    prisma.claim.findMany({ where: { status: { in: ["OPEN", "APPEAL"] }, booking: { mitraId: req.user.id } }, select: { bookingId: true } })
  ]);
  const activeClaimSet = new Set(activeClaimRows.map((c) => c.bookingId));
  const nowMs = Date.now();
  const totals = { EARNING: 0, WITHDRAWAL: 0, REFUND: 0, ADJUSTMENT: 0 };
  for (const item of grouped) totals[item.type] = toNumber(item._sum.amount) || 0;
  res.json({
    transactions: rows.map((row) => ({
      id: row.id,
      type: row.type,
      amount: toNumber(row.amount),
      points: rupiahToPoints(row.amount),
      description: row.description,
      availableAt: row.availableAt,
      claimFrozen: Boolean(row.bookingId && activeClaimSet.has(row.bookingId)),
      settlementStatus: row.type !== "EARNING"
        ? "POSTED"
        : row.bookingId && activeClaimSet.has(row.bookingId)
          ? "CLAIM_FROZEN"
          : row.availableAt && new Date(row.availableAt).getTime() > nowMs
            ? "HOLD_24H"
            : "SETTLED",
      createdAt: row.createdAt,
      booking: row.booking ? { id: row.booking.id, code: row.booking.code, scheduledAt: row.booking.scheduledAt, serviceTitle: row.booking.service?.title || null, customerName: row.booking.customer?.name || null } : null,
      withdrawal: row.withdrawal
    })),
    total,
    page: input.page,
    pageSize: HISTORY_PAGE_SIZE,
    totals,
    balance: toNumber(wallet.balance) || 0,
    points: rupiahToPoints(wallet.balance)
  });
}));

router.get("/wallet/withdrawals", authenticate, requireActiveAccount, requireMitra, asyncHandler(async (req, res) => {
  const input = historyQuery(["PENDING", "PAID", "REJECTED", "CANCELLED"]).parse(req.query);
  const where = { mitraId: req.user.id, ...(input.type ? { status: input.type } : {}) };
  const monthStart = jakartaMonthStart();
  const [rows, total, grouped, transfersUsedThisMonth] = await Promise.all([
    prisma.mitraWithdrawal.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * HISTORY_PAGE_SIZE,
      take: HISTORY_PAGE_SIZE,
      select: { id: true, code: true, amount: true, transferFee: true, netAmount: true, channel: true, status: true, bankName: true, accountNumber: true, accountHolder: true, rejectionReason: true, processedAt: true, createdAt: true }
    }),
    prisma.mitraWithdrawal.count({ where }),
    prisma.mitraWithdrawal.groupBy({ by: ["status"], where: { mitraId: req.user.id }, _sum: { amount: true }, _count: { _all: true } }),
    prisma.mitraWithdrawal.count({ where: { mitraId: req.user.id, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: monthStart } } })
  ]);
  const summary = Object.fromEntries(["PENDING", "PAID", "REJECTED", "CANCELLED"].map((status) => {
    const item = grouped.find((entry) => entry.status === status);
    return [status, { count: item?._count._all || 0, amount: toNumber(item?._sum.amount) || 0 }];
  }));
  res.json({
    withdrawals: rows.map((row) => ({
      ...row,
      amount: toNumber(row.amount),
      transferFee: toNumber(row.transferFee),
      netAmount: toNumber(row.netAmount) || toNumber(row.amount)
    })),
    total,
    page: input.page,
    pageSize: HISTORY_PAGE_SIZE,
    summary,
    freeTransfersLimit: FREE_MONTHLY_TRANSFERS,
    transfersUsedThisMonth,
    freeTransfersRemaining: Math.max(0, FREE_MONTHLY_TRANSFERS - transfersUsedThisMonth),
    nextWithdrawalFee: calculateWithdrawalFee(transfersUsedThisMonth)
  });
}));

export default router;
