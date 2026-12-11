import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { writeAudit } from "../utils/audit.js";

const router = Router();

const serviceInput = z.object({
  title: z.string().trim().min(4).max(100),
  description: z.string().trim().min(10).max(1200),
  categoryId: z.uuid(),
  price: z.coerce.number().positive().max(100000000),
  estimatedMinutes: z.coerce.number().int().min(15).max(1440),
  serviceArea: z.string().trim().max(160).optional().nullable()
});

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
  const categories = await prisma.serviceCategory.findMany({ orderBy: { name: "asc" } });
  res.json({ categories });
}));

router.get("/", asyncHandler(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const categoryId = typeof req.query.categoryId === "string" ? req.query.categoryId : undefined;
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      mitra: { is: { status: "ACTIVE" } },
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
    where: { mitraId: req.user.id },
    include: serviceInclude,
    orderBy: { createdAt: "desc" }
  });
  res.json({ services: services.map(serializeService) });
}));

router.post("/", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = serviceInput.parse(req.body);
  const category = await prisma.serviceCategory.findUnique({ where: { id: input.categoryId } });
  if (!category) return res.status(400).json({ message: "Kategori layanan tidak ditemukan." });

  const service = await prisma.service.create({
    data: { ...input, price: input.price, mitraId: req.user.id },
    include: serviceInclude
  });
  await writeAudit({ actorId: req.user.id, action: "SERVICE_CREATED", entityType: "Service", entityId: service.id, details: service.title });
  res.status(201).json({ service: serializeService(service), message: "Layanan berhasil ditambahkan." });
}));

router.patch("/:id", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = serviceInput.partial().parse(req.body);
  const existing = await prisma.service.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!existing) return res.status(404).json({ message: "Layanan tidak ditemukan." });
  if (input.categoryId) {
    const category = await prisma.serviceCategory.findUnique({ where: { id: input.categoryId } });
    if (!category) return res.status(400).json({ message: "Kategori layanan tidak ditemukan." });
  }
  const service = await prisma.service.update({
    where: { id: existing.id },
    data: input,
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
