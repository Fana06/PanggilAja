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

const router = Router();
const documentTypes = ["IDENTITY", "BUSINESS", "CERTIFICATE", "PORTFOLIO", "OTHER"];
const documentFields = { id: true, documentType: true, originalName: true, mimeType: true, size: true, createdAt: true };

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
    const input = z.object({ documentType: z.enum(documentTypes) }).parse(req.body);
    if (!await validateFileSignature(req.file)) {
      return res.status(400).json({ message: "Isi file tidak sesuai dengan format yang dipilih." });
    }
    const profile = await prisma.mitraProfile.findUnique({ where: { userId: req.user.id } });
    if (!profile) return res.status(404).json({ message: "Data verifikasi Mitra tidak ditemukan." });
    if (!["PENDING", "REJECTED"].includes(profile.verificationStatus) || !["PENDING", "REJECTED"].includes(req.user.status)) {
      return res.status(409).json({ message: "Dokumen tidak dapat diubah setelah keputusan verifikasi." });
    }
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    const document = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "mitra_profiles" WHERE "id" = ${profile.id}::uuid FOR UPDATE`;
      const currentCount = await tx.mitraVerificationDocument.count({ where: { mitraProfileId: profile.id } });
      if (currentCount >= 10) {
        const error = new Error("Maksimal 10 dokumen verifikasi dapat disimpan.");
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
            title: "Dokumen verifikasi diunggah",
            message: `${req.user.name} mengunggah dokumen ${input.documentType.toLowerCase()} untuk verifikasi.`
          }))
        });
      }
      return created;
    });
    persisted = true;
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
  const document = await prisma.mitraVerificationDocument.findFirst({
    where: { id: req.params.id, mitraProfile: { userId: req.user.id } },
    include: { mitraProfile: { select: { verificationStatus: true } } }
  });
  if (!document) return res.status(404).json({ message: "Dokumen tidak ditemukan." });
  if (!["PENDING", "REJECTED"].includes(document.mitraProfile.verificationStatus)) {
    return res.status(409).json({ message: "Dokumen tidak dapat dihapus setelah keputusan verifikasi." });
  }
  await prisma.mitraVerificationDocument.delete({ where: { id: document.id } });
  try {
    await removeStoredFile(document.storageKey);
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
  if (profile.verificationStatus !== "REJECTED" || req.user.status !== "REJECTED") {
    return res.status(409).json({ message: "Hanya pendaftaran yang ditolak yang dapat diajukan ulang." });
  }
  const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  await prisma.$transaction(async (tx) => {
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
  });
  res.json({ message: "Pendaftaran berhasil diajukan ulang. Alasan dan catatan sebelumnya tetap dapat dilihat hingga keputusan berikutnya." });
}));

export default router;
