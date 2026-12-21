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
import { FREE_MONTHLY_TRANSFERS, computeWalletHoldBreakdown, jakartaMonthStart, rupiahToPoints } from "../utils/wallet.js";
import { requireUuidParams } from "../utils/params.js";
import { AUDIT_LOG_PAGE_SIZE, auditLogQuerySchema, buildAuditLogWhere } from "../utils/auditLogQuery.js";

const router = Router();
requireUuidParams(router, {
  id: "ID tidak valid.",
  userId: "ID pengguna tidak valid.",
  bookingId: "ID pesanan tidak valid.",
  mitraId: "ID mitra tidak valid."
});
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
      customerReview: true,
      claims: { orderBy: { createdAt: "desc" } },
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
      distanceFee: toNumber(booking.distanceFee),
      transportationDistance: booking.transportationDistance !== null && booking.transportationDistance !== undefined ? toNumber(booking.transportationDistance) : null,
      estimatedDistanceKm: booking.estimatedDistanceKm !== null && booking.estimatedDistanceKm !== undefined ? toNumber(booking.estimatedDistanceKm) : null,
      additionalPaymentDue: toNumber(booking.additionalPaymentDue),
      roomLength: booking.roomLength !== null && booking.roomLength !== undefined ? toNumber(booking.roomLength) : null,
      roomWidth: booking.roomWidth !== null && booking.roomWidth !== undefined ? toNumber(booking.roomWidth) : null,
      roomArea: booking.roomArea !== null && booking.roomArea !== undefined ? toNumber(booking.roomArea) : null,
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
    booking: proof.booking ? {
      ...proof.booking,
      totalPrice: toNumber(proof.booking.totalPrice)
    } : null,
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
  if (!["OPEN", "APPEAL"].includes(claim.status)) return res.status(409).json({ message: "Klaim sudah diproses." });

  const statusText = status === "RESOLVED" ? "diselesaikan" : status === "APPEAL" ? "dalam proses banding" : "dibatalkan";
  const updated = await prisma.$transaction(async (tx) => {
    const updateResult = await tx.claim.updateMany({
      where: { id: claim.id, status: { in: ["OPEN", "APPEAL"] } },
      data: { status, resolution: input.resolution }
    });
    if (updateResult.count !== 1) return null;
    await tx.notification.create({
      data: {
        userId: claim.customerId,
        title: `Keputusan klaim ${claim.code}`,
        message: `Klaim ${claim.code} ${statusText}: ${input.resolution}`
      }
    });
    return tx.claim.findUnique({ where: { id: claim.id } });
  });
  if (!updated) return res.status(409).json({ message: "Klaim sudah diproses." });
  await writeAudit({ actorId: req.user.id, action: `CLAIM_${status}`, entityType: "Claim", entityId: claim.id, details: claim.code });
  res.json({ claim: updated, message: "Keputusan klaim berhasil disimpan." });
}));

const ADMIN_PAGE_SIZE = 20;

router.get("/wallets", asyncHandler(async (req, res) => {
  const input = z.object({
    q: z.string().trim().max(100).optional().default(""),
    page: z.coerce.number().int().min(1).max(10000).default(1)
  }).parse(req.query);

  const where = {
    role: "MITRA",
    ...(input.q ? {
      OR: [
        { name: { contains: input.q, mode: "insensitive" } },
        { email: { contains: input.q, mode: "insensitive" } },
        { mitraProfile: { is: { businessName: { contains: input.q, mode: "insensitive" } } } }
      ]
    } : {})
  };

  const [mitras, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        mitraProfile: { select: { businessName: true, verificationStatus: true, isAvailable: true } },
        payoutAccount: { select: { bankName: true, accountNumber: true, accountHolder: true } },
        wallet: { select: { id: true, balance: true, updatedAt: true } }
      }
    }),
    prisma.user.count({ where })
  ]);

  const mitraIds = mitras.map((m) => m.id);
  const walletIds = mitras.map((m) => m.wallet?.id).filter(Boolean);
  const [earningsByWallet, pendingWithdrawals, paidWithdrawals] = await Promise.all([
    walletIds.length
      ? prisma.mitraWalletLedger.groupBy({
          by: ["walletId"],
          where: { walletId: { in: walletIds }, type: "EARNING" },
          _sum: { amount: true },
          _count: { _all: true }
        })
      : [],
    mitraIds.length
      ? prisma.mitraWithdrawal.groupBy({
          by: ["mitraId", "balanceReserved"],
          where: { mitraId: { in: mitraIds }, status: "PENDING" },
          _sum: { amount: true },
          _count: { _all: true }
        })
      : [],
    mitraIds.length
      ? prisma.mitraWithdrawal.groupBy({
          by: ["mitraId"],
          where: { mitraId: { in: mitraIds }, status: "PAID" },
          _sum: { amount: true },
          _count: { _all: true }
        })
      : []
  ]);

  const earningMap = new Map(earningsByWallet.map((row) => [row.walletId, toNumber(row._sum.amount) || 0]));
  const paidMap = new Map(paidWithdrawals.map((row) => [row.mitraId, toNumber(row._sum.amount) || 0]));
  const monthStart = jakartaMonthStart();
  const [recentLedgers, activeClaims, monthlyTransfers] = await Promise.all([
    walletIds.length
      ? prisma.mitraWalletLedger.findMany({
          where: { walletId: { in: walletIds }, type: "EARNING" },
          select: { walletId: true, bookingId: true, type: true, amount: true, availableAt: true }
        })
      : [],
    mitraIds.length
      ? prisma.claim.findMany({
          where: { status: { in: ["OPEN", "APPEAL"] }, booking: { mitraId: { in: mitraIds } } },
          select: { bookingId: true, booking: { select: { mitraId: true } } }
        })
      : [],
    mitraIds.length
      ? prisma.mitraWithdrawal.groupBy({
          by: ["mitraId"],
          where: { mitraId: { in: mitraIds }, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: monthStart } },
          _count: { _all: true }
        })
      : []
  ]);
  const monthlyTransferMap = new Map(monthlyTransfers.map((r) => [r.mitraId, r._count._all]));

  const wallets = mitras.map((mitra) => {
    const rawBalance = toNumber(mitra.wallet?.balance) || 0;
    const pendingRows = pendingWithdrawals.filter((row) => row.mitraId === mitra.id);
    const reservedPending = pendingRows.filter((row) => row.balanceReserved).reduce((s, r) => s + (toNumber(r._sum.amount) || 0), 0);
    const legacyPending = pendingRows.filter((row) => !row.balanceReserved).reduce((s, r) => s + (toNumber(r._sum.amount) || 0), 0);
    const available = Math.max(0, rawBalance - legacyPending);
    const mitraLedgers = mitra.wallet ? recentLedgers.filter((l) => l.walletId === mitra.wallet.id) : [];
    const mitraClaims = new Set(activeClaims.filter((c) => c.booking?.mitraId === mitra.id).map((c) => c.bookingId));
    const breakdown = computeWalletHoldBreakdown({ balance: available, ledgerEntries: mitraLedgers, activeClaimBookingIds: mitraClaims });
    const transfersUsedThisMonth = monthlyTransferMap.get(mitra.id) || 0;
    return {
      mitraId: mitra.id,
      name: mitra.name,
      email: mitra.email,
      status: mitra.status,
      businessName: mitra.mitraProfile?.businessName || mitra.name,
      verificationStatus: mitra.mitraProfile?.verificationStatus || null,
      payoutAccount: mitra.payoutAccount,
      availableBalance: available,
      withdrawableBalance: breakdown.withdrawableBalance,
      heldBalance: breakdown.heldBalance,
      availablePoints: breakdown.totalPoints,
      withdrawablePoints: breakdown.withdrawablePoints,
      transfersUsedThisMonth,
      freeTransfersRemaining: Math.max(0, FREE_MONTHLY_TRANSFERS - transfersUsedThisMonth),
      reservedBalance: reservedPending + legacyPending,
      totalEarnings: mitra.wallet ? (earningMap.get(mitra.wallet.id) || 0) : 0,
      totalWithdrawn: paidMap.get(mitra.id) || 0,
      updatedAt: mitra.wallet?.updatedAt || null
    };
  });

  res.json({ wallets, total, page: input.page, pageSize: ADMIN_PAGE_SIZE });
}));

router.get("/wallets/:mitraId", asyncHandler(async (req, res) => {
  const input = z.object({
    type: z.enum(["EARNING", "WITHDRAWAL", "REFUND", "ADJUSTMENT"]).optional(),
    withdrawalStatus: z.enum(["PENDING", "PAID", "REJECTED", "CANCELLED"]).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    withdrawalPage: z.coerce.number().int().min(1).max(10000).default(1)
  }).parse(req.query);

  const mitra = await prisma.user.findFirst({
    where: { id: req.params.mitraId, role: "MITRA" },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      mitraProfile: { select: { businessName: true, verificationStatus: true, city: true } },
      payoutAccount: { select: { bankName: true, accountNumber: true, accountHolder: true, updatedAt: true } },
      wallet: { select: { id: true, balance: true, updatedAt: true } }
    }
  });
  if (!mitra) return res.status(404).json({ message: "Data Mitra tidak ditemukan." });

  const walletId = mitra.wallet?.id;
  const ledgerWhere = walletId ? { walletId, ...(input.type ? { type: input.type } : {}) } : null;
  const withdrawalWhere = { mitraId: mitra.id, ...(input.withdrawalStatus ? { status: input.withdrawalStatus } : {}) };

  const [ledgerRows, ledgerTotal, ledgerGrouped, withdrawals, withdrawalTotal, pendingGrouped, paidGrouped] = await Promise.all([
    ledgerWhere
      ? prisma.mitraWalletLedger.findMany({
          where: ledgerWhere,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (input.page - 1) * ADMIN_PAGE_SIZE,
          take: ADMIN_PAGE_SIZE,
          include: {
            booking: { select: { id: true, scheduledAt: true, service: { select: { title: true } } } },
            withdrawal: { select: { id: true, status: true } }
          }
        })
      : [],
    ledgerWhere ? prisma.mitraWalletLedger.count({ where: ledgerWhere }) : 0,
    walletId ? prisma.mitraWalletLedger.groupBy({ by: ["type"], where: { walletId }, _sum: { amount: true } }) : [],
    prisma.mitraWithdrawal.findMany({
      where: withdrawalWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.withdrawalPage - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE
    }),
    prisma.mitraWithdrawal.count({ where: withdrawalWhere }),
    prisma.mitraWithdrawal.groupBy({ by: ["balanceReserved"], where: { mitraId: mitra.id, status: "PENDING" }, _sum: { amount: true } }),
    prisma.mitraWithdrawal.aggregate({ where: { mitraId: mitra.id, status: "PAID" }, _sum: { amount: true } })
  ]);

  const rawBalance = toNumber(mitra.wallet?.balance) || 0;
  const reservedPending = pendingGrouped.filter((r) => r.balanceReserved).reduce((s, r) => s + (toNumber(r._sum.amount) || 0), 0);
  const legacyPending = pendingGrouped.filter((r) => !r.balanceReserved).reduce((s, r) => s + (toNumber(r._sum.amount) || 0), 0);
  const available = Math.max(0, rawBalance - legacyPending);
  const monthStart = jakartaMonthStart();
  const [earningLedger, activeClaims, transfersUsedThisMonth] = await Promise.all([
    walletId
      ? prisma.mitraWalletLedger.findMany({ where: { walletId, type: "EARNING" }, select: { bookingId: true, type: true, amount: true, availableAt: true } })
      : [],
    prisma.claim.findMany({ where: { status: { in: ["OPEN", "APPEAL"] }, booking: { mitraId: mitra.id } }, select: { bookingId: true } }),
    prisma.mitraWithdrawal.count({ where: { mitraId: mitra.id, status: { in: ["PENDING", "PAID"] }, createdAt: { gte: monthStart } } })
  ]);
  const breakdown = computeWalletHoldBreakdown({
    balance: available,
    ledgerEntries: earningLedger,
    activeClaimBookingIds: new Set(activeClaims.map((c) => c.bookingId))
  });
  const totals = { EARNING: 0, WITHDRAWAL: 0, REFUND: 0, ADJUSTMENT: 0 };
  for (const row of ledgerGrouped) totals[row.type] = toNumber(row._sum.amount) || 0;

  res.json({
    mitra: {
      id: mitra.id,
      name: mitra.name,
      email: mitra.email,
      status: mitra.status,
      businessName: mitra.mitraProfile?.businessName || mitra.name,
      verificationStatus: mitra.mitraProfile?.verificationStatus || null,
      city: mitra.mitraProfile?.city || null,
      payoutAccount: mitra.payoutAccount
    },
    summary: {
      availableBalance: available,
      withdrawableBalance: breakdown.withdrawableBalance,
      heldBalance: breakdown.heldBalance,
      availablePoints: breakdown.totalPoints,
      withdrawablePoints: breakdown.withdrawablePoints,
      transfersUsedThisMonth,
      freeTransfersRemaining: Math.max(0, FREE_MONTHLY_TRANSFERS - transfersUsedThisMonth),
      reservedBalance: reservedPending + legacyPending,
      totalEarnings: totals.EARNING,
      totalWithdrawn: toNumber(paidGrouped._sum.amount) || 0,
      totals
    },
    transactions: ledgerRows.map((row) => ({ ...row, amount: toNumber(row.amount) })),
    transactionsTotal: ledgerTotal,
    withdrawals: withdrawals.map((row) => ({ ...row, amount: toNumber(row.amount), transferFee: toNumber(row.transferFee), netAmount: toNumber(row.netAmount) || toNumber(row.amount) })),
    withdrawalsTotal: withdrawalTotal,
    page: input.page,
    withdrawalPage: input.withdrawalPage,
    pageSize: ADMIN_PAGE_SIZE
  });
}));

router.get("/protection-fund", asyncHandler(async (req, res) => {
  const input = z.object({
    type: z.enum(["CONTRIBUTION", "COMPENSATION", "ADJUSTMENT"]).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1)
  }).parse(req.query);

  const where = input.type ? { type: input.type } : {};
  const monthStart = jakartaMonthStart();
  const prevMonthStart = jakartaMonthStart(new Date(monthStart.getTime() - 24 * 60 * 60 * 1000));
  const [policy, rows, total, grouped, recentComps] = await Promise.all([
    prisma.protectionFundPolicy.upsert({
      where: { key: "default" },
      update: {},
      create: {
        key: "default",
        isEnabled: true,
        contributionRate: 0,
        contributionPerOrder: 1000,
        maxCompensation: 500000,
        notes: "Proteksi Dasar gratis per pesanan (Proposal Week 14): iuran Rp1.000/pesanan dari porsi perusahaan, batas ganti rugi Rp500.000/kejadian."
      }
    }),
    prisma.protectionFundLedger.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      include: {
        booking: { select: { id: true, code: true, status: true, service: { select: { title: true } } } },
        claim: { select: { id: true, code: true, type: true, status: true } },
        actor: { select: { id: true, name: true, role: true } }
      }
    }),
    prisma.protectionFundLedger.count({ where }),
    prisma.protectionFundLedger.groupBy({ by: ["type"], _sum: { amount: true } }),
    prisma.protectionFundLedger.findMany({
      where: { type: "COMPENSATION", createdAt: { gte: prevMonthStart } },
      select: { amount: true, createdAt: true }
    })
  ]);

  const totals = { CONTRIBUTION: 0, COMPENSATION: 0, ADJUSTMENT: 0 };
  for (const row of grouped) totals[row.type] = toNumber(row._sum.amount) || 0;
  const balance = totals.CONTRIBUTION + totals.COMPENSATION + totals.ADJUSTMENT;
  const currentMonthClaims = Math.abs(recentComps.filter((e) => e.createdAt >= monthStart).reduce((s, e) => s + toNumber(e.amount), 0));
  const previousMonthClaims = Math.abs(recentComps.filter((e) => e.createdAt < monthStart).reduce((s, e) => s + toNumber(e.amount), 0));
  const monthlyOverLimitAlert = currentMonthClaims > 500000 && previousMonthClaims > 500000;

  res.json({
    policy: {
      ...policy,
      contributionRate: toNumber(policy.contributionRate),
      contributionPerOrder: toNumber(policy.contributionPerOrder),
      maxCompensation: toNumber(policy.maxCompensation)
    },
    balance,
    totals,
    monthlyStats: {
      currentMonthClaims,
      previousMonthClaims,
      alertThreshold: 500000,
      monthlyOverLimitAlert
    },
    ledger: rows.map((row) => ({ ...row, amount: toNumber(row.amount) })),
    total,
    page: input.page,
    pageSize: ADMIN_PAGE_SIZE
  });
}));

router.patch("/protection-fund/policy", asyncHandler(async (req, res) => {
  const input = z.object({
    isEnabled: z.boolean().optional(),
    contributionPerOrder: z.coerce.number().min(0).max(500000).optional(),
    maxCompensation: z.coerce.number().min(0).max(50000000).optional(),
    notes: z.string().trim().max(500).optional()
  }).parse(req.body || {});
  const updated = await prisma.protectionFundPolicy.upsert({
    where: { key: "default" },
    create: {
      key: "default",
      isEnabled: input.isEnabled ?? true,
      contributionPerOrder: input.contributionPerOrder ?? 1000,
      maxCompensation: input.maxCompensation ?? 500000,
      notes: input.notes ?? null
    },
    update: input
  });
  await writeAudit({ actorId: req.user.id, action: "PROTECTION_POLICY_UPDATED", entityType: "ProtectionFundPolicy", entityId: updated.id });
  res.json({
    policy: {
      ...updated,
      contributionRate: toNumber(updated.contributionRate),
      contributionPerOrder: toNumber(updated.contributionPerOrder),
      maxCompensation: toNumber(updated.maxCompensation)
    },
    message: "Kebijakan Dana Proteksi diperbarui."
  });
}));

router.post("/protection-fund/adjust", asyncHandler(async (req, res) => {
  const input = z.object({
    type: z.enum(["ADJUSTMENT", "COMPENSATION"]),
    amount: z.coerce.number().refine((v) => v !== 0 && Math.abs(v) <= 50000000, "Nominal tidak valid."),
    claimId: z.uuid().optional().nullable(),
    bookingId: z.uuid().optional().nullable(),
    description: z.string().trim().min(5).max(300)
  }).parse(req.body || {});
  const signedAmount = input.type === "COMPENSATION" ? -Math.abs(input.amount) : input.amount;
  if (input.type === "COMPENSATION" && Math.abs(signedAmount) > 500000) {
    return res.status(400).json({ message: "Batas kompensasi Proteksi Dasar maksimal Rp500.000 per kejadian." });
  }
  const entry = await prisma.protectionFundLedger.create({
    data: {
      type: input.type,
      amount: signedAmount,
      claimId: input.claimId || null,
      bookingId: input.bookingId || null,
      actorId: req.user.id,
      description: input.description
    }
  });
  await writeAudit({ actorId: req.user.id, action: `PROTECTION_${input.type}`, entityType: "ProtectionFundLedger", entityId: entry.id, details: `${signedAmount}` });
  res.status(201).json({ entry: { ...entry, amount: toNumber(entry.amount) }, message: "Mutasi Dana Proteksi berhasil dicatat." });
}));

router.get("/withdrawals", asyncHandler(async (req, res) => {
  const withdrawals = await prisma.mitraWithdrawal.findMany({
    include: { mitra: { select: { id: true, name: true, email: true, mitraProfile: true, payoutAccount: true } }, wallet: true },
    orderBy: { createdAt: "desc" },
    take: 200
  });
  res.json({
    withdrawals: withdrawals.map((item) => ({
      ...item,
      amount: toNumber(item.amount),
      transferFee: toNumber(item.transferFee),
      netAmount: toNumber(item.netAmount) || toNumber(item.amount),
      wallet: { ...item.wallet, balance: toNumber(item.wallet.balance) }
    }))
  });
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
        customerLat: true,
        customerLng: true,
        customerArea: true,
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
    const offerExpiresAt = new Date(Date.now() + 10 * 60000);
    const newOffer = existingOffer
      ? await tx.bookingOffer.update({
          where: { id: existingOffer.id },
          data: { status: "PENDING", createdAt: new Date(), respondedAt: null, expiresAt: offerExpiresAt }
        })
      : await tx.bookingOffer.create({
          data: { bookingId: booking.id, mitraId: mitra.id, expiresAt: offerExpiresAt }
        });
    await tx.booking.update({
      where: { id: booking.id },
      data: { matchingStatus: "OFFERS_SENT", matchingNextOfferAt: offerExpiresAt, matchingStoppedReason: null }
    });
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
