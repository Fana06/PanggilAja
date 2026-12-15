import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, publicUser, toNumber } from "../utils/http.js";
import { notifyUser, writeAudit } from "../utils/audit.js";
import {
  missingRequiredVerificationDocuments,
  REQUIRED_VERIFICATION_DOCUMENT_TYPES
} from "../utils/mitraRequirements.js";

const router = Router();
router.use(authenticate, authorize("ADMIN"), requireActiveAccount);

router.get("/stats", asyncHandler(async (req, res) => {
  const [users, customers, mitras, pendingMitras, bookings, completedBookings, revenue] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: "CUSTOMER" } }),
    prisma.user.count({ where: { role: "MITRA" } }),
    prisma.mitraProfile.count({ where: { verificationStatus: "PENDING" } }),
    prisma.booking.count(),
    prisma.booking.count({ where: { status: "COMPLETED" } }),
    prisma.booking.aggregate({ where: { status: "COMPLETED" }, _sum: { totalPrice: true } })
  ]);
  res.json({ stats: { users, customers, mitras, pendingMitras, bookings, completedBookings, grossCompletedValue: toNumber(revenue._sum.totalPrice) || 0 } });
}));

router.get("/mitras", asyncHandler(async (req, res) => {
  const status = typeof req.query.status === "string" && ["PENDING", "APPROVED", "REJECTED"].includes(req.query.status)
    ? req.query.status
    : undefined;
  const mitras = await prisma.mitraProfile.findMany({
    where: status ? { verificationStatus: status } : {},
    include: {
      user: { select: { id: true, name: true, email: true, status: true, createdAt: true } },
      documents: {
        select: { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true },
        orderBy: { createdAt: "desc" }
      },
      verificationEvents: {
        select: { status: true, rejectionReason: true, missingRequirements: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10
      }
    },
    orderBy: { createdAt: "desc" }
  });
  res.json({
    mitras: mitras.map((mitra) => ({
      ...mitra,
      documents: mitra.documents.map((document) => ({
        ...document,
        url: `/api/v1/mitra/verification/documents/${document.id}/file`
      }))
    }))
  });
}));

router.patch("/mitras/:userId/decision", asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.userId).success) return res.status(404).json({ message: "Data mitra tidak ditemukan." });
  const input = z.object({
    decision: z.enum(["APPROVE", "REJECT"]),
    reason: z.string().trim().max(500).optional(),
    missingRequirements: z.array(z.string().trim().min(2).max(200)).max(10).default([])
  })
    .superRefine((data, context) => {
      if (data.decision === "REJECT" && (data.reason || "").length < 5) {
        context.addIssue({ code: "custom", path: ["reason"], message: "Alasan penolakan minimal 5 karakter." });
      }
      if (data.decision === "REJECT" && data.missingRequirements.length === 0) {
        context.addIssue({ code: "custom", path: ["missingRequirements"], message: "Tambahkan minimal satu informasi atau dokumen yang perlu diperbaiki." });
      }
    })
    .parse(req.body);
  const profile = await prisma.mitraProfile.findUnique({ where: { userId: req.params.userId }, include: { user: true } });
  if (!profile) return res.status(404).json({ message: "Data mitra tidak ditemukan." });
  if (profile.user.status === "SUSPENDED") return res.status(409).json({ message: "Akun mitra sedang ditangguhkan." });
  if (profile.verificationStatus !== "PENDING" || profile.user.status !== "PENDING") {
    return res.status(409).json({ message: "Keputusan hanya dapat diberikan pada pendaftaran yang sedang menunggu verifikasi." });
  }

  const approved = input.decision === "APPROVE";
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "mitra_profiles" WHERE "id" = ${profile.id}::uuid FOR UPDATE`;
    const currentProfile = await tx.mitraProfile.findUnique({ where: { id: profile.id }, include: { user: true } });
    if (!currentProfile || currentProfile.verificationStatus !== "PENDING" || currentProfile.user.status !== "PENDING") {
      return { error: "INVALID_STATUS" };
    }
    if (approved && currentProfile.businessType !== "CLEANING") {
      return { error: "UNSUPPORTED_BUSINESS" };
    }
    if (approved) {
      const documents = await tx.mitraVerificationDocument.findMany({
        where: {
          mitraProfileId: currentProfile.id,
          documentType: { in: REQUIRED_VERIFICATION_DOCUMENT_TYPES }
        },
        select: { documentType: true }
      });
      const missingDocuments = missingRequiredVerificationDocuments(documents);
      if (missingDocuments.length) return { missingDocuments };
    }
    const updatedProfile = await tx.mitraProfile.update({
      where: { userId: currentProfile.userId },
      data: {
        verificationStatus: approved ? "APPROVED" : "REJECTED",
        rejectionReason: approved ? null : input.reason,
        missingRequirements: approved ? [] : input.missingRequirements
      }
    });
    const updatedUser = await tx.user.update({
      where: { id: currentProfile.userId },
      data: { status: approved ? "ACTIVE" : "REJECTED" }
    });
    await tx.mitraVerificationEvent.create({
      data: {
        mitraProfileId: currentProfile.id,
        status: approved ? "APPROVED" : "REJECTED",
        rejectionReason: approved ? null : input.reason,
        missingRequirements: approved ? [] : input.missingRequirements
      }
    });
    await tx.notification.create({
      data: {
        userId: currentProfile.userId,
        title: approved ? "Mitra disetujui" : "Pendaftaran mitra ditolak",
        message: approved
          ? "Pendaftaran mitra Anda telah disetujui. Fitur mitra sekarang dapat digunakan."
          : `Pendaftaran mitra belum dapat disetujui. ${input.reason}${input.missingRequirements.length ? ` Perbaiki: ${input.missingRequirements.join("; ")}.` : ""}`
      }
    });
    return { ...updatedProfile, user: updatedUser };
  });
  if (result.error === "INVALID_STATUS") {
    return res.status(409).json({ message: "Keputusan hanya dapat diberikan pada pendaftaran yang sedang menunggu verifikasi." });
  }
  if (result.error === "UNSUPPORTED_BUSINESS") {
    return res.status(409).json({ message: "Jenis usaha ini belum tersedia untuk disetujui." });
  }
  if (result.missingDocuments) {
    const missingLabels = result.missingDocuments.map(({ label }) => label);
    return res.status(409).json({
      message: `Tidak dapat menyetujui mitra. Dokumen wajib belum lengkap: ${missingLabels.join(", ")}.`,
      missingDocuments: result.missingDocuments
    });
  }
  await writeAudit({ actorId: req.user.id, action: approved ? "MITRA_APPROVED" : "MITRA_REJECTED", entityType: "MitraProfile", entityId: profile.id });
  res.json({ mitra: result, message: approved ? "Mitra berhasil disetujui." : "Pendaftaran mitra ditolak." });
}));

router.get("/users", asyncHandler(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const role = typeof req.query.role === "string" && ["ADMIN", "MITRA", "CUSTOMER"].includes(req.query.role) ? req.query.role : undefined;
  const users = await prisma.user.findMany({
    where: {
      ...(role ? { role } : {}),
      ...(q ? { OR: [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } }
      ] } : {})
    },
    include: { mitraProfile: true, customerProfile: true },
    orderBy: { createdAt: "desc" },
    take: 200
  });
  res.json({ users: users.map(publicUser) });
}));

router.patch("/users/:id/status", asyncHandler(async (req, res) => {
  const input = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]) }).parse(req.body);
  if (req.params.id === req.user.id) return res.status(400).json({ message: "Admin tidak dapat mengubah status akunnya sendiri." });
  const target = await prisma.user.findUnique({
    where: { id: req.params.id },
    include: { mitraProfile: true }
  });
  if (!target || target.role === "ADMIN") return res.status(404).json({ message: "Pengguna tidak ditemukan atau tidak dapat diubah." });
  if (target.role === "MITRA" && input.status === "ACTIVE"
    && (target.mitraProfile?.verificationStatus !== "APPROVED" || target.mitraProfile?.businessType !== "CLEANING")) {
    return res.status(409).json({ message: "Mitra jasa kebersihan harus disetujui melalui menu Verifikasi Mitra sebelum akun diaktifkan." });
  }
  const updated = await prisma.user.update({ where: { id: target.id }, data: { status: input.status } });
  await notifyUser(target.id, input.status === "ACTIVE" ? "Akun diaktifkan" : "Akun ditangguhkan", input.status === "ACTIVE" ? "Akun Anda telah diaktifkan kembali." : "Akun Anda ditangguhkan oleh administrator.");
  await writeAudit({ actorId: req.user.id, action: `USER_${input.status}`, entityType: "User", entityId: target.id });
  res.json({ user: publicUser(updated), message: "Status pengguna diperbarui." });
}));

router.get("/bookings", asyncHandler(async (req, res) => {
  const bookings = await prisma.booking.findMany({
    include: {
      service: { include: { category: true } },
      customer: { select: { id: true, name: true, email: true } },
      mitra: { select: { id: true, name: true, email: true, mitraProfile: true } },
      review: { include: { photos: { select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true } } } },
      photos: { select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true } },
      payment: true
    },
    orderBy: { createdAt: "desc" },
    take: 200
  });
  res.json({
    bookings: bookings.map((booking) => ({
      ...booking,
      totalPrice: toNumber(booking.totalPrice),
      payment: booking.payment ? { ...booking.payment, url: `/api/v1/bookings/${booking.id}/payment-proof` } : null,
      photos: booking.photos.map((photo) => ({ ...photo, url: `/api/v1/bookings/${booking.id}/photos/${photo.id}` })),
      review: booking.review ? {
        ...booking.review,
        photos: booking.review.photos.map((photo) => ({ ...photo, url: `/api/v1/bookings/${booking.id}/photos/${photo.id}` }))
      } : null
    }))
  });
}));

router.get("/payments", asyncHandler(async (req, res) => {
  const proofs = await prisma.paymentProof.findMany({
    include: { booking: { include: { customer: { select: { id: true, name: true, email: true } }, service: true } } },
    orderBy: { createdAt: "desc" },
    take: 200
  });
  res.json({ payments: proofs.map((proof) => ({
    ...proof,
    url: `/api/v1/bookings/${proof.bookingId}/payment-proof`
  })) });
}));

router.patch("/payments/:bookingId/decision", asyncHandler(async (req, res) => {
  const input = z.object({
    decision: z.enum(["VERIFY", "REJECT"]),
    reason: z.string().trim().max(500).optional()
  }).parse(req.body);
  if (input.decision === "REJECT" && (input.reason || "").length < 5) {
    return res.status(400).json({ message: "Alasan penolakan minimal 5 karakter." });
  }
  const proof = await prisma.paymentProof.findUnique({ where: { bookingId: req.params.bookingId } });
  if (!proof) return res.status(404).json({ message: "Bukti pembayaran tidak ditemukan." });
  if (proof.status !== "PENDING") return res.status(409).json({ message: "Bukti pembayaran sudah diproses atau menunggu unggahan baru." });
  const updateResult = await prisma.paymentProof.updateMany({
    where: { id: proof.id, status: "PENDING" },
    data: {
      status: input.decision === "VERIFY" ? "VERIFIED" : "REJECTED",
      rejectionReason: input.decision === "REJECT" ? input.reason : null,
      verifiedById: req.user.id,
      verifiedAt: new Date()
    }
  });
  if (updateResult.count !== 1) return res.status(409).json({ message: "Bukti pembayaran sudah diproses." });
  const updated = await prisma.paymentProof.findUnique({ where: { id: proof.id } });
  await writeAudit({ actorId: req.user.id, action: `PAYMENT_${updated.status}`, entityType: "PaymentProof", entityId: proof.id });
  res.json({ payment: updated, message: input.decision === "VERIFY" ? "Pembayaran diverifikasi." : "Bukti pembayaran ditolak." });
}));

router.get("/claims", asyncHandler(async (req, res) => {
  const claims = await prisma.claim.findMany({
    include: { customer: { select: { id: true, name: true, email: true } }, booking: { include: { mitra: { select: { id: true, name: true, mitraProfile: true } }, service: true } } },
    orderBy: { createdAt: "desc" },
    take: 200
  });
  res.json({ claims });
}));

router.patch("/claims/:id/decision", asyncHandler(async (req, res) => {
  const input = z.object({
    decision: z.enum(["RESOLVE", "APPEAL", "CANCEL"]),
    resolution: z.string().trim().min(5).max(1000)
  }).parse(req.body);
  const claim = await prisma.claim.findUnique({ where: { id: req.params.id } });
  if (!claim) return res.status(404).json({ message: "Klaim tidak ditemukan." });
  const status = input.decision === "RESOLVE" ? "RESOLVED" : input.decision === "APPEAL" ? "APPEAL" : "CANCELLED";
  if (claim.status !== "OPEN") return res.status(409).json({ message: "Klaim sudah diproses." });
  const updateResult = await prisma.claim.updateMany({
    where: { id: claim.id, status: "OPEN" },
    data: { status, resolution: input.resolution }
  });
  if (updateResult.count !== 1) return res.status(409).json({ message: "Klaim sudah diproses." });
  const updated = await prisma.claim.findUnique({ where: { id: claim.id } });
  await writeAudit({ actorId: req.user.id, action: `CLAIM_${status}`, entityType: "Claim", entityId: claim.id, details: claim.code });
  res.json({ claim: updated, message: "Keputusan klaim berhasil disimpan." });
}));

router.get("/withdrawals", asyncHandler(async (req, res) => {
  const withdrawals = await prisma.mitraWithdrawal.findMany({
    include: { mitra: { select: { id: true, name: true, email: true, mitraProfile: true } }, wallet: true },
    orderBy: { createdAt: "desc" },
    take: 200
  });
  res.json({ withdrawals: withdrawals.map((item) => ({ ...item, amount: toNumber(item.amount), wallet: { ...item.wallet, balance: toNumber(item.wallet.balance) } })) });
}));

router.patch("/withdrawals/:id/decision", asyncHandler(async (req, res) => {
  const input = z.object({
    decision: z.enum(["PAID", "REJECT"]),
    reason: z.string().trim().max(500).optional()
  }).parse(req.body);
  if (input.decision === "REJECT" && (input.reason || "").length < 5) {
    return res.status(400).json({ message: "Alasan penolakan pencairan minimal 5 karakter." });
  }
  const withdrawal = await prisma.mitraWithdrawal.findUnique({ where: { id: req.params.id }, include: { wallet: true } });
  if (!withdrawal) return res.status(404).json({ message: "Permintaan pencairan tidak ditemukan." });
  if (!["PENDING"].includes(withdrawal.status)) return res.status(409).json({ message: "Permintaan pencairan sudah diproses." });
  const updated = await prisma.$transaction(async (tx) => {
    const updatedCount = await tx.mitraWithdrawal.updateMany({
      where: { id: withdrawal.id, status: "PENDING" },
      data: {
        status: input.decision === "PAID" ? "PAID" : "REJECTED",
        rejectionReason: input.decision === "REJECT" ? input.reason : null,
        processedAt: new Date()
      }
    });
    if (updatedCount.count !== 1) {
      const error = new Error("Permintaan pencairan sudah diproses.");
      error.status = 409;
      throw error;
    }
    if (input.decision === "PAID") {
      await tx.$queryRaw`SELECT "id" FROM "mitra_wallets" WHERE "id" = ${withdrawal.walletId}::uuid FOR UPDATE`;
      const lockedWallet = await tx.mitraWallet.findUnique({ where: { id: withdrawal.walletId }, select: { balance: true } });
      if (!lockedWallet || toNumber(lockedWallet.balance) + 1e-9 < toNumber(withdrawal.amount)) {
        const error = new Error("Saldo Mitra tidak cukup untuk pencairan.");
        error.status = 409;
        throw error;
      }
      await tx.mitraWallet.update({ where: { id: withdrawal.walletId }, data: { balance: { decrement: toNumber(withdrawal.amount) } } });
      await tx.mitraWalletLedger.create({
        data: { walletId: withdrawal.walletId, type: "WITHDRAWAL", amount: -toNumber(withdrawal.amount), description: "Pencairan saldo Mitra diproses." }
      });
    }
    return tx.mitraWithdrawal.findUnique({ where: { id: withdrawal.id } });
  });
  await writeAudit({ actorId: req.user.id, action: `WITHDRAWAL_${updated.status}`, entityType: "MitraWithdrawal", entityId: withdrawal.id });
  res.json({ withdrawal: updated, message: input.decision === "PAID" ? "Pencairan ditandai selesai." : "Permintaan pencairan ditolak." });
}));

router.patch("/bookings/:id/assign", asyncHandler(async (req, res) => {
  const input = z.object({ mitraId: z.uuid(), note: z.string().trim().max(500).optional() }).parse(req.body);
  const booking = await prisma.booking.findUnique({ where: { id: req.params.id }, include: { payment: true } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "PENDING") return res.status(409).json({ message: "Mitra hanya dapat ditugaskan pada pesanan yang masih menunggu." });
  if (booking.payment?.status !== "VERIFIED") return res.status(409).json({ message: "Verifikasi pembayaran sebelum menugaskan Mitra." });
  const mitra = await prisma.user.findUnique({
    where: { id: input.mitraId },
    include: { mitraProfile: true }
  });
  if (!mitra || mitra.role !== "MITRA" || mitra.status !== "ACTIVE"
    || mitra.mitraProfile?.verificationStatus !== "APPROVED"
    || mitra.mitraProfile?.businessType !== "CLEANING") {
    return res.status(409).json({ message: "Mitra harus aktif dan telah disetujui untuk penugasan kebersihan." });
  }
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${booking.id}::uuid FOR UPDATE`;
    const currentBooking = await tx.booking.findUnique({
      where: { id: booking.id },
      select: { status: true, payment: { select: { status: true } } }
    });
    if (currentBooking?.status !== "PENDING" || currentBooking.payment?.status !== "VERIFIED") {
      const error = new Error("Pesanan harus tetap menunggu dan pembayaran sudah diverifikasi sebelum Mitra ditugaskan.");
      error.status = 409;
      throw error;
    }
    await tx.booking.update({ where: { id: booking.id }, data: { mitraId: mitra.id } });
    await tx.bookingStatusHistory.create({
      data: { bookingId: booking.id, status: booking.status, changedById: req.user.id, note: input.note || "Mitra ditugaskan secara manual oleh Admin." }
    });
    await tx.notification.create({
      data: { userId: mitra.id, title: "Penugasan pesanan", message: "Admin menugaskan Anda untuk menangani pesanan kebersihan." }
    });
  });
  await writeAudit({ actorId: req.user.id, action: "BOOKING_ASSIGNED", entityType: "Booking", entityId: booking.id, details: mitra.id });
  res.json({ message: "Mitra berhasil ditugaskan.", mitra: { id: mitra.id, name: mitra.name } });
}));

export default router;
