import { Router } from "express";
import { authenticate, requireActiveAccount } from "../middleware/auth.js";
import { prisma } from "../config/prisma.js";
import { asyncHandler } from "../utils/http.js";
import { requireUuidParams } from "../utils/params.js";

const router = Router();
requireUuidParams(router, { id: "ID notifikasi tidak valid." });
router.use(authenticate, requireActiveAccount);

router.get("/", asyncHandler(async (req, res) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user.id },
    orderBy: { createdAt: "desc" },
    take: 40
  });
  res.json({ notifications, unreadCount: notifications.filter((item) => !item.isRead).length });
}));

router.patch("/:id/read", asyncHandler(async (req, res) => {
  const notification = await prisma.notification.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!notification) return res.status(404).json({ message: "Notifikasi tidak ditemukan." });
  const updated = await prisma.notification.update({ where: { id: notification.id }, data: { isRead: true } });
  res.json({ notification: updated });
}));

router.patch("/read-all", asyncHandler(async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id, isRead: false }, data: { isRead: true } });
  res.json({ message: "Semua notifikasi ditandai telah dibaca." });
}));

export default router;
