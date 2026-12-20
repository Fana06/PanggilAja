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
import { mitraIsAvailable, mitraMatchesBooking } from "../utils/bookingMatching.js";
import { requireUuidParams } from "../utils/params.js";

const router = Router();
requireUuidParams(router, { id: "ID tidak valid.", userId: "ID pengguna tidak valid.", bookingId: "ID pesanan tidak valid." });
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
      offers: { include: { mitra: { select: { id: true, name: true, mitraProfile: { select: { businessName: true } } } } } },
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
  if (!z.uuid().safeParse(req.params.bookingId).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const input = z.object({
    decision: z.enum(["VERIFY", "REJECT"]),
    reason: z.string().trim().max(500).optional()
  }).parse(req.body);
  if (input.decision === "REJECT" && (input.reason || "").length < 5) {
    return res.status(400).json({ message: "Alasan penolakan minimal 5 karakter." });
  }
  const result = await prisma.$transaction(async (tx) => {
    if (input.decision === "VERIFY") {
      await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.bookingId}::uuid FOR UPDATE`;
    }
    const proof = await tx.paymentProof.findUnique({
      where: { bookingId: req.params.bookingId },
      include: { booking: { select: { id: true, status: true, customerId: true, mitraId: true } } }
    });
    if (!proof) {
      const error = new Error("Bukti pembayaran tidak ditemukan.");
      error.status = 404;
      throw error;
    }
    if (proof.status !== "PENDING") {
      const error = new Error("Bukti pembayaran sudah diproses atau menunggu unggahan baru.");
      error.status = 409;
      throw error;
    }
    if (input.decision === "VERIFY" && !["PENDING", "ACCEPTED"].includes(proof.booking.status)) {
      const error = new Error("Pembayaran hanya dapat diverifikasi untuk pesanan yang menunggu atau sudah diterima Mitra.");
      error.status = 409;
      throw error;
    }
    const updateResult = await tx.paymentProof.updateMany({
      where: { id: proof.id, status: "PENDING" },
      data: {
        status: input.decision === "VERIFY" ? "VERIFIED" : "REJECTED",
        rejectionReason: input.decision === "REJECT" ? input.reason : null,
        verifiedById: req.user.id,
        verifiedAt: new Date()
      }
    });
    if (updateResult.count !== 1) {
      const error = new Error("Bukti pembayaran sudah diproses.");
      error.status = 409;
      throw error;
    }

    if (input.decision === "VERIFY") {
      await tx.notification.create({
        data: {
          userId: proof.booking.customerId,
          title: "Pembayaran terverifikasi",
          message: "Admin telah memverifikasi pembayaran. Mitra dapat memulai pekerjaan."
        }
      });
      if (proof.booking.mitraId) {
        await tx.notification.create({
          data: {
            userId: proof.booking.mitraId,
            title: "Pembayaran terverifikasi",
            message: "Pembayaran Customer telah diverifikasi. Anda dapat memulai pekerjaan sesuai jadwal."
          }
        });
      }
    } else {
      await tx.notification.create({
        data: {
          userId: proof.booking.customerId,
          title: "Bukti pembayaran ditolak",
          message: `Admin menolak bukti pembayaran. ${input.reason}`
        }
      });
    }
    const payment = await tx.paymentProof.findUnique({ where: { id: proof.id } });
    return { payment };
  });
  await writeAudit({ actorId: req.user.id, action: `PAYMENT_${result.payment.status}`, entityType: "PaymentProof", entityId: result.payment.id });
  res.json({
    payment: result.payment,
    message: input.decision === "VERIFY" ? "Pembayaran diverifikasi." : "Bukti pembayaran ditolak."
  });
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
    include: { mitra: { select: { id: true, name: true, email: true, mitraProfile: true, payoutAccount: true } }, wallet: true },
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
    if (input.decision === "REJECT" && withdrawal.balanceReserved) {
      // Balance was held when the Mitra requested; give it back.
      await tx.mitraWallet.update({ where: { id: withdrawal.walletId }, data: { balance: { increment: toNumber(withdrawal.amount) } } });
      await tx.mitraWalletLedger.create({
        data: { walletId: withdrawal.walletId, withdrawalId: withdrawal.id, type: "REFUND", amount: toNumber(withdrawal.amount), description: `Pencairan ditolak, saldo dikembalikan. Alasan: ${input.reason}` }
      });
    }
    if (input.decision === "PAID" && !withdrawal.balanceReserved) {
      // Legacy request created before balance reservation: debit now.
      await tx.$queryRaw`SELECT "id" FROM "mitra_wallets" WHERE "id" = ${withdrawal.walletId}::uuid FOR UPDATE`;
      const lockedWallet = await tx.mitraWallet.findUnique({ where: { id: withdrawal.walletId }, select: { balance: true } });
      if (!lockedWallet || toNumber(lockedWallet.balance) + 1e-9 < toNumber(withdrawal.amount)) {
        const error = new Error("Saldo Mitra tidak cukup untuk pencairan.");
        error.status = 409;
        throw error;
      }
      await tx.mitraWallet.update({ where: { id: withdrawal.walletId }, data: { balance: { decrement: toNumber(withdrawal.amount) } } });
      await tx.mitraWalletLedger.create({
        data: { walletId: withdrawal.walletId, withdrawalId: withdrawal.id, type: "WITHDRAWAL", amount: -toNumber(withdrawal.amount), description: "Pencairan saldo Mitra diproses." }
      });
    }
    const amountLabel = `Rp${toNumber(withdrawal.amount).toLocaleString("id-ID")}`;
    await tx.notification.create({
      data: input.decision === "PAID"
        ? { userId: withdrawal.mitraId, title: "Pencairan dibayar", message: `Pencairan ${amountLabel} telah ditransfer ke rekening Anda.` }
        : { userId: withdrawal.mitraId, title: "Pencairan ditolak", message: `Pencairan ${amountLabel} ditolak: ${input.reason}. ${withdrawal.balanceReserved ? "Saldo telah dikembalikan." : ""}`.trim() }
    });
    return tx.mitraWithdrawal.findUnique({ where: { id: withdrawal.id } });
  });
  await writeAudit({ actorId: req.user.id, action: `WITHDRAWAL_${updated.status}`, entityType: "MitraWithdrawal", entityId: withdrawal.id });
  res.json({ withdrawal: updated, message: input.decision === "PAID" ? "Pencairan ditandai selesai." : "Permintaan pencairan ditolak." });
}));

// Log audit hanya dapat dibaca Admin (router ini sudah dibatasi authorize("ADMIN")).
// Sengaja tidak ada endpoint ubah/hapus agar jejak audit tidak dapat diubah dari aplikasi.
router.get("/audit-logs", asyncHandler(async (req, res) => {
  const input = auditLogQuerySchema.parse(req.query);
  const where = buildAuditLogWhere(input);
  const [logs, total, actions, entityTypes] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: { actor: { select: { id: true, name: true, email: true, role: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * AUDIT_LOG_PAGE_SIZE,
      take: AUDIT_LOG_PAGE_SIZE
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["action"], select: { action: true }, orderBy: { action: "asc" } }),
    prisma.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } })
  ]);
  res.json({
    logs,
    total,
    page: input.page,
    pageSize: AUDIT_LOG_PAGE_SIZE,
    filters: {
      actions: actions.map(({ action }) => action),
      entityTypes: entityTypes.map(({ entityType }) => entityType)
    }
  });
}));

router.patch("/bookings/:id/assign", asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const input = z.object({ mitraId: z.uuid(), note: z.string().trim().max(500).optional() }).parse(req.body);
  const booking = await prisma.booking.findUnique({
    where: { id: req.params.id },
    include: { service: { select: { estimatedMinutes: true } } }
  });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "PENDING") return res.status(409).json({ message: "Mitra hanya dapat ditugaskan pada pesanan yang masih menunggu." });
  const mitra = await prisma.user.findUnique({
    where: { id: input.mitraId },
    include: { mitraProfile: true }
  });
  if (!mitra || mitra.role !== "MITRA" || mitra.status !== "ACTIVE"
    || mitra.mitraProfile?.verificationStatus !== "APPROVED"
    || mitra.mitraProfile?.businessType !== "CLEANING") {
    return res.status(409).json({ message: "Mitra harus aktif dan telah disetujui untuk penugasan kebersihan." });
  }
  const offer = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${booking.id}::uuid FOR UPDATE`;
    const currentBooking = await tx.booking.findUnique({
      where: { id: booking.id },
      select: {
        status: true,
        mitraId: true,
        serviceCity: true,
        scheduledAt: true,
        genderPreference: true
      }
    });
    if (currentBooking?.status !== "PENDING" || currentBooking.mitraId) {
      const error = new Error("Pesanan harus tetap menunggu dan belum diterima Mitra lain.");
      error.status = 409;
      throw error;
    }
    const currentMitra = await tx.user.findUnique({
      where: { id: mitra.id },
      include: { mitraProfile: true }
    });
    if (!currentMitra || currentMitra.role !== "MITRA" || currentMitra.status !== "ACTIVE"
      || currentMitra.mitraProfile?.verificationStatus !== "APPROVED"
      || currentMitra.mitraProfile?.businessType !== "CLEANING"
      || !mitraMatchesBooking(currentMitra.mitraProfile, currentBooking)) {
      const error = new Error("Mitra tidak memenuhi area layanan atau preferensi Customer.");
      error.status = 409;
      throw error;
    }
    const busyBookings = await tx.booking.findMany({
      where: {
        mitraId: mitra.id,
        status: { in: ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] },
        id: { not: booking.id }
      },
      select: { scheduledAt: true, service: { select: { estimatedMinutes: true } } }
    });
    if (!mitraIsAvailable(busyBookings, currentBooking.scheduledAt, booking.service.estimatedMinutes)) {
      const error = new Error("Jadwal Mitra bertabrakan dengan pekerjaan lain.");
      error.status = 409;
      throw error;
    }
    const existingOffer = await tx.bookingOffer.findUnique({
      where: { bookingId_mitraId: { bookingId: booking.id, mitraId: mitra.id } }
    });
    if (existingOffer?.status === "PENDING") {
      const error = new Error("Penawaran kepada Mitra ini sudah dikirim.");
      error.status = 409;
      throw error;
    }
    const newOffer = existingOffer
      ? await tx.bookingOffer.update({
          where: { id: existingOffer.id },
          data: { status: "PENDING", createdAt: new Date(), respondedAt: null }
        })
      : await tx.bookingOffer.create({
          data: { bookingId: booking.id, mitraId: mitra.id }
        });
    await tx.booking.update({ where: { id: booking.id }, data: { matchingStatus: "OFFERS_SENT" } });
    await tx.bookingStatusHistory.create({
      data: { bookingId: booking.id, status: booking.status, changedById: req.user.id, note: input.note || "Mitra ditugaskan secara manual oleh Admin." }
    });
    await tx.notification.create({
      data: { userId: mitra.id, title: "Penawaran pekerjaan baru", message: "Admin mengirimkan penawaran pekerjaan kebersihan kepada Anda." }
    });
    return newOffer;
  });
  await writeAudit({ actorId: req.user.id, action: "BOOKING_OFFERED", entityType: "Booking", entityId: booking.id, details: mitra.id });
  res.json({ offer, message: "Penawaran pekerjaan berhasil dikirim kepada Mitra." });
}));

export default router;
