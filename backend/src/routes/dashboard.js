import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { authenticate, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { z } from "zod";

const router = Router();
router.get("/summary", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  if (req.user.role === "ADMIN") {
    const [totalUsers, totalMitras, pendingMitras, totalBookings, activeBookings, completedBookings, pendingPayments, activeClaims, pendingWithdrawals, revenue] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "MITRA" } }),
      prisma.mitraProfile.count({ where: { verificationStatus: "PENDING" } }),
      prisma.booking.count(),
      prisma.booking.count({ where: { status: { in: ["PENDING", "ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] } } }),
      prisma.booking.count({ where: { status: "COMPLETED" } }),
      prisma.paymentProof.count({ where: { status: "PENDING" } }),
      prisma.claim.count({ where: { status: "OPEN" } }),
      prisma.mitraWithdrawal.count({ where: { status: "PENDING" } }),
      prisma.booking.aggregate({ where: { status: "COMPLETED" }, _sum: { totalPrice: true } })
    ]);
    return res.json({ summary: { totalUsers, totalMitras, pendingMitras, totalBookings, activeBookings, completedBookings, pendingPayments, activeClaims, pendingWithdrawals, grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0 } });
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
      prisma.booking.aggregate({ where: { mitraId: req.user.id, status: "COMPLETED" }, _sum: { totalPrice: true } })
    ]);
    const [wallet, withdrawals] = await Promise.all([
      prisma.mitraWallet.findUnique({ where: { mitraId: req.user.id } }),
      prisma.mitraWithdrawal.findMany({ where: { mitraId: req.user.id }, orderBy: { createdAt: "desc" }, take: 10 })
    ]);
    return res.json({ summary: { totalBookings, pendingBookings, acceptedBookings, inProgressBookings, todayBookings, completedBookings: completed, grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0, walletBalance: toNumber(wallet?.balance) || 0, withdrawals: withdrawals.map((item) => ({ ...item, amount: toNumber(item.amount) })) } });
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
  const input = z.object({ amount: z.coerce.number().positive().max(100000000) }).parse(req.body);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const result = await prisma.$transaction(async (tx) => {
    const currentWallet = await tx.mitraWallet.upsert({
      where: { mitraId: req.user.id },
      create: { mitraId: req.user.id, balance: 0 },
      update: {}
    });
    await tx.$queryRaw`SELECT "id" FROM "mitra_wallets" WHERE "id" = ${currentWallet.id}::uuid FOR UPDATE`;
    const todayPaidOrPending = await tx.mitraWithdrawal.count({
      where: { mitraId: req.user.id, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: today } }
    });
    if (todayPaidOrPending > 0) {
      const error = new Error("Mitra hanya dapat mengajukan pencairan satu kali per hari.");
      error.status = 409;
      throw error;
    }
    const lockedWallet = await tx.mitraWallet.findUnique({ where: { id: currentWallet.id }, select: { balance: true } });
    if (!lockedWallet || toNumber(lockedWallet.balance) + 1e-9 < input.amount) {
      const error = new Error("Jumlah pencairan melebihi saldo tersedia.");
      error.status = 409;
      throw error;
    }
    return tx.mitraWithdrawal.create({
      data: { walletId: currentWallet.id, mitraId: req.user.id, amount: input.amount, status: "PENDING" }
    });
  });
  res.status(201).json({ withdrawal: { ...result, amount: toNumber(result.amount) }, message: "Permintaan pencairan berhasil diajukan." });
}));

export default router;
