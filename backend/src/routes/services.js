import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { writeAudit } from "../utils/audit.js";
import { calculateBaseTariff, roundTransportationFee } from "../utils/pricing.js";
import { cleaningTitleKeywords } from "../utils/cleaningScope.js";
import { serviceInput, serviceUpdateInput } from "../utils/serviceValidation.js";
import { requireUuidParams } from "../utils/params.js";
import { provisionDefaultAddons } from "../utils/defaultAddons.js";
import { UMY_AREA_PRESETS } from "../utils/geography.js";

const router = Router();
requireUuidParams(router, { id: "ID layanan, kategori, atau add-on tidak valid." });

export { calculateBaseTariff, roundTransportationFee };
const cleaningServiceFilter = () => ({
  category: { is: { isActive: true } },
  OR: cleaningTitleKeywords.map((keyword) => ({
    title: { contains: keyword, mode: "insensitive" }
  }))
});

const categorySchema = z.object({
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(60),
  slug: z.string().trim().min(2).max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug hanya boleh huruf kecil, angka, dan tanda hubung."),
  icon: z.string().trim().min(1).max(16).default("✦"),
  isActive: z.boolean().optional().default(true)
});

const decimalNumber = z.coerce.number().min(0).max(100000000);

async function getCleaningCategory() {
  return prisma.serviceCategory.upsert({
    where: { slug: "kebersihan" },
    update: { name: "Kebersihan" },
    create: { name: "Kebersihan", slug: "kebersihan", icon: "✦" }
  });
}

function serializeService(service) {
  return {
    ...service,
    basePrice: toNumber(service.basePrice),
    areaRate: toNumber(service.areaRate),
    roundingIncrement: toNumber(service.roundingIncrement),
    price: toNumber(service.price)
  };
}

router.get("/categories", asyncHandler(async (req, res) => {
  const categories = await prisma.serviceCategory.findMany({
    where: { isActive: true },
    orderBy: { name: "asc" }
  });
  res.json({ categories });
}));

router.get("/categories/admin", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const categories = await prisma.serviceCategory.findMany({
    include: { _count: { select: { services: true } } },
    orderBy: { createdAt: "asc" }
  });
  res.json({ categories });
}));

router.post("/categories", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = categorySchema.parse(req.body);
  const duplicate = await prisma.serviceCategory.findFirst({
    where: { OR: [{ name: { equals: input.name, mode: "insensitive" } }, { slug: input.slug }] }
  });
  if (duplicate) return res.status(409).json({ message: "Nama atau slug kategori sudah digunakan." });
  const category = await prisma.serviceCategory.create({
    data: input,
    include: { _count: { select: { services: true } } }
  });
  await writeAudit({ actorId: req.user.id, action: "CATEGORY_CREATED", entityType: "ServiceCategory", entityId: category.id, details: category.name });
  res.status(201).json({ category, message: "Kategori layanan berhasil ditambahkan." });
}));

router.patch("/categories/:id", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = categorySchema.partial().refine((data) => Object.keys(data).length > 0, "Tambahkan perubahan kategori.").parse(req.body);
  const existing = await prisma.serviceCategory.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: "Kategori tidak ditemukan." });
  if (input.name || input.slug) {
    const duplicate = await prisma.serviceCategory.findFirst({
      where: {
        id: { not: existing.id },
        OR: [
          ...(input.name ? [{ name: { equals: input.name, mode: "insensitive" } }] : []),
          ...(input.slug ? [{ slug: input.slug }] : [])
        ]
      }
    });
    if (duplicate) return res.status(409).json({ message: "Nama atau slug kategori sudah digunakan." });
  }
  const category = await prisma.serviceCategory.update({
    where: { id: existing.id },
    data: input,
    include: { _count: { select: { services: true } } }
  });
  await writeAudit({ actorId: req.user.id, action: "CATEGORY_UPDATED", entityType: "ServiceCategory", entityId: category.id, details: category.name });
  res.json({ category, message: "Kategori layanan berhasil diperbarui." });
}));

router.delete("/categories/:id", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const existing = await prisma.serviceCategory.findUnique({
    where: { id: req.params.id },
    include: { _count: { select: { services: true } } }
  });
  if (!existing) return res.status(404).json({ message: "Kategori tidak ditemukan." });
  if (existing._count.services > 0) {
    return res.status(409).json({ message: "Kategori masih digunakan oleh layanan aktif/lama. Nonaktifkan kategori alih-alih menghapusnya." });
  }
  await prisma.serviceCategory.delete({ where: { id: existing.id } });
  await writeAudit({ actorId: req.user.id, action: "CATEGORY_DELETED", entityType: "ServiceCategory", entityId: existing.id, details: existing.name });
  res.json({ message: "Kategori berhasil dihapus." });
}));

router.get("/", asyncHandler(async (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const services = await prisma.service.findMany({
    where: {
      isActive: true,
      ...cleaningServiceFilter(),
      ...(q ? {
        AND: [{
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } }
          ]
        }]
      } : {})
    },
    include: { category: true },
    orderBy: { createdAt: "desc" },
    take: 20
  });
  const addons = await prisma.serviceAddon.findMany({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
  res.json({
    services: services.map(serializeService),
    addons: addons.map((addon) => ({
      ...addon,
      unitPrice: toNumber(addon.unitPrice),
      additionalPrice: toNumber(addon.additionalPrice)
    }))
  });
}));

router.get("/admin", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const [services, addons, categories] = await Promise.all([
    prisma.service.findMany({
      where: {
        OR: cleaningTitleKeywords.map((keyword) => ({ title: { contains: keyword, mode: "insensitive" } }))
      },
      include: { category: true },
      orderBy: { createdAt: "desc" }
    }),
    prisma.serviceAddon.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.serviceCategory.findMany({
      include: { _count: { select: { services: true } } },
      orderBy: { createdAt: "asc" }
    })
  ]);
  res.json({
    services: services.map(serializeService),
    addons: addons.map((addon) => ({ ...addon, unitPrice: toNumber(addon.unitPrice), additionalPrice: toNumber(addon.additionalPrice) })),
    categories
  });
}));

router.get("/areas", (req, res) => {
  res.json({ areas: UMY_AREA_PRESETS });
});

router.post("/addons/provision-defaults", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const forceSync = Boolean(req.body?.forceSync);
  const result = await provisionDefaultAddons(prisma, { actorId: req.user.id, forceSync });
  const changed = result.created.length + (result.updated?.length || 0);
  res.json({
    ...result,
    message: changed
      ? `Berhasil menyinkronkan ${result.created.length} add-on baru dan memperbarui ${result.updated?.length || 0} add-on sesuai ketentuan Proposal.`
      : "Semua add-on standar beserta ketentuannya sudah sinkron di katalog."
  });
}));

router.patch("/addons/:id", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID add-on tidak valid." });
  const input = z.object({
    name: z.string().trim().min(3).max(100).optional(),
    description: z.string().trim().min(5).max(1200).optional(),
    isActive: z.boolean().optional(),
    unitQuantity: z.coerce.number().int().min(1).max(1000).optional(),
    unitPrice: decimalNumber.optional(),
    additionalQuantity: z.coerce.number().int().min(0).max(1000).optional(),
    additionalPrice: decimalNumber.optional(),
    conditions: z.array(z.string().trim().min(2).max(200)).max(20).optional()
  }).parse(req.body);
  const existing = await prisma.serviceAddon.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: "Konfigurasi add-on tidak ditemukan." });
  const addon = await prisma.serviceAddon.update({ where: { id: existing.id }, data: input });
  await writeAudit({ actorId: req.user.id, action: "ADDON_UPDATED", entityType: "ServiceAddon", entityId: addon.id });
  res.json({ addon: { ...addon, unitPrice: toNumber(addon.unitPrice), additionalPrice: toNumber(addon.additionalPrice) }, message: "Konfigurasi add-on berhasil diperbarui." });
}));

router.delete("/addons/:id", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID add-on tidak valid." });
  const existing = await prisma.serviceAddon.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ message: "Konfigurasi add-on tidak ditemukan." });
  await prisma.serviceAddon.delete({ where: { id: existing.id } });
  await writeAudit({ actorId: req.user.id, action: "ADDON_DELETED", entityType: "ServiceAddon", entityId: existing.id });
  res.json({ message: "Add-on berhasil dihapus dari katalog. Rincian pada booking lama tetap tersimpan." });
}));

router.post("/addons", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    key: z.string().trim().min(2).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
    name: z.string().trim().min(3).max(100),
    description: z.string().trim().min(5).max(1200),
    isActive: z.boolean().optional(),
    unitQuantity: z.coerce.number().int().min(1).max(1000).default(1),
    unitPrice: decimalNumber,
    additionalQuantity: z.coerce.number().int().min(0).max(1000).default(0),
    additionalPrice: decimalNumber.default(0),
    conditions: z.array(z.string().trim().min(2).max(200)).max(20).default([])
  }).parse(req.body);
  if (await prisma.serviceAddon.findUnique({ where: { key: input.key } })) {
    return res.status(409).json({ message: "Kunci add-on sudah digunakan." });
  }
  const addon = await prisma.serviceAddon.create({ data: input });
  await writeAudit({ actorId: req.user.id, action: "ADDON_CREATED", entityType: "ServiceAddon", entityId: addon.id });
  res.status(201).json({
    addon: { ...addon, unitPrice: toNumber(addon.unitPrice), additionalPrice: toNumber(addon.additionalPrice) },
    message: "Add-on berhasil dibuat."
  });
}));

router.post("/", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = serviceInput.parse(req.body);
  const category = input.categoryId
    ? await prisma.serviceCategory.findUnique({ where: { id: input.categoryId } })
    : await getCleaningCategory();
  if (!category) return res.status(404).json({ message: "Kategori layanan tidak ditemukan." });
  const basePrice = input.basePrice ?? 12500;
  const areaRate = input.areaRate ?? 2500;
  const roundingIncrement = input.roundingIncrement ?? 500;
  const service = await prisma.service.create({
    data: {
      title: input.title,
      description: input.description,
      scope: input.scope,
      checklist: input.checklist,
      basePrice,
      areaRate,
      roundingIncrement,
      price: basePrice,
      estimatedMinutes: input.estimatedMinutes ?? 60,
      isActive: input.isActive ?? true,
      categoryId: category.id
    },
    include: { category: true }
  });
  await writeAudit({ actorId: req.user.id, action: "SERVICE_CREATED", entityType: "Service", entityId: service.id, details: service.title });
  res.status(201).json({ service: serializeService(service), message: "Konfigurasi layanan berhasil dibuat." });
}));

router.patch("/:id", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID layanan tidak valid." });
  const input = serviceUpdateInput.parse(req.body);
  const existing = await prisma.service.findFirst({
    where: {
      id: req.params.id,
      OR: cleaningTitleKeywords.map((keyword) => ({ title: { contains: keyword, mode: "insensitive" } }))
    }
  });
  if (!existing) return res.status(404).json({ message: "Konfigurasi layanan tidak ditemukan." });
  if (input.categoryId) {
    const category = await prisma.serviceCategory.findUnique({ where: { id: input.categoryId } });
    if (!category) return res.status(404).json({ message: "Kategori layanan tidak ditemukan." });
  }
  const basePrice = input.basePrice ?? toNumber(existing.basePrice);
  const areaRate = input.areaRate ?? toNumber(existing.areaRate);
  const roundingIncrement = input.roundingIncrement ?? toNumber(existing.roundingIncrement);
  const service = await prisma.service.update({
    where: { id: existing.id },
    data: {
      ...input,
      title: input.title ?? existing.title,
      categoryId: input.categoryId ?? existing.categoryId,
      basePrice,
      areaRate,
      roundingIncrement,
      price: basePrice
    },
    include: { category: true }
  });
  await writeAudit({ actorId: req.user.id, action: "SERVICE_UPDATED", entityType: "Service", entityId: service.id, details: service.title });
  res.json({ service: serializeService(service), message: "Konfigurasi layanan berhasil diperbarui." });
}));

router.delete("/:id", authenticate, authorize("ADMIN"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID layanan tidak valid." });
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "services" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const existing = await tx.service.findFirst({
      where: {
        id: req.params.id,
        OR: cleaningTitleKeywords.map((keyword) => ({ title: { contains: keyword, mode: "insensitive" } }))
      }
    });
    if (!existing) return null;
    const bookingCount = await tx.booking.count({ where: { serviceId: existing.id } });
    if (bookingCount > 0) {
      await tx.service.update({ where: { id: existing.id }, data: { isActive: false } });
      return { id: existing.id, archived: true };
    }
    await tx.service.delete({ where: { id: existing.id } });
    return { id: existing.id, archived: false };
  });
  if (!result) return res.status(404).json({ message: "Konfigurasi layanan tidak ditemukan." });
  await writeAudit({
    actorId: req.user.id,
    action: result.archived ? "SERVICE_ARCHIVED" : "SERVICE_DELETED",
    entityType: "Service",
    entityId: result.id
  });
  res.json({
    message: result.archived
      ? "Layanan diarsipkan karena sudah memiliki booking. Riwayat transaksi tetap utuh."
      : "Layanan berhasil dihapus dari katalog."
  });
}));

router.get("/mine", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  res.status(403).json({ message: "Mitra tidak memiliki izin mengelola layanan atau katalog." });
}));

router.post("/", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  res.status(403).json({ message: "Mitra tidak memiliki izin mengelola layanan atau katalog." });
}));

router.patch("/:id", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  res.status(403).json({ message: "Mitra tidak memiliki izin mengelola layanan atau katalog." });
}));

router.delete("/:id", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  res.status(403).json({ message: "Mitra tidak memiliki izin mengelola layanan atau katalog." });
}));

export default router;
