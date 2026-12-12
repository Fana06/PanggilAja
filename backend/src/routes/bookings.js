import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { notifyUser, writeAudit } from "../utils/audit.js";
import { cleaningTitleKeywords } from "../utils/cleaningScope.js";
import {
  removeUploadedFiles,
  safeOriginalName,
  storagePath,
  uploadBookingPhotos,
  validateFileSignature
} from "../utils/fileStorage.js";
import { createReadStream } from "node:fs";

const router = Router();
const reviewTagsByRating = {
  5: ["Pelayanan sangat ramah", "Tepat waktu", "Pekerjaan rapi", "Hasil memuaskan", "Profesional", "Harga sesuai", "Komunikasi sangat baik"],
  4: ["Pelayanan baik", "Hasil pekerjaan bagus", "Respons cepat", "Tepat waktu", "Komunikasi baik", "Harga sesuai"],
  3: ["Pelayanan cukup baik", "Hasil sesuai harapan", "Perlu lebih teliti", "Sedikit terlambat", "Komunikasi cukup baik", "Masih bisa ditingkatkan"],
  2: ["Pelayanan kurang memuaskan", "Terlambat", "Hasil kurang rapi", "Komunikasi kurang", "Perlu banyak perbaikan"],
  1: ["Tidak responsif", "Sangat terlambat", "Hasil tidak sesuai", "Pelayanan mengecewakan", "Tidak memenuhi kesepakatan"]
};
const cleaningTitleConditions = cleaningTitleKeywords.map((keyword) => ({
  title: { contains: keyword, mode: "insensitive" }
}));
const bookingInclude = {
  service: { include: { category: true } },
  customer: { select: { id: true, name: true, email: true, customerProfile: true } },
  mitra: { select: { id: true, name: true, email: true, mitraProfile: true } },
  review: {
    include: { photos: { select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true } } }
  },
  history: { orderBy: { createdAt: "asc" } },
  photos: { select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true } }
};

function serializeBooking(booking) {
  return {
    ...booking,
    totalPrice: toNumber(booking.totalPrice),
    photos: (booking.photos || []).map((photo) => ({
      ...photo,
      url: `/api/v1/bookings/${booking.id}/photos/${photo.id}`
    })),
    review: booking.review ? {
      ...booking.review,
      photos: (booking.review.photos || []).map((photo) => ({
        ...photo,
        url: `/api/v1/bookings/${booking.id}/photos/${photo.id}`
      }))
    } : null
  };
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
    where: {
      id: input.serviceId,
      isActive: true,
      mitra: { is: { status: "ACTIVE" } },
      category: { is: { slug: "kebersihan" } },
      OR: cleaningTitleConditions
    }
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
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${booking.id}::uuid FOR UPDATE`;
    const currentBooking = await tx.booking.findUnique({ where: { id: booking.id }, select: { status: true } });
    const statusStillAllowsTransition = currentBooking?.status === "ACCEPTED" && input.status === "IN_PROGRESS"
      || currentBooking?.status === "IN_PROGRESS" && input.status === "AWAITING_CONFIRMATION";
    if (!statusStillAllowsTransition) {
      const error = new Error("Perubahan status tidak diizinkan.");
      error.status = 409;
      throw error;
    }
    if (input.status === "AWAITING_CONFIRMATION") {
      const evidenceCount = await tx.bookingPhoto.count({ where: { bookingId: booking.id, photoType: "COMPLETION" } });
      if (evidenceCount < 1) {
        const error = new Error("Unggah minimal satu foto bukti pekerjaan sebelum mengajukan penyelesaian.");
        error.status = 400;
        throw error;
      }
    }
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

router.post("/:id/photos/completion", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res, next) => {
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "IN_PROGRESS") return res.status(409).json({ message: "Bukti foto hanya dapat diunggah saat pekerjaan berlangsung." });
  req.booking = booking;
  next();
}), (req, res, next) => uploadBookingPhotos(req, res, next), asyncHandler(async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ message: "Pilih minimal satu foto bukti pekerjaan." });
  let persisted = false;
  try {
    for (const file of files) {
      if (!await validateFileSignature(file)) {
        return res.status(400).json({ message: `Isi file ${safeOriginalName(file.originalname)} tidak sesuai dengan format gambar.` });
      }
    }
    const photos = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.booking.id}::uuid FOR UPDATE`;
      const currentBooking = await tx.booking.findUnique({ where: { id: req.booking.id }, select: { status: true } });
      if (currentBooking?.status !== "IN_PROGRESS") {
        const error = new Error("Bukti foto hanya dapat diunggah saat pekerjaan berlangsung.");
        error.status = 409;
        throw error;
      }
      const currentCount = await tx.bookingPhoto.count({ where: { bookingId: req.booking.id, photoType: "COMPLETION" } });
      if (currentCount + files.length > 5) {
        const error = new Error("Maksimal 5 foto bukti pekerjaan dapat diunggah per pesanan.");
        error.status = 409;
        throw error;
      }
      if (currentCount < 1) {
        await tx.notification.create({
          data: { userId: req.booking.customerId, title: "Bukti pekerjaan diunggah", message: "Mitra mengunggah foto bukti pekerjaan untuk pesanan Anda." }
        });
      }
      await tx.bookingPhoto.createMany({
        data: files.map((file) => ({
          bookingId: req.booking.id,
          uploadedById: req.user.id,
          photoType: "COMPLETION",
          originalName: safeOriginalName(file.originalname),
          storageKey: file.filename,
          mimeType: file.mimetype,
          size: file.size
        }))
      });
      return tx.bookingPhoto.findMany({
        where: { bookingId: req.booking.id, photoType: "COMPLETION", storageKey: { in: files.map((file) => file.filename) } },
        select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true }
      });
    });
    persisted = true;
    res.status(201).json({
      photos: photos.map((photo) => ({ ...photo, url: `/api/v1/bookings/${req.booking.id}/photos/${photo.id}` })),
      message: "Foto bukti pekerjaan berhasil diunggah."
    });
  } finally {
    if (!persisted) await removeUploadedFiles(files);
  }
}));

router.get("/:id/photos/:photoId", authenticate, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success || !z.uuid().safeParse(req.params.photoId).success) {
    return res.status(404).json({ message: "Foto pesanan tidak ditemukan." });
  }
  const photo = await prisma.bookingPhoto.findFirst({
    where: { id: req.params.photoId, bookingId: req.params.id },
    include: { booking: { select: { customerId: true, mitraId: true, status: true } } }
  });
  if (!photo) return res.status(404).json({ message: "Foto pesanan tidak ditemukan." });
  const isAdmin = req.user.role === "ADMIN";
  const isParticipant = [photo.booking.customerId, photo.booking.mitraId].includes(req.user.id);
  if (!isAdmin && !isParticipant) return res.status(403).json({ message: "Anda tidak memiliki akses ke foto pesanan ini." });
  if (photo.photoType === "COMPLETION" && req.user.id === photo.booking.customerId
    && !["AWAITING_CONFIRMATION", "COMPLETED"].includes(photo.booking.status)) {
    return res.status(403).json({ message: "Bukti pekerjaan belum tersedia untuk pesanan ini." });
  }
  const filePath = storagePath(photo.storageKey);
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Content-Disposition": `${req.query.download === "1" ? "attachment" : "inline"}; filename="${encodeURIComponent(photo.originalName)}"`,
    "X-Content-Type-Options": "nosniff"
  });
  res.type(photo.mimeType);
  createReadStream(filePath).on("error", (error) => {
    if (!res.headersSent) res.status(error.code === "ENOENT" ? 404 : 500).json({ message: "Foto pesanan tidak dapat dibaca." });
    else res.destroy(error);
  }).pipe(res);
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

router.post("/:id/review", authenticate, authorize("CUSTOMER"), requireActiveAccount, (req, res, next) => uploadBookingPhotos(req, res, next), asyncHandler(async (req, res) => {
  const files = req.files || [];
  let persisted = false;
  try {
    const tagsSchema = z.string().optional().transform((value, context) => {
      if (!value) return [];
      try { return JSON.parse(value); }
      catch {
        context.addIssue({ code: "custom", message: "Daftar tag ulasan tidak valid." });
        return z.NEVER;
      }
    }).pipe(z.array(z.string().trim().min(1).max(80)).max(10));
    const input = z.object({
      rating: z.coerce.number().int().min(1).max(5),
      tags: tagsSchema,
      comment: z.string().trim().max(1000).optional().default("")
    }).superRefine((data, context) => {
      for (const tag of data.tags) {
        if (!reviewTagsByRating[data.rating].includes(tag)) {
          context.addIssue({ code: "custom", path: ["tags"], message: "Tag ulasan tidak sesuai dengan rating yang dipilih." });
          break;
        }
      }
    }).parse(req.body);
    if (files.length > 5) return res.status(400).json({ message: "Maksimal 5 foto ulasan dapat diunggah." });
    for (const file of files) {
      if (!await validateFileSignature(file)) {
        return res.status(400).json({ message: `Isi file ${safeOriginalName(file.originalname)} tidak sesuai dengan format gambar.` });
      }
    }
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, customerId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "COMPLETED") return res.status(409).json({ message: "Ulasan hanya dapat diberikan untuk pesanan selesai." });
    const { review, photos } = await prisma.$transaction(async (tx) => {
      const createdReview = await tx.review.create({
        data: {
          bookingId: booking.id,
          customerId: req.user.id,
          rating: input.rating,
          comment: input.comment || null,
          tags: input.tags
        }
      });
      if (files.length) {
        await tx.bookingPhoto.createMany({
          data: files.map((file) => ({
            bookingId: booking.id,
            uploadedById: req.user.id,
            reviewId: createdReview.id,
            photoType: "REVIEW",
            originalName: safeOriginalName(file.originalname),
            storageKey: file.filename,
            mimeType: file.mimetype,
            size: file.size
          }))
        });
      }
      await tx.notification.create({
        data: { userId: booking.mitraId, title: "Ulasan baru", message: `Customer memberi rating ${input.rating} bintang untuk pesanan Anda.` }
      });
      const photos = files.length ? await tx.bookingPhoto.findMany({
          where: { reviewId: createdReview.id },
          select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true }
        }) : [];
      return { review: createdReview, photos };
    });
    persisted = true;
  await writeAudit({ actorId: req.user.id, action: "REVIEW_CREATED", entityType: "Review", entityId: review.id });
    res.status(201).json({
      review: { ...review, photos: photos.map((photo) => ({ ...photo, url: `/api/v1/bookings/${booking.id}/photos/${photo.id}` })) },
      message: "Ulasan berhasil dikirim."
    });
  } finally {
    if (!persisted) await removeUploadedFiles(files);
  }
}));

export default router;
