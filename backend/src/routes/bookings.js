import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { notifyUser, writeAudit } from "../utils/audit.js";

const router = Router();
const bookingInclude = {
  service: { include: { category: true } },
  customer: { select: { id: true, name: true, email: true, customerProfile: true } },
  mitra: { select: { id: true, name: true, email: true, mitraProfile: true } },
  review: true,
  history: { orderBy: { createdAt: "asc" } }
};

function serializeBooking(booking) {
  return { ...booking, totalPrice: toNumber(booking.totalPrice) };
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

router.post("/", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    serviceId: z.uuid(),
    serviceAddress: z.string().trim().min(5).max(300),
    notes: z.string().trim().max(1000).optional().nullable(),
    scheduledAt: z.string().optional().nullable()
  }).parse(req.body);

  const scheduledAt = parseDate(input.scheduledAt);
  if (input.scheduledAt && !scheduledAt) return res.status(400).json({ message: "Tanggal pemesanan tidak valid." });
  if (scheduledAt && scheduledAt.getTime() < Date.now() - 60000) {
    return res.status(400).json({ message: "Jadwal pemesanan harus berada di masa mendatang." });
  }

  const service = await prisma.service.findFirst({
    where: { id: input.serviceId, isActive: true, mitra: { is: { status: "ACTIVE" } } }
  });
  if (!service) return res.status(404).json({ message: "Layanan tidak tersedia." });

  const booking = await prisma.$transaction(async (tx) => {
    const created = await tx.booking.create({
      data: {
        customerId: req.user.id,
        mitraId: service.mitraId,
        serviceId: service.id,
        status: "PENDING",
        totalPrice: service.price,
        scheduledAt,
        serviceAddress: input.serviceAddress,
        notes: input.notes || null
      }
    });
    await tx.bookingStatusHistory.create({
      data: { bookingId: created.id, status: "PENDING", changedById: req.user.id, note: "Pesanan dibuat oleh customer." }
    });
    await tx.notification.create({
      data: { userId: service.mitraId, title: "Pesanan baru", message: `Ada pesanan baru untuk layanan ${service.title}.` }
    });
    return tx.booking.findUnique({ where: { id: created.id }, include: bookingInclude });
  });

  await writeAudit({ actorId: req.user.id, action: "BOOKING_CREATED", entityType: "Booking", entityId: booking.id, details: service.title });
  res.status(201).json({ booking: serializeBooking(booking), message: "Pemesanan berhasil dibuat." });
}));

router.get("/", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  const where = req.user.role === "CUSTOMER"
    ? { customerId: req.user.id }
    : req.user.role === "MITRA"
      ? { mitraId: req.user.id }
      : {};
  const bookings = await prisma.booking.findMany({
    where,
    include: bookingInclude,
    orderBy: { createdAt: "desc" },
    take: 150
  });
  res.json({ bookings: bookings.map(serializeBooking) });
}));

router.patch("/:id/mitra-action", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({ action: z.enum(["ACCEPT", "REJECT"]), note: z.string().trim().max(500).optional() }).parse(req.body);
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "PENDING") return res.status(409).json({ message: "Pesanan ini sudah diproses." });

  const status = input.action === "ACCEPT" ? "ACCEPTED" : "REJECTED";
  const updated = await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: booking.id }, data: { status } });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status, changedById: req.user.id, note: input.note || null } });
    await tx.notification.create({
      data: { userId: booking.customerId, title: status === "ACCEPTED" ? "Pesanan diterima" : "Pesanan ditolak", message: `Mitra telah ${status === "ACCEPTED" ? "menerima" : "menolak"} pesanan Anda.` }
    });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: `BOOKING_${status}`, entityType: "Booking", entityId: booking.id });
  res.json({ booking: serializeBooking(updated), message: status === "ACCEPTED" ? "Pesanan diterima." : "Pesanan ditolak." });
}));

router.patch("/:id/mitra-status", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(["IN_PROGRESS", "AWAITING_CONFIRMATION"]) }).parse(req.body);
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });

  const allowed = booking.status === "ACCEPTED" && input.status === "IN_PROGRESS"
    || booking.status === "IN_PROGRESS" && input.status === "AWAITING_CONFIRMATION";
  if (!allowed) return res.status(409).json({ message: "Perubahan status tidak diizinkan." });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: booking.id }, data: { status: input.status } });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status: input.status, changedById: req.user.id } });
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: input.status === "IN_PROGRESS" ? "Pesanan dikerjakan" : "Menunggu konfirmasi selesai",
        message: input.status === "IN_PROGRESS" ? "Mitra mulai mengerjakan pesanan Anda." : "Mitra mengajukan penyelesaian. Silakan periksa hasil layanan."
      }
    });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: `BOOKING_${input.status}`, entityType: "Booking", entityId: booking.id });
  res.json({ booking: serializeBooking(updated), message: "Status pesanan diperbarui." });
}));

router.patch("/:id/confirm", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, customerId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "AWAITING_CONFIRMATION") return res.status(409).json({ message: "Pesanan belum menunggu konfirmasi." });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: booking.id }, data: { status: "COMPLETED" } });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status: "COMPLETED", changedById: req.user.id, note: "Dikonfirmasi selesai oleh customer." } });
    await tx.notification.create({ data: { userId: booking.mitraId, title: "Pesanan selesai", message: "Customer telah mengonfirmasi pesanan selesai." } });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: "BOOKING_COMPLETED", entityType: "Booking", entityId: booking.id });
  res.json({ booking: serializeBooking(updated), message: "Pesanan dikonfirmasi selesai." });
}));

router.patch("/:id/cancel", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, customerId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (!["PENDING", "ACCEPTED"].includes(booking.status)) {
    return res.status(409).json({ message: "Pesanan tidak dapat dibatalkan pada tahap ini." });
  }
  const updated = await prisma.$transaction(async (tx) => {
    await tx.booking.update({ where: { id: booking.id }, data: { status: "CANCELLED" } });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status: "CANCELLED", changedById: req.user.id } });
    await tx.notification.create({ data: { userId: booking.mitraId, title: "Pesanan dibatalkan", message: "Customer membatalkan pesanan." } });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  res.json({ booking: serializeBooking(updated), message: "Pesanan berhasil dibatalkan." });
}));

router.post("/:id/review", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({ rating: z.coerce.number().int().min(1).max(5), comment: z.string().trim().max(1000).optional() }).parse(req.body);
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, customerId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "COMPLETED") return res.status(409).json({ message: "Ulasan hanya dapat diberikan untuk pesanan selesai." });
  const review = await prisma.review.create({
    data: { bookingId: booking.id, customerId: req.user.id, rating: input.rating, comment: input.comment || null }
  });
  await writeAudit({ actorId: req.user.id, action: "REVIEW_CREATED", entityType: "Review", entityId: review.id });
  res.status(201).json({ review, message: "Ulasan berhasil dikirim." });
}));

export default router;
