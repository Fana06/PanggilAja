import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { asyncHandler } from "../utils/http.js";
import { writeAudit } from "../utils/audit.js";
import { validateScheduleUpdateConflict } from "../utils/bookingMatching.js";
import { findPresetByArea, resolveLocationPoint, UMY_AREA_PRESETS } from "../utils/geography.js";

const router = Router();
router.use(authenticate);

const optionalText = (max) => z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.string().trim().max(max).nullable().optional()
);

const optionalPhone = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.string()
    .trim()
    .max(30)
    .regex(/^\+?[0-9][0-9\s().-]{5,29}$/, "Nomor telepon tidak valid.")
    .nullable()
    .optional()
);
const optionalGender = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? null : value,
  z.enum(["MALE", "FEMALE"]).nullable().optional()
);

const nameField = z.string().trim().min(2, "Nama minimal 2 karakter.").max(80);
const partialProfile = (schema) => schema.partial().refine(
  (input) => Object.keys(input).length > 0,
  "Tambahkan perubahan sebelum menyimpan profil."
);
const workScheduleSchema = z.object({
  isAvailable: z.boolean().optional(),
  workDays: z.array(z.coerce.number().int().min(0).max(6)).min(1, "Pilih minimal satu hari kerja.").max(7)
    .transform((days) => [...new Set(days)].sort((a, b) => a - b))
    .optional(),
  workStartHour: z.coerce.number().int().min(7, "Jam mulai minimal 07.00 WIB.").max(21, "Jam mulai maksimal 21.00 WIB.").optional(),
  workEndHour: z.coerce.number().int().min(7, "Jam selesai minimal 07.00 WIB.").max(21, "Jam selesai maksimal 21.00 WIB.").optional()
}).strict();

const optionalCoord = (min, max) => z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.coerce.number().min(min).max(max).nullable().optional()
);

const profileSchemas = {
  ADMIN: partialProfile(z.object({ name: nameField }).strict()),
  CUSTOMER: partialProfile(z.object({
    name: nameField,
    phone: optionalPhone,
    address: optionalText(300),
    city: optionalText(80),
    areaLabel: optionalText(80),
    latitude: optionalCoord(-90, 90),
    longitude: optionalCoord(-180, 180)
  }).strict()),
  MITRA: partialProfile(z.object({
    name: nameField,
    businessName: z.string().trim().min(2, "Nama usaha minimal 2 karakter.").max(100),
    description: optionalText(1200),
    phone: optionalPhone,
    address: optionalText(300),
    city: optionalText(80),
    serviceArea: optionalText(160),
    areaLabel: optionalText(80),
    latitude: optionalCoord(-90, 90),
    longitude: optionalCoord(-180, 180),
    gender: optionalGender,
    isAvailable: z.boolean().optional(),
    workDays: workScheduleSchema.shape.workDays,
    workStartHour: workScheduleSchema.shape.workStartHour,
    workEndHour: workScheduleSchema.shape.workEndHour
  }).strict())
};

const profileInclude = {
  customerProfile: { select: { phone: true, address: true, city: true, areaLabel: true, latitude: true, longitude: true } },
  mitraProfile: {
    select: {
      businessName: true, businessType: true, description: true, phone: true, address: true,
      city: true, serviceArea: true, areaLabel: true, latitude: true, longitude: true, gender: true,
      isAvailable: true, workDays: true, workStartHour: true, workEndHour: true
    }
  }
};

function serializeProfile(user) {
  const { id, name, email, role, status, createdAt, customerProfile, mitraProfile } = user;
  const details = user.role === "CUSTOMER" ? customerProfile
    : user.role === "MITRA" ? mitraProfile
      : {};
  return { id, name, email, role, status, createdAt, ...(details || {}) };
}

router.get("/areas", (req, res) => {
  res.json({ areas: UMY_AREA_PRESETS });
});

router.get("/", asyncHandler(async (req, res) => {
  const fresh = await prisma.user.findUnique({ where: { id: req.user.id }, include: profileInclude });
  const profile = serializeProfile(fresh || req.user);
  res.json({ profile });
}));

router.patch("/", asyncHandler(async (req, res) => {
  const schema = profileSchemas[req.user.role];
  const input = schema.parse(req.body);

  if (req.user.role === "CUSTOMER" && !req.user.customerProfile) {
    return res.status(409).json({ message: "Data profil customer tidak tersedia." });
  }
  if (req.user.role === "MITRA" && !req.user.mitraProfile) {
    return res.status(409).json({ message: "Data profil mitra tidak tersedia." });
  }

  const userData = {};
  const profileData = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "name") userData.name = value;
    else profileData[key] = value;
  }
  if (req.user.role !== "ADMIN" && profileData.areaLabel && profileData.latitude === undefined && profileData.longitude === undefined) {
    const preset = findPresetByArea(profileData.areaLabel);
    if (preset) {
      profileData.latitude = preset.latitude;
      profileData.longitude = preset.longitude;
      if (!profileData.city) profileData.city = preset.city;
    }
  } else if (req.user.role !== "ADMIN" && profileData.city && profileData.latitude === undefined && profileData.longitude === undefined) {
    const existingProfile = req.user.role === "MITRA" ? req.user.mitraProfile : req.user.customerProfile;
    if (existingProfile?.latitude == null || existingProfile?.longitude == null) {
      const point = resolveLocationPoint({ city: profileData.city, areaLabel: profileData.areaLabel });
      if (point) {
        profileData.latitude = point.latitude;
        profileData.longitude = point.longitude;
      }
    }
  }

  if (req.user.role === "MITRA") {
    const nextStart = profileData.workStartHour ?? req.user.mitraProfile.workStartHour ?? 7;
    const nextEnd = profileData.workEndHour ?? req.user.mitraProfile.workEndHour ?? 18;
    const nextDays = profileData.workDays ?? req.user.mitraProfile.workDays ?? [0, 1, 2, 3, 4, 5, 6];
    if (nextStart > nextEnd) {
      return res.status(400).json({ message: "Jam mulai kerja tidak boleh melebihi jam selesai." });
    }
    if ("workDays" in profileData || "workStartHour" in profileData || "workEndHour" in profileData) {
      const futureBookings = await prisma.booking.findMany({
        where: {
          mitraId: req.user.id,
          status: { in: ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] },
          scheduledAt: { gt: new Date() }
        },
        select: { id: true, scheduledAt: true }
      });
      const conflicts = validateScheduleUpdateConflict(futureBookings, {
        workDays: nextDays,
        workStartHour: nextStart,
        workEndHour: nextEnd
      });
      if (conflicts.length > 0) {
        return res.status(409).json({
          message: `Jadwal kerja baru bertabrakan dengan ${conflicts.length} pesanan aktif yang sudah diterima.`
        });
      }
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (Object.keys(userData).length > 0) {
      await tx.user.update({ where: { id: req.user.id }, data: userData });
    }
    if (Object.keys(profileData).length > 0 && req.user.role === "CUSTOMER") {
      await tx.customerProfile.update({ where: { userId: req.user.id }, data: profileData });
    }
    if (Object.keys(profileData).length > 0 && req.user.role === "MITRA") {
      await tx.mitraProfile.update({ where: { userId: req.user.id }, data: profileData });
    }
    return tx.user.findUnique({
      where: { id: req.user.id },
      include: profileInclude
    });
  });
  if (req.user.role === "MITRA" && ("isAvailable" in profileData || "workDays" in profileData || "workStartHour" in profileData || "workEndHour" in profileData)) {
    await writeAudit({ actorId: req.user.id, action: "MITRA_SCHEDULE_UPDATED", entityType: "MitraProfile", entityId: req.user.mitraProfile.id });
  }

  res.json({ profile: serializeProfile(updated), message: "Profil berhasil diperbarui." });
}));

router.patch("/schedule", asyncHandler(async (req, res) => {
  if (req.user.role !== "MITRA") return res.status(403).json({ message: "Pengaturan jadwal kerja hanya tersedia untuk Mitra." });
  if (!req.user.mitraProfile) return res.status(409).json({ message: "Data profil mitra tidak tersedia." });
  const input = workScheduleSchema.refine(
    (data) => Object.keys(data).length > 0,
    "Tambahkan perubahan jadwal sebelum menyimpan."
  ).parse(req.body);

  const nextStart = input.workStartHour ?? req.user.mitraProfile.workStartHour ?? 7;
  const nextEnd = input.workEndHour ?? req.user.mitraProfile.workEndHour ?? 18;
  const nextDays = input.workDays ?? req.user.mitraProfile.workDays ?? [0, 1, 2, 3, 4, 5, 6];
  if (nextStart > nextEnd) {
    return res.status(400).json({ message: "Jam mulai kerja tidak boleh melebihi jam selesai." });
  }
  if ("workDays" in input || "workStartHour" in input || "workEndHour" in input) {
    const futureBookings = await prisma.booking.findMany({
      where: {
        mitraId: req.user.id,
        status: { in: ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] },
        scheduledAt: { gt: new Date() }
      },
      select: { id: true, scheduledAt: true }
    });
    const conflicts = validateScheduleUpdateConflict(futureBookings, {
      workDays: nextDays,
      workStartHour: nextStart,
      workEndHour: nextEnd
    });
    if (conflicts.length > 0) {
      return res.status(409).json({
        message: `Jadwal kerja baru bertabrakan dengan ${conflicts.length} pesanan aktif yang sudah diterima.`
      });
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.mitraProfile.update({ where: { userId: req.user.id }, data: input });
    return tx.user.findUnique({ where: { id: req.user.id }, include: profileInclude });
  });
  await writeAudit({ actorId: req.user.id, action: "MITRA_SCHEDULE_UPDATED", entityType: "MitraProfile", entityId: req.user.mitraProfile.id });
  res.json({ profile: serializeProfile(updated), message: "Jadwal kerja dan ketersediaan berhasil diperbarui." });
}));

const payoutAccountSchema = z.object({
  bankName: z.string().trim().min(2, "Nama bank/e-wallet minimal 2 karakter.").max(60),
  accountNumber: z.string().trim().regex(/^[0-9]{6,20}$/, "Nomor rekening hanya angka, 6-20 digit."),
  accountHolder: z.string().trim().min(2, "Nama pemilik rekening minimal 2 karakter.").max(100)
}).strict();

const serializePayoutAccount = (account) => account
  ? { bankName: account.bankName, accountNumber: account.accountNumber, accountHolder: account.accountHolder, updatedAt: account.updatedAt }
  : null;

router.get("/payout-account", asyncHandler(async (req, res) => {
  if (req.user.role !== "MITRA") return res.status(403).json({ message: "Rekening pencairan hanya tersedia untuk Mitra." });
  const account = await prisma.mitraPayoutAccount.findUnique({ where: { mitraId: req.user.id } });
  res.json({ payoutAccount: serializePayoutAccount(account) });
}));

router.put("/payout-account", asyncHandler(async (req, res) => {
  if (req.user.role !== "MITRA") return res.status(403).json({ message: "Rekening pencairan hanya tersedia untuk Mitra." });
  const input = payoutAccountSchema.parse(req.body);
  const account = await prisma.mitraPayoutAccount.upsert({
    where: { mitraId: req.user.id },
    create: { mitraId: req.user.id, ...input },
    update: input
  });
  await writeAudit({ actorId: req.user.id, action: "PAYOUT_ACCOUNT_UPDATED", entityType: "MitraPayoutAccount", entityId: account.id });
  res.json({ payoutAccount: serializePayoutAccount(account), message: "Rekening pencairan berhasil disimpan." });
}));

export default router;
