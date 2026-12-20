import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { authenticate, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { writeAudit } from "../utils/audit.js";
import { z } from "zod";
import { calculatePlatformCommission, jakartaDayStart, MAX_WITHDRAWAL_AMOUNT, MIN_WITHDRAWAL_AMOUNT } from "../utils/wallet.js";

const router = Router();
router.get("/summary", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  if (req.user.role === "ADMIN") {
    const [totalUsers, totalMitras, pendingMitras, totalBookings, activeBookings, completedBookings, pendingPayments, activeClaims, pendingWithdrawals, revenue, completedBookingRows, protectionSum] = await Promise.all([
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
      prisma.booking.findMany({ where: { status: "COMPLETED" }, select: { totalPrice: true, priceBreakdown: true } }),
      prisma.protectionFundLedger.aggregate({ _sum: { amount: true } })
    ]);
    const platformCommission = completedBookingRows.reduce((sum, item) => sum + calculatePlatformCommission(item), 0);
    return res.json({ summary: { totalUsers, totalMitras, pendingMitras, totalBookings, activeBookings, completedBookings, pendingPayments, activeClaims, pendingWithdrawals, grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0, platformCommission: Math.round(platformCommission * 100) / 100, protectionFundBalance: toNumber(protectionSum._sum.amount) || 0 } });
  }

  if (req.user.role === "MITRA") {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(todayStart);
    todayEnd.setDate(todayEnd.getDate() + 1);
    const [totalBookings, pendingBookings, acceptedBookings, inProgressBookings, completed, todayBookings, revenue] = await Promise.all([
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
      prisma.booking.count({ where: { mitraId: req.user.id, scheduledAt: { gte: todayStart, lt: todayEnd } } }),
      // Pendapatan Mitra = jumlah EARNING di ledger saldo (70% jasa/add-on + 100% ongkos perjalanan),
      // bukan total harga yang dibayar Customer.
      prisma.mitraWalletLedger.aggregate({ where: { type: "EARNING", wallet: { mitraId: req.user.id } }, _sum: { amount: true } })
    ]);
    const [wallet, withdrawals, payoutAccount, legacyPending] = await Promise.all([
      prisma.mitraWallet.findUnique({ where: { mitraId: req.user.id } }),
      prisma.mitraWithdrawal.findMany({
        where: { mitraId: req.user.id },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { id: true, amount: true, status: true, bankName: true, accountNumber: true, rejectionReason: true, processedAt: true, createdAt: true }
      }),
      prisma.mitraPayoutAccount.findUnique({ where: { mitraId: req.user.id }, select: { bankName: true, accountNumber: true, accountHolder: true } }),
      prisma.mitraWithdrawal.aggregate({ where: { mitraId: req.user.id, status: "PENDING", balanceReserved: false }, _sum: { amount: true } })
    ]);
    // Balance already excludes reserved requests; legacy pending requests are still counted in it.
    const availableBalance = Math.max(0, (toNumber(wallet?.balance) || 0) - (toNumber(legacyPending._sum.amount) || 0));
    return res.json({ summary: {
      totalBookings, pendingBookings, acceptedBookings, inProgressBookings, todayBookings,
      completedBookings: completed,
      completedEarnings: toNumber(revenue._sum.amount) || 0,
      walletBalance: availableBalance,
      minWithdrawalAmount: MIN_WITHDRAWAL_AMOUNT,
      payoutAccount,
      withdrawals: withdrawals.map((item) => ({ ...item, amount: toNumber(item.amount) }))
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
    const [lockedWallet, legacyPending] = await Promise.all([
      tx.mitraWallet.findUnique({ where: { id: currentWallet.id }, select: { balance: true } }),
      tx.mitraWithdrawal.aggregate({ where: { mitraId: req.user.id, status: "PENDING", balanceReserved: false }, _sum: { amount: true } })
    ]);
    const available = (toNumber(lockedWallet?.balance) || 0) - (toNumber(legacyPending._sum.amount) || 0);
    if (available + 1e-9 < input.amount) {
      const error = new Error("Jumlah pencairan melebihi saldo tersedia.");
      error.status = 409;
      throw error;
    }
    const withdrawal = await tx.mitraWithdrawal.create({
      data: {
        walletId: currentWallet.id,
        mitraId: req.user.id,
        amount: input.amount,
        status: "PENDING",
        balanceReserved: true,
        bankName: payoutAccount.bankName,
        accountNumber: payoutAccount.accountNumber,
        accountHolder: payoutAccount.accountHolder
      }
    });
    await tx.mitraWallet.update({ where: { id: currentWallet.id }, data: { balance: { decrement: input.amount } } });
    await tx.mitraWalletLedger.create({
      data: { walletId: currentWallet.id, withdrawalId: withdrawal.id, type: "WITHDRAWAL", amount: -input.amount, description: `Pencairan ke ${payoutAccount.bankName} ${payoutAccount.accountNumber}` }
    });
    return withdrawal;
  });
  await writeAudit({ actorId: req.user.id, action: "WITHDRAWAL_REQUESTED", entityType: "MitraWithdrawal", entityId: result.id });
  res.status(201).json({ withdrawal: { ...result, amount: toNumber(result.amount) }, message: "Permintaan pencairan berhasil diajukan. Saldo ditahan sampai Admin memproses." });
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
    return res.json({ transactions: [], total: 0, page: input.page, pageSize: HISTORY_PAGE_SIZE, totals: { EARNING: 0, WITHDRAWAL: 0, REFUND: 0, ADJUSTMENT: 0 }, balance: 0 });
  }
  const where = { walletId: wallet.id, ...(input.type ? { type: input.type } : {}) };
  const [rows, total, grouped] = await Promise.all([
    prisma.mitraWalletLedger.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * HISTORY_PAGE_SIZE,
      take: HISTORY_PAGE_SIZE,
      include: {
        booking: { select: { id: true, scheduledAt: true, service: { select: { title: true } }, customer: { select: { name: true } } } },
        withdrawal: { select: { id: true, status: true } }
      }
    }),
    prisma.mitraWalletLedger.count({ where }),
    prisma.mitraWalletLedger.groupBy({ by: ["type"], where: { walletId: wallet.id }, _sum: { amount: true } })
  ]);
  const totals = { EARNING: 0, WITHDRAWAL: 0, REFUND: 0, ADJUSTMENT: 0 };
  for (const item of grouped) totals[item.type] = toNumber(item._sum.amount) || 0;
  res.json({
    transactions: rows.map((row) => ({
      id: row.id,
      type: row.type,
      amount: toNumber(row.amount),
      description: row.description,
      createdAt: row.createdAt,
      booking: row.booking ? { id: row.booking.id, scheduledAt: row.booking.scheduledAt, serviceTitle: row.booking.service?.title || null, customerName: row.booking.customer?.name || null } : null,
      withdrawal: row.withdrawal
    })),
    total,
    page: input.page,
    pageSize: HISTORY_PAGE_SIZE,
    totals,
    balance: toNumber(wallet.balance) || 0
  });
}));

router.get("/wallet/withdrawals", authenticate, requireActiveAccount, requireMitra, asyncHandler(async (req, res) => {
  const input = historyQuery(["PENDING", "PAID", "REJECTED", "CANCELLED"]).parse(req.query);
  const where = { mitraId: req.user.id, ...(input.type ? { status: input.type } : {}) };
  const [rows, total, grouped] = await Promise.all([
    prisma.mitraWithdrawal.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * HISTORY_PAGE_SIZE,
      take: HISTORY_PAGE_SIZE,
      select: { id: true, amount: true, status: true, bankName: true, accountNumber: true, accountHolder: true, rejectionReason: true, processedAt: true, createdAt: true }
    }),
    prisma.mitraWithdrawal.count({ where }),
    prisma.mitraWithdrawal.groupBy({ by: ["status"], where: { mitraId: req.user.id }, _sum: { amount: true }, _count: { _all: true } })
  ]);
  const summary = Object.fromEntries(["PENDING", "PAID", "REJECTED", "CANCELLED"].map((status) => {
    const item = grouped.find((entry) => entry.status === status);
    return [status, { count: item?._count._all || 0, amount: toNumber(item?._sum.amount) || 0 }];
  }));
  res.json({ withdrawals: rows.map((row) => ({ ...row, amount: toNumber(row.amount) })), total, page: input.page, pageSize: HISTORY_PAGE_SIZE, summary });
}));

export default router;
