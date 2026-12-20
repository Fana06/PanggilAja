import { Router } from "express";
import { createReadStream } from "node:fs";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { asyncHandler } from "../utils/http.js";
import {
  removeStoredFile,
  removeUploadedFiles,
  safeOriginalName,
  storagePath,
  uploadVerificationDocument,
  validateFileSignature
} from "../utils/fileStorage.js";
import {
  missingRequiredVerificationDocuments,
  REQUIRED_VERIFICATION_DOCUMENT_TYPES
} from "../utils/mitraRequirements.js";
import { requireUuidParams } from "../utils/params.js";

const router = Router();
requireUuidParams(router, { id: "ID dokumen tidak valid." });
const documentFields = { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true };
const maxStoredDocuments = 15;

router.use(authenticate, authorize("MITRA", "ADMIN"));

router.get("/", asyncHandler(async (req, res) => {
  if (req.user.role !== "MITRA") return res.status(403).json({ message: "Halaman verifikasi hanya tersedia untuk Mitra." });
  const profile = await prisma.mitraProfile.findUnique({
    where: { userId: req.user.id },
    include: {
      user: { select: { name: true, status: true, createdAt: true } },
      documents: { select: documentFields, orderBy: { createdAt: "desc" } },
      verificationEvents: {
        select: { status: true, rejectionReason: true, missingRequirements: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 10
      }
    }
  });
  if (!profile) return res.status(404).json({ message: "Data verifikasi Mitra tidak ditemukan." });
  res.json({
    verification: {
      id: profile.id,
      businessName: profile.businessName,
      businessType: profile.businessType,
      description: profile.description,
      phone: profile.phone,
      address: profile.address,
      city: profile.city,
      serviceArea: profile.serviceArea,
      status: profile.verificationStatus,
      userStatus: profile.user.status,
      rejectionReason: profile.rejectionReason,
      missingRequirements: profile.missingRequirements,
      submittedAt: profile.createdAt,
      user: profile.user,
      documents: profile.documents.map((document) => ({
        ...document,
        url: `/api/v1/mitra/verification/documents/${document.id}/file`
      })),
      history: profile.verificationEvents
    }
  });
}));

router.post("/documents", (req, res, next) => uploadVerificationDocument(req, res, (error) => {
  if (error) return next(error);
  next();
}), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(400).json({ message: "Pilih dokumen sebelum mengunggah." });
  let persisted = false;
  try {
    const input = z.object({ documentType: z.enum(REQUIRED_VERIFICATION_DOCUMENT_TYPES) }).parse(req.body);
    if (!await validateFileSignature(req.file)) {
      return res.status(400).json({ message: "Isi file tidak sesuai dengan format yang dipilih." });
    }
    const profile = await prisma.mitraProfile.findUnique({ where: { userId: req.user.id } });
    if (!profile) return res.status(404).json({ message: "Data verifikasi Mitra tidak ditemukan." });
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    let replacedStorageKeys = [];
    const document = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "mitra_profiles" WHERE "id" = ${profile.id}::uuid FOR UPDATE`;
      const currentProfile = await tx.mitraProfile.findUnique({
        where: { id: profile.id },
        include: { user: { select: { status: true } } }
      });
      if (!currentProfile) {
        const error = new Error("Data verifikasi Mitra tidak ditemukan.");
        error.status = 404;
        throw error;
      }
      if (currentProfile.businessType !== "CLEANING") {
        const error = new Error("Jenis usaha ini belum tersedia untuk verifikasi.");
        error.status = 409;
        throw error;
      }
      if (!["PENDING", "REJECTED"].includes(currentProfile.verificationStatus)
        || !["PENDING", "REJECTED"].includes(currentProfile.user.status)) {
        const error = new Error("Dokumen tidak dapat diubah setelah keputusan verifikasi.");
        error.status = 409;
        throw error;
      }
      const previousDocuments = await tx.mitraVerificationDocument.findMany({
        where: { mitraProfileId: profile.id, documentType: input.documentType },
        select: { id: true, storageKey: true }
      });
      await tx.mitraVerificationDocument.deleteMany({
        where: { mitraProfileId: profile.id, documentType: input.documentType }
      });
      const currentCount = await tx.mitraVerificationDocument.count({ where: { mitraProfileId: profile.id } });
      if (currentCount >= maxStoredDocuments) {
        const error = new Error("Batas penyimpanan dokumen terlampaui. Hubungi administrator.");
        error.status = 409;
        throw error;
      }
      const created = await tx.mitraVerificationDocument.create({
        data: {
          mitraProfileId: profile.id,
          documentType: input.documentType,
          originalName: safeOriginalName(req.file.originalname),
          storageKey: req.file.filename,
          mimeType: req.file.mimetype,
          size: req.file.size
        },
        select: documentFields
      });
      if (admins.length) {
        await tx.notification.createMany({
          data: admins.map((admin) => ({
            userId: admin.id,
            title: "Dokumen verifikasi diperbarui",
            message: `${req.user.name} memperbarui dokumen wajib untuk verifikasi.`
          }))
        });
      }
      replacedStorageKeys = previousDocuments.map(({ storageKey }) => storageKey);
      return created;
    });
    persisted = true;
    try {
      await Promise.all(replacedStorageKeys.map((storageKey) => removeStoredFile(storageKey)));
    } catch (error) {
      console.error("File versi dokumen sebelumnya gagal dibersihkan:", error.message);
      return res.status(500).json({ message: "Dokumen baru tersimpan, tetapi file versi sebelumnya gagal dibersihkan. Hubungi administrator." });
    }
    res.status(201).json({
      document: { ...document, url: `/api/v1/mitra/verification/documents/${document.id}/file` },
      message: "Dokumen berhasil diunggah."
    });
  } finally {
    if (!persisted) await removeUploadedFiles([req.file]);
  }
}));

router.get("/documents/:id/file", asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(404).json({ message: "Dokumen tidak ditemukan." });
  const document = await prisma.mitraVerificationDocument.findUnique({
    where: { id: req.params.id },
    include: { mitraProfile: { select: { userId: true } } }
  });
  if (!document) return res.status(404).json({ message: "Dokumen tidak ditemukan." });
  if (req.user.role === "MITRA" && document.mitraProfile.userId !== req.user.id) {
    return res.status(403).json({ message: "Anda tidak memiliki akses ke dokumen ini." });
  }
  const filePath = storagePath(document.storageKey);
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Content-Disposition": `${req.query.download === "1" ? "attachment" : "inline"}; filename="${encodeURIComponent(document.originalName)}"`,
    "X-Content-Type-Options": "nosniff"
  });
  res.type(document.mimeType);
  createReadStream(filePath).on("error", (error) => {
    if (!res.headersSent) res.status(error.code === "ENOENT" ? 404 : 500).json({ message: "File dokumen tidak dapat dibaca." });
    else res.destroy(error);
  }).pipe(res);
}));

router.delete("/documents/:id", asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(404).json({ message: "Dokumen tidak ditemukan." });
  const foundDocument = await prisma.mitraVerificationDocument.findFirst({
    where: { id: req.params.id, mitraProfile: { userId: req.user.id } },
    select: { id: true, mitraProfileId: true }
  });
  if (!foundDocument) return res.status(404).json({ message: "Dokumen tidak ditemukan." });
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "mitra_profiles" WHERE "id" = ${foundDocument.mitraProfileId}::uuid FOR UPDATE`;
    const document = await tx.mitraVerificationDocument.findFirst({
      where: { id: req.params.id, mitraProfile: { userId: req.user.id } },
      include: { mitraProfile: { select: { verificationStatus: true, user: { select: { status: true } } } } }
    });
    if (!document) return { error: "NOT_FOUND" };
    if (!["PENDING", "REJECTED"].includes(document.mitraProfile.verificationStatus)
      || !["PENDING", "REJECTED"].includes(document.mitraProfile.user.status)) {
      return { error: "LOCKED" };
    }
    await tx.mitraVerificationDocument.delete({ where: { id: document.id } });
    return { document };
  });
  if (result.error === "NOT_FOUND") return res.status(404).json({ message: "Dokumen tidak ditemukan." });
  if (result.error === "LOCKED") return res.status(409).json({ message: "Dokumen tidak dapat dihapus setelah keputusan verifikasi." });
  try {
    await removeStoredFile(result.document.storageKey);
  } catch (error) {
    console.error("File dokumen terhapus dari metadata tetapi gagal dibersihkan:", error.message);
    return res.status(500).json({ message: "Dokumen dihapus, tetapi file lama gagal dibersihkan. Hubungi administrator." });
  }
  res.json({ message: "Dokumen berhasil dihapus." });
}));

router.post("/resubmit", asyncHandler(async (req, res) => {
  if (req.user.role !== "MITRA") return res.status(403).json({ message: "Hanya Mitra yang dapat mengajukan ulang verifikasi." });
  const profile = await prisma.mitraProfile.findUnique({ where: { userId: req.user.id } });
  if (!profile) return res.status(404).json({ message: "Data verifikasi Mitra tidak ditemukan." });
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "mitra_profiles" WHERE "id" = ${profile.id}::uuid FOR UPDATE`;
    const currentProfile = await tx.mitraProfile.findUnique({
      where: { id: profile.id },
      include: { user: { select: { status: true } } }
    });
    if (!currentProfile || currentProfile.verificationStatus !== "REJECTED" || currentProfile.user.status !== "REJECTED") {
      return { error: "INVALID_STATUS" };
    }
    if (currentProfile.businessType !== "CLEANING") return { error: "UNSUPPORTED_BUSINESS" };
    const documents = await tx.mitraVerificationDocument.findMany({
      where: {
        mitraProfileId: profile.id,
        documentType: { in: REQUIRED_VERIFICATION_DOCUMENT_TYPES }
      },
      select: { documentType: true }
    });
    const missingDocuments = missingRequiredVerificationDocuments(documents);
    if (missingDocuments.length) return { missingDocuments };

    await tx.mitraProfile.update({ where: { id: profile.id }, data: { verificationStatus: "PENDING" } });
    await tx.user.update({ where: { id: req.user.id }, data: { status: "PENDING" } });
    await tx.mitraVerificationEvent.create({ data: { mitraProfileId: profile.id, status: "PENDING" } });
    if (admins.length) {
      await tx.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          title: "Pengajuan ulang Mitra",
          message: `${req.user.name} mengajukan ulang verifikasi pendaftaran Mitra.`
        }))
      });
    }
    return { submitted: true };
  });
  if (result.error === "INVALID_STATUS") return res.status(409).json({ message: "Hanya pendaftaran yang ditolak yang dapat diajukan ulang." });
  if (result.error === "UNSUPPORTED_BUSINESS") return res.status(409).json({ message: "Jenis usaha ini belum tersedia untuk verifikasi." });
  if (result.missingDocuments) {
    const missingLabels = result.missingDocuments.map(({ label }) => label);
    return res.status(409).json({
      message: `Lengkapi dokumen wajib berikut sebelum mengajukan ulang: ${missingLabels.join(", ")}.`,
      missingDocuments: result.missingDocuments
    });
  }
  res.json({ message: "Pendaftaran berhasil diajukan ulang. Alasan dan catatan sebelumnya tetap dapat dilihat hingga keputusan berikutnya." });
}));

export default router;
