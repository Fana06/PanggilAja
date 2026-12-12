import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { writeAudit } from "../utils/audit.js";
import { cleaningTitleKeywords, isCleaningServiceTitle } from "../utils/cleaningScope.js";

const router = Router();

const serviceTitle = z.string().trim().min(4).max(100).refine(
  isCleaningServiceTitle,
  "Nama layanan harus menyebutkan pekerjaan kebersihan, misalnya deep cleaning atau cuci sofa."
);
const serviceFields = {
  title: serviceTitle,
  description: z.string().trim().min(10).max(1200),
  categoryId: z.uuid().optional(),
  price: z.coerce.number().positive().max(100000000),
  estimatedMinutes: z.coerce.number().int().min(15).max(1440),
  serviceArea: z.string().trim().min(2).max(160)
};
const serviceInput = z.object(serviceFields);
const servicePatchInput = z.object({
  ...serviceFields,
  title: serviceTitle.optional(),
  description: serviceFields.description.optional(),
  categoryId: serviceFields.categoryId,
  price: serviceFields.price.optional(),
  estimatedMinutes: serviceFields.estimatedMinutes.optional(),
  serviceArea: serviceFields.serviceArea.optional()
}).partial();
const cleaningTitleConditions = cleaningTitleKeywords.map((keyword) => ({
  title: { contains: keyword, mode: "insensitive" }
}));

const serviceInclude = {
  category: true,
  mitra: {
    select: {
      id: true,
      name: true,
      status: true,
      mitraProfile: { select: { businessName: true, city: true, serviceArea: true, verificationStatus: true } }
    }
  }
};

function serializeService(service) {
  return {
    ...service,
    price: toNumber(service.price),
    mitraName: service.mitra?.mitraProfile?.businessName || service.mitra?.name,
    mitraCity: service.mitra?.mitraProfile?.city || null
  };
}

router.get("/categories", asyncHandler(async (req, res) => {
  const category = await prisma.serviceCategory.findUnique({ where: { slug: "kebersihan" } });
  res.json({ categories: category ? [category] : [] });
}));

router.get("/", asyncHandler(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      mitra: { is: { status: "ACTIVE" } },
      category: { is: { slug: "kebersihan" } },
      AND: [{ OR: cleaningTitleConditions }],
      ...(categoryId ? { categoryId } : {}),
      ...(q ? { OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { mitra: { is: { mitraProfile: { is: { businessName: { contains: q, mode: "insensitive" } } } } } }
      ] } : {})
    },
    include: serviceInclude,
    orderBy: { createdAt: "desc" },
    take: 100
  });
  res.json({ services: services.map(serializeService) });
}));

router.get("/mine", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const services = await prisma.service.findMany({
    where: { mitraId: req.user.id, OR: cleaningTitleConditions },
    include: serviceInclude,
    orderBy: { createdAt: "desc" }
  });
  res.json({ services: services.map(serializeService) });
}));

router.post("/", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = serviceInput.parse(req.body);
  const category = await prisma.serviceCategory.findUnique({ where: { slug: "kebersihan" } });
  if (!category) return res.status(503).json({ message: "Kategori inti Kebersihan belum siap. Terapkan migration bisnis terlebih dahulu." });
  if (input.categoryId && input.categoryId !== category.id) {
    return res.status(400).json({ message: "PanggilAja hanya menyediakan kategori Kebersihan." });
  }

  const service = await prisma.service.create({
    data: { ...input, categoryId: category.id, mitraId: req.user.id },
    include: serviceInclude
  });
  await writeAudit({ actorId: req.user.id, action: "SERVICE_CREATED", entityType: "Service", entityId: service.id, details: service.title });
  res.status(201).json({ service: serializeService(service), message: "Layanan berhasil ditambahkan." });
}));

router.patch("/:id", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = servicePatchInput.parse(req.body);
  const existing = await prisma.service.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!existing) return res.status(404).json({ message: "Layanan tidak ditemukan." });
  const category = await prisma.serviceCategory.findUnique({ where: { slug: "kebersihan" } });
  if (!category) return res.status(503).json({ message: "Kategori inti Kebersihan belum siap. Terapkan migration bisnis terlebih dahulu." });
  if (input.categoryId && input.categoryId !== category.id) {
    return res.status(400).json({ message: "PanggilAja hanya menyediakan kategori Kebersihan." });
  }
  const service = await prisma.service.update({
    where: { id: existing.id },
    data: { ...input, categoryId: category.id },
    include: serviceInclude
  });
  await writeAudit({ actorId: req.user.id, action: "SERVICE_UPDATED", entityType: "Service", entityId: service.id, details: service.title });
  res.json({ service: serializeService(service), message: "Layanan berhasil diperbarui." });
}));

router.delete("/:id", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const existing = await prisma.service.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!existing) return res.status(404).json({ message: "Layanan tidak ditemukan." });
  await prisma.service.update({ where: { id: existing.id }, data: { isActive: false } });
  await writeAudit({ actorId: req.user.id, action: "SERVICE_DEACTIVATED", entityType: "Service", entityId: existing.id, details: existing.title });
  res.json({ message: "Layanan berhasil dinonaktifkan." });
}));

export default router;
