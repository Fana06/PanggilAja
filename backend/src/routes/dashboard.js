import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { authenticate, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";

const router = Router();
router.get("/summary", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  if (req.user.role === "ADMIN") {
    const [totalUsers, totalMitras, pendingMitras, totalBookings, completedBookings, revenue] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: "MITRA" } }),
      prisma.mitraProfile.count({ where: { verificationStatus: "PENDING" } }),
      prisma.booking.count(),
      prisma.booking.count({ where: { status: "COMPLETED" } }),
      prisma.booking.aggregate({ where: { status: "COMPLETED" }, _sum: { totalPrice: true } })
    ]);
    return res.json({ summary: { totalUsers, totalMitras, pendingMitras, totalBookings, completedBookings, grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0 } });
  }

  if (req.user.role === "MITRA") {
    const [totalServices, activeServices, totalBookings, pendingBookings, completed, revenue] = await Promise.all([
      prisma.service.count({ where: { mitraId: req.user.id } }),
      prisma.service.count({ where: { mitraId: req.user.id, isActive: true } }),
      prisma.booking.count({ where: { mitraId: req.user.id } }),
      prisma.booking.count({ where: { mitraId: req.user.id, status: "PENDING" } }),
      prisma.booking.count({ where: { mitraId: req.user.id, status: "COMPLETED" } }),
      prisma.booking.aggregate({ where: { mitraId: req.user.id, status: "COMPLETED" }, _sum: { totalPrice: true } })
    ]);
    return res.json({ summary: { totalServices, activeServices, totalBookings, pendingBookings, completedBookings: completed, grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0 } });
  }

  const [totalBookings, waitingBookings, completedBookings] = await Promise.all([
    prisma.booking.count({ where: { customerId: req.user.id } }),
    prisma.booking.count({ where: { customerId: req.user.id, status: { in: ["PENDING", "ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] } } }),
    prisma.booking.count({ where: { customerId: req.user.id, status: "COMPLETED" } })
  ]);
  return res.json({ summary: { totalBookings, waitingBookings, completedBookings } });
}));

export default router;
