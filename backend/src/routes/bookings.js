import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate, authorize, requireActiveAccount } from "../middleware/auth.js";
import { asyncHandler, toNumber } from "../utils/http.js";
import { notifyUser, writeAudit } from "../utils/audit.js";
import { cleaningTitleKeywords } from "../utils/cleaningScope.js";
import {
  removeUploadedFiles,
  removeStoredFile,
  safeOriginalName,
  storagePath,
  uploadBookingPhotos,
  uploadPaymentProof,
  uploadReviewPhotos,
  validateFileSignature
} from "../utils/fileStorage.js";
import { createReadStream } from "node:fs";
import { randomBytes } from "node:crypto";
import { calculateAddonFee, calculateBaseTariff, roundTransportationFee } from "../utils/pricing.js";
import { bookingInput, validateBookingSchedule } from "../utils/bookingValidation.js";
import { mitraIsAvailable } from "../utils/bookingMatching.js";
import { createMatchingOffers, dispatchNextSequentialOffer, estimateBookingDistance } from "../utils/bookingOffers.js";
import { calculateMitraEarnings, WALLET_HOLD_HOURS } from "../utils/wallet.js";
import { computeMitraDistanceKm, resolveLocationPoint, reverseGeocodeCoordinates, UMY_AREA_PRESETS } from "../utils/geography.js";
import { buildOrderItemCodes, nextFeatureCode } from "../utils/codes.js";
import { requireUuidParams } from "../utils/params.js";
import { applyBookingPrivacy, bookingPartySelect } from "../utils/bookingPrivacy.js";
import { getPaymentInstructions } from "../utils/paymentInstructions.js";

const router = Router();
requireUuidParams(router, { id: "ID pesanan tidak valid.", photoId: "ID foto tidak valid." });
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
  ...bookingPartySelect,
  review: {
    include: { photos: { select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true } } }
  },
  history: { orderBy: { createdAt: "asc" } },
  photos: { select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true } },
  payment: true,
  claims: { orderBy: { createdAt: "desc" } },
  customerReview: true
};

function serializeBooking(rawBooking, viewer) {
  const booking = applyBookingPrivacy(rawBooking, viewer);
  return {
    ...booking,
    totalPrice: toNumber(booking.totalPrice),
    roomLength: booking.roomLength !== null && booking.roomLength !== undefined ? toNumber(booking.roomLength) : null,
    roomWidth: booking.roomWidth !== null && booking.roomWidth !== undefined ? toNumber(booking.roomWidth) : null,
    roomArea: booking.roomArea !== null && booking.roomArea !== undefined ? toNumber(booking.roomArea) : null,
    estimatedDistanceKm: booking.estimatedDistanceKm !== null && booking.estimatedDistanceKm !== undefined ? toNumber(booking.estimatedDistanceKm) : null,
    transportationDistance: booking.transportationDistance !== null && booking.transportationDistance !== undefined ? toNumber(booking.transportationDistance) : null,
    distanceFee: toNumber(booking.distanceFee),
    additionalPaymentDue: toNumber(booking.additionalPaymentDue),
    payment: booking.payment ? { ...booking.payment, url: `/api/v1/bookings/${booking.id}/payment-proof` } : null,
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

async function reportMatchingFailure(bookingId, customerId, error) {
  console.error(`Matching Mitra gagal untuk booking ${bookingId}:`, error);
  try {
    const updated = await prisma.booking.updateMany({
      where: { id: bookingId, status: "PENDING", matchingStatus: "PENDING", mitraId: null },
      data: { matchingStatus: "FAILED" }
    });
    if (updated.count !== 1) return;
  } catch (stateError) {
    console.error(`Status matching booking ${bookingId} gagal disimpan:`, stateError);
  }
  try {
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN", status: "ACTIVE" },
      select: { id: true }
    });
    await prisma.notification.createMany({
      data: [
        { userId: customerId, title: "Pesanan tersimpan, matching tertunda", message: "Pesanan Anda sudah tersimpan, tetapi pencarian Mitra mengalami kendala. Admin telah diberi tahu; jangan buat pesanan ulang." },
        ...admins.map(({ id }) => ({
          userId: id,
          title: "Matching Mitra gagal",
          message: `Pencarian Mitra untuk pesanan ${bookingId} gagal. Tinjau pesanan dan kirim penawaran secara manual.`
        }))
      ]
    });
  } catch (notificationError) {
    console.error(`Notifikasi kegagalan matching booking ${bookingId} gagal dikirim:`, notificationError);
  }
}

router.post("/reverse-geocode", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  const { latitude, longitude } = z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180)
  }).parse(req.body || {});
  const location = await reverseGeocodeCoordinates(latitude, longitude);
  res.json({ location });
}));

router.post("/estimate-distance", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    customerLat: z.number().min(-90).max(90).optional().nullable(),
    customerLng: z.number().min(-180).max(180).optional().nullable(),
    customerArea: z.string().trim().max(80).optional().nullable(),
    serviceAddress: z.string().trim().max(300).optional().nullable(),
    serviceCity: z.string().trim().max(80).optional().nullable(),
    scheduledAt: z.string().optional().nullable(),
    genderPreference: z.enum(["ANY", "MALE", "FEMALE"]).optional().default("ANY")
  }).parse(req.body || {});
  const estimate = await estimateBookingDistance(prisma, input);
  res.json({
    ...estimate,
    areas: UMY_AREA_PRESETS,
    freeRadiusKm: 2,
    excessRatePerKm: 2000
  });
}));

router.post("/", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = bookingInput.parse(req.body);

  const scheduledAt = parseDate(input.scheduledAt);
  if (!scheduledAt) return res.status(400).json({ message: "Tanggal dan jadwal pemesanan tidak valid." });
  const scheduleError = validateBookingSchedule(scheduledAt);
  if (scheduleError) return res.status(400).json({ message: scheduleError });

  const roomArea = input.roomLength * input.roomWidth;
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "services" WHERE "id" = ${input.serviceId}::uuid FOR SHARE`;
    const service = await tx.service.findFirst({
      where: {
        id: input.serviceId,
        isActive: true,
        category: { is: { isActive: true } },
        OR: cleaningTitleConditions
      }
    });
    if (!service) {
      const error = new Error("Layanan sudah tidak tersedia. Muat ulang katalog, lalu pilih layanan aktif.");
      error.status = 409;
      throw error;
    }
    const baseCleaningFee = calculateBaseTariff(
      roomArea,
      toNumber(service.basePrice),
      toNumber(service.areaRate),
      toNumber(service.roundingIncrement)
    );
    const addonRows = await tx.serviceAddon.findMany({
      where: { key: { in: input.addons.map((addon) => addon.key) }, isActive: true }
    });
    let addonFee = 0;
    const selectedAddons = [];
    for (const selected of input.addons) {
      const addon = addonRows.find((row) => row.key === selected.key);
      if (!addon) {
        const error = new Error(`Add-on ${selected.key} tidak tersedia. Muat ulang katalog dan coba lagi.`);
        error.status = 400;
        throw error;
      }
      const fee = calculateAddonFee(addon, selected.quantity);
      addonFee += fee;
      selectedAddons.push({ key: addon.key, name: addon.name, quantity: selected.quantity, unitPrice: toNumber(addon.unitPrice), fee });
    }
    const codedAddons = buildOrderItemCodes(selectedAddons);
    const hasCustomDistance = input.transportationDistance !== undefined
      && !(Number.isFinite(input.customerLat) && Number.isFinite(input.customerLng));
    const resolvedPoint = resolveLocationPoint({
      latitude: input.customerLat,
      longitude: input.customerLng,
      areaLabel: input.customerArea,
      serviceArea: input.serviceAddress,
      city: input.serviceCity
    });
    const autoDistance = !hasCustomDistance
      ? await estimateBookingDistance(tx, {
          customerLat: resolvedPoint?.latitude ?? input.customerLat,
          customerLng: resolvedPoint?.longitude ?? input.customerLng,
          customerArea: input.customerArea,
          serviceAddress: input.serviceAddress,
          serviceCity: input.serviceCity,
          scheduledAt: input.scheduledAt,
          genderPreference: input.genderPreference
        })
      : null;

    const effectiveDistanceKm = hasCustomDistance
      ? input.transportationDistance
      : (autoDistance?.distanceKm ?? 0);
    const distanceSource = hasCustomDistance
      ? "MANUAL"
      : (autoDistance?.distanceSource || "AUTO_MITRA_AREA");
    const distanceFee = roundTransportationFee(effectiveDistanceKm);
    const totalPrice = baseCleaningFee + addonFee + distanceFee;
    if (!Number.isFinite(totalPrice) || totalPrice > 9999999999.99) {
      const error = new Error("Total biaya pesanan melebihi batas yang dapat diproses.");
      error.status = 400;
      throw error;
    }
    const protectionPolicy = await tx.protectionFundPolicy.findUnique({ where: { key: "default" } });
    const protectionAllocation = protectionPolicy?.isEnabled ? toNumber(protectionPolicy.contributionPerOrder) : 0;
    const bookingCode = await nextFeatureCode(tx, { prefix: "BK", model: "booking" });
    const priceBreakdown = {
      bookingCode,
      baseCleaningFee,
      roomAreaFee: baseCleaningFee - toNumber(service.basePrice),
      addons: codedAddons,
      addonFee,
      transportationFee: distanceFee,
      estimatedDistanceKm: effectiveDistanceKm,
      distanceSource,
      discount: 0,
      protection: 0,
      protectionAllocation,
      totalPrice,
      pricingParameters: {
        basePrice: toNumber(service.basePrice),
        areaRate: toNumber(service.areaRate),
        roundingIncrement: toNumber(service.roundingIncrement),
        roomArea
      }
    };
    const created = await tx.booking.create({
      data: {
        code: bookingCode,
        customerId: req.user.id,
        mitraId: null,
        serviceId: service.id,
        status: "PENDING",
        checklistProgress: (service.checklist || []).map((item) => ({ item: String(item).trim(), completed: false })),
        totalPrice,
        priceBreakdown,
        roomLength: input.roomLength,
        roomWidth: input.roomWidth,
        roomArea,
        selectedAddons: codedAddons,
        genderPreference: input.genderPreference,
        photoPermission: input.photoPermission,
        customerLat: resolvedPoint?.latitude ?? null,
        customerLng: resolvedPoint?.longitude ?? null,
        customerArea: input.customerArea || resolvedPoint?.areaLabel || null,
        estimatedDistanceKm: effectiveDistanceKm,
        transportationDistance: effectiveDistanceKm,
        distanceFee,
        distanceSource,
        scheduledAt,
        serviceAddress: input.serviceAddress,
        serviceCity: input.serviceCity,
        notes: input.notes || null
      }
    });
    await tx.bookingStatusHistory.create({
      data: { bookingId: created.id, status: "PENDING", changedById: req.user.id, note: "Pesanan dibuat oleh customer." }
    });
    return { booking: created, serviceTitle: service.title };
  });

  let matchingStatus = "FAILED";
  let bookingStatus = result.booking.status;
  try {
    const matchingResult = await prisma.$transaction(async (tx) => {
      const offerCount = await createMatchingOffers(tx, result.booking.id, req.user.id);
      const currentBooking = await tx.booking.findUnique({
        where: { id: result.booking.id },
        select: { status: true }
      });
      if (!currentBooking) throw new Error("Booking hilang setelah transaksi pembuatan berhasil.");
      const status = currentBooking.status === "EXPIRED"
        ? "NO_MATCH"
        : offerCount > 0 ? "OFFERS_SENT" : "NO_MATCH";
      await tx.booking.update({ where: { id: result.booking.id }, data: { matchingStatus: status } });
      return { status, bookingStatus: currentBooking.status };
    });
    matchingStatus = matchingResult.status;
    bookingStatus = matchingResult.bookingStatus;
  } catch (error) {
    await reportMatchingFailure(result.booking.id, req.user.id, error);
  }

  let booking = result.booking;
  try {
    booking = await prisma.booking.findUnique({
      where: { id: result.booking.id },
      include: bookingInclude
    }) || booking;
  } catch (error) {
    console.error(`Pesanan ${result.booking.id} tersimpan tetapi gagal dimuat ulang:`, error);
  }
  booking = { ...booking, status: bookingStatus, matchingStatus };
  await writeAudit({ actorId: req.user.id, action: "BOOKING_CREATED", entityType: "Booking", entityId: result.booking.id, details: result.serviceTitle });
  const message = matchingStatus === "FAILED"
    ? "Pemesanan tersimpan, tetapi pencarian Mitra mengalami kendala. Admin telah diberi tahu; jangan buat pesanan ulang."
    : matchingStatus === "NO_MATCH"
      ? bookingStatus === "EXPIRED"
        ? "Pemesanan tersimpan, tetapi jadwalnya telah lewat sebelum Mitra menerima penawaran."
        : "Pemesanan berhasil disimpan, tetapi belum ada Mitra yang cocok. Admin akan membantu mencarikan Mitra."
      : "Pemesanan berhasil dibuat dan penawaran telah dikirim kepada Mitra yang cocok.";
  res.status(201).json({ booking: serializeBooking(booking, req.user), matchingStatus, message });
}));

router.get("/", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  const now = new Date();
  const where = req.user.role === "CUSTOMER"
    ? { customerId: req.user.id }
    : req.user.role === "MITRA"
      ? {
          OR: [
            { mitraId: req.user.id },
            {
              offers: {
                some: {
                  mitraId: req.user.id,
                  status: "PENDING",
                  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
                }
              }
            }
          ]
        }
      : {};
  const bookings = await prisma.booking.findMany({
    where,
    include: {
      ...bookingInclude,
      ...(req.user.role === "MITRA"
        ? { offers: { where: { mitraId: req.user.id }, select: { id: true, status: true, sequenceOrder: true, expiresAt: true, createdAt: true } } }
        : {})
    },
    orderBy: { createdAt: "desc" },
    take: 150
  });
  res.json({
    bookings: bookings.map((booking) => serializeBooking(booking, req.user)),
    ...(req.user.role === "CUSTOMER" ? { paymentInstructions: getPaymentInstructions() } : {})
  });
}));

router.get("/payment-instructions", authenticate, requireActiveAccount, (req, res) => {
  res.json({ paymentInstructions: getPaymentInstructions() });
});

router.patch("/:id/mitra-action", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const input = z.object({ action: z.enum(["ACCEPT", "REJECT"]), note: z.string().trim().max(500).optional() }).parse(req.body);
  const actionResult = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const currentBooking = await tx.booking.findUnique({
      where: { id: req.params.id },
      select: {
        id: true,
        status: true,
        customerId: true,
        mitraId: true,
        scheduledAt: true,
        service: { select: { estimatedMinutes: true } },
        payment: { select: { status: true } },
        offers: { where: { mitraId: req.user.id }, select: { id: true, status: true, expiresAt: true } }
      }
    });
    if (!currentBooking) {
      const error = new Error("Pesanan tidak ditemukan.");
      error.status = 404;
      throw error;
    }
    if (currentBooking.status !== "PENDING") {
      const error = new Error("Pesanan ini sudah diproses.");
      error.status = 409;
      throw error;
    }
    const offer = currentBooking.offers[0];
    const directlyAssigned = currentBooking.mitraId === req.user.id;
    if ((!offer || offer.status !== "PENDING") && !directlyAssigned) {
      const error = new Error("Penawaran ini tidak lagi tersedia untuk akun Anda.");
      error.status = 409;
      throw error;
    }
    if (offer && offer.expiresAt && offer.expiresAt.getTime() <= Date.now()) {
      await tx.bookingOffer.updateMany({
        where: { id: offer.id, status: "PENDING" },
        data: { status: "EXPIRED", respondedAt: new Date() }
      });
      await dispatchNextSequentialOffer(tx, currentBooking.id, req.user.id);
      return { conflict: true, message: "Penawaran ini telah melewati batas waktu 10 menit." };
    }
    if (!currentBooking.scheduledAt || currentBooking.scheduledAt.getTime() <= Date.now()) {
      await tx.bookingOffer.updateMany({
        where: { bookingId: currentBooking.id, status: "PENDING" },
        data: { status: "EXPIRED", respondedAt: new Date() }
      });
      await tx.booking.update({ where: { id: currentBooking.id }, data: { status: "EXPIRED", mitraId: null } });
      await tx.bookingStatusHistory.create({
        data: { bookingId: currentBooking.id, status: "EXPIRED", changedById: req.user.id, note: "Jadwal pesanan telah lewat sebelum Mitra menerima pekerjaan." }
      });
      await tx.notification.create({
        data: { userId: currentBooking.customerId, title: "Pesanan kedaluwarsa", message: "Jadwal pesanan telah lewat sebelum Mitra dapat menerima pekerjaan." }
      });
      return { conflict: true, message: "Jadwal pesanan telah lewat. Penawaran kedaluwarsa." };
    }
    if (input.action === "REJECT") {
      if (offer) {
        const rejected = await tx.bookingOffer.updateMany({
          where: { id: offer.id, status: "PENDING" },
          data: { status: "REJECTED", respondedAt: new Date() }
        });
        if (rejected.count !== 1) {
          const error = new Error("Penawaran ini sudah ditanggapi.");
          error.status = 409;
          throw error;
        }
      }
      if (directlyAssigned) {
        await tx.booking.update({ where: { id: currentBooking.id }, data: { mitraId: null } });
      }
      const nextResult = await dispatchNextSequentialOffer(tx, currentBooking.id, req.user.id);
      if (nextResult.dispatched) {
        await tx.notification.create({
          data: {
            userId: currentBooking.customerId,
            title: "Mencari Mitra berikutnya",
            message: "Mitra sebelumnya menolak penawaran. Sistem otomatis menawarkan pesanan ke Mitra berikutnya."
          }
        });
      }
      return { booking: await tx.booking.findUnique({ where: { id: currentBooking.id }, include: bookingInclude }) };
    }

    await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${req.user.id}::uuid FOR UPDATE`;
    const busyBookings = await tx.booking.findMany({
      where: {
        mitraId: req.user.id,
        status: { in: ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] },
        id: { not: currentBooking.id }
      },
      select: { scheduledAt: true, service: { select: { estimatedMinutes: true } } }
    });
    if (!mitraIsAvailable(busyBookings, currentBooking.scheduledAt, currentBooking.service.estimatedMinutes)) {
      if (offer) {
        await tx.bookingOffer.updateMany({
          where: { id: offer.id, status: "PENDING" },
          data: { status: "EXPIRED", respondedAt: new Date() }
        });
      }
      if (directlyAssigned) {
        await tx.booking.update({ where: { id: currentBooking.id }, data: { mitraId: null } });
      }
      await tx.notification.create({
        data: { userId: currentBooking.customerId, title: "Jadwal Mitra tidak tersedia", message: "Mitra tidak dapat menerima pesanan pada jadwal yang dipilih. Admin dapat mengirim penawaran kepada Mitra lain." }
      });
      const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
      if (admins.length) {
        await tx.notification.createMany({
          data: admins.map(({ id }) => ({
            userId: id,
            title: "Penawaran pesanan kedaluwarsa",
            message: "Mitra tidak tersedia pada jadwal penawaran. Kirim penawaran ke Mitra lain."
          }))
        });
      }
      return { conflict: true, message: "Jadwal Mitra bertabrakan dengan pekerjaan lain. Penawaran telah kedaluwarsa." };
    }

    const acceptedStatus = "ACCEPTED";
    if (offer) {
      const accepted = await tx.bookingOffer.updateMany({
        where: { id: offer.id, status: "PENDING" },
        data: { status: "ACCEPTED", respondedAt: new Date() }
      });
      if (accepted.count !== 1) {
        const error = new Error("Penawaran ini sudah ditanggapi.");
        error.status = 409;
        throw error;
      }
      await tx.bookingOffer.updateMany({
        where: { bookingId: currentBooking.id, status: "PENDING" },
        data: { status: "EXPIRED", respondedAt: new Date() }
      });
    }
    const bookingMeta = await tx.booking.findUnique({
      where: { id: currentBooking.id },
      select: { customerLat: true, customerLng: true, customerArea: true, serviceCity: true, priceBreakdown: true }
    });
    const acceptedMitraProfile = await tx.mitraProfile.findUnique({
      where: { userId: req.user.id },
      select: { latitude: true, longitude: true, areaLabel: true, serviceArea: true, city: true }
    });
    const assignedPoint = resolveLocationPoint({
      latitude: bookingMeta?.customerLat,
      longitude: bookingMeta?.customerLng,
      areaLabel: bookingMeta?.customerArea,
      city: bookingMeta?.serviceCity
    });
    const actualDistInfo = computeMitraDistanceKm(assignedPoint, acceptedMitraProfile);
    const nextBreakdown = bookingMeta?.priceBreakdown && typeof bookingMeta.priceBreakdown === "object"
      ? { ...bookingMeta.priceBreakdown, ...(actualDistInfo ? { actualDistanceKm: actualDistInfo.distanceKm } : {}) }
      : undefined;

    await tx.booking.update({
      where: { id: currentBooking.id },
      data: {
        status: acceptedStatus,
        mitraId: req.user.id,
        matchingNextOfferAt: null,
        matchingStoppedReason: "ACCEPTED",
        ...(nextBreakdown ? { priceBreakdown: nextBreakdown } : {})
      }
    });
    await tx.bookingStatusHistory.create({
      data: { bookingId: currentBooking.id, status: acceptedStatus, changedById: req.user.id, note: input.note || null }
    });
    await tx.notification.create({
      data: { userId: currentBooking.customerId, title: "Pesanan diterima", message: "Mitra telah menerima pesanan Anda." }
    });
    const overlappingOffers = await tx.bookingOffer.findMany({
      where: {
        mitraId: req.user.id,
        status: "PENDING",
        booking: { status: "PENDING" }
      },
      include: {
        booking: {
          select: {
            id: true,
            customerId: true,
            scheduledAt: true,
            service: { select: { estimatedMinutes: true } }
          }
        }
      }
    });
    const expiredOfferIds = overlappingOffers.filter(({ booking }) => !mitraIsAvailable(
      [...busyBookings, { scheduledAt: currentBooking.scheduledAt, service: currentBooking.service }],
      booking.scheduledAt,
      booking.service.estimatedMinutes
    )).map(({ id }) => id);
    if (expiredOfferIds.length) {
      await tx.bookingOffer.updateMany({
        where: { id: { in: expiredOfferIds }, status: "PENDING" },
        data: { status: "EXPIRED", respondedAt: new Date() }
      });
      const affectedCustomers = [...new Set(overlappingOffers
        .filter(({ id }) => expiredOfferIds.includes(id))
        .map(({ booking }) => booking.customerId))];
      await tx.notification.createMany({
        data: affectedCustomers.map((userId) => ({
          userId,
          title: "Jadwal Mitra tidak tersedia",
          message: "Penawaran tidak lagi tersedia karena jadwal Mitra telah terisi."
        }))
      });
    }
    return { booking: await tx.booking.findUnique({ where: { id: currentBooking.id }, include: bookingInclude }) };
  });
  if (actionResult.conflict) return res.status(409).json({ message: actionResult.message });
  if (input.action === "ACCEPT") {
    await writeAudit({ actorId: req.user.id, action: "BOOKING_ACCEPTED", entityType: "Booking", entityId: actionResult.booking.id });
  }
  res.json({
    booking: serializeBooking(actionResult.booking, req.user),
    message: input.action === "ACCEPT" ? "Pesanan diterima." : "Penawaran ditolak. Pesanan tetap menunggu Mitra lain."
  });
}));

router.patch("/:id/mitra-status", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    status: z.enum(["IN_PROGRESS", "AWAITING_CONFIRMATION"]),
    inspectionNote: z.string().trim().max(500).optional()
  }).parse(req.body);
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });

  const allowed = booking.status === "ACCEPTED" && input.status === "IN_PROGRESS"
    || booking.status === "IN_PROGRESS" && input.status === "AWAITING_CONFIRMATION";
  if (!allowed) return res.status(409).json({ message: "Perubahan status tidak diizinkan." });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${booking.id}::uuid FOR UPDATE`;
    const currentBooking = await tx.booking.findUnique({
      where: { id: booking.id },
      select: { status: true, photoPermission: true, payment: { select: { status: true } } }
    });
    const statusStillAllowsTransition = currentBooking?.status === "ACCEPTED" && input.status === "IN_PROGRESS"
      || currentBooking?.status === "IN_PROGRESS" && input.status === "AWAITING_CONFIRMATION";
    if (!statusStillAllowsTransition) {
      const error = new Error("Perubahan status tidak diizinkan.");
      error.status = 409;
      throw error;
    }
    if (input.status === "IN_PROGRESS" && currentBooking.payment?.status !== "VERIFIED") {
      const error = new Error("Pembayaran harus diverifikasi Admin sebelum pekerjaan dimulai.");
      error.status = 409;
      throw error;
    }
    if (input.status === "AWAITING_CONFIRMATION" && currentBooking.photoPermission) {
      const evidenceCount = await tx.bookingPhoto.count({
        where: { bookingId: booking.id, photoType: { in: ["AFTER", "COMPLETION"] } }
      });
      if (evidenceCount < 1) {
        const error = new Error("Unggah minimal satu foto sesudah pengerjaan sebelum mengajukan penyelesaian.");
        error.status = 400;
        throw error;
      }
    }
    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: input.status,
        ...(input.status === "IN_PROGRESS" ? { arrivedAt: new Date() } : {}),
        ...(input.status === "AWAITING_CONFIRMATION" && input.inspectionNote ? { inspectionNote: input.inspectionNote } : {})
      }
    });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status: input.status, changedById: req.user.id } });
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: input.status === "IN_PROGRESS" ? "Pesanan dikerjakan" : "Menunggu konfirmasi selesai",
        message: input.status === "IN_PROGRESS" ? "Mitra mulai mengerjakan pesanan Anda." : "Mitra mengajukan penyelesaian. Silakan lakukan inspeksi dan konfirmasi hasil layanan."
      }
    });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: `BOOKING_${input.status}`, entityType: "Booking", entityId: booking.id });
  res.json({ booking: serializeBooking(updated, req.user), message: "Status pesanan diperbarui." });
}));

router.patch("/:id/checklist", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    items: z.array(z.object({
      item: z.string().trim().min(1).max(200),
      completed: z.boolean()
    })).min(1).max(50)
  }).strict().parse(req.body);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const booking = await tx.booking.findFirst({
      where: { id: req.params.id, mitraId: req.user.id },
      include: { service: { select: { checklist: true } } }
    });
    if (!booking) {
      throw Object.assign(new Error("Pesanan tidak ditemukan."), { status: 404 });
    }
    if (booking.status !== "IN_PROGRESS") {
      throw Object.assign(new Error("Checklist hanya dapat diperbarui saat pekerjaan berlangsung."), { status: 409 });
    }
    const normalizeChecklistLabel = (value) => String(value || "").trim().replace(/\s+/g, " ");
    const baseItems = (Array.isArray(booking.checklistProgress) && booking.checklistProgress.length
      ? booking.checklistProgress.map((entry) => normalizeChecklistLabel(entry.item))
      : (booking.service?.checklist || []).map((item) => normalizeChecklistLabel(item))).filter(Boolean);
    const allowedSet = new Set(baseItems);
    const completionByItem = new Map(input.items.map((entry) => [normalizeChecklistLabel(entry.item), entry.completed]));
    for (const entry of input.items) {
      const normalized = normalizeChecklistLabel(entry.item);
      if (!allowedSet.has(normalized)) {
        throw Object.assign(new Error(`Item checklist "${entry.item}" tidak sesuai layanan.`), { status: 400 });
      }
    }
    const nowIso = new Date().toISOString();
    const existingMap = new Map(
      (Array.isArray(booking.checklistProgress) ? booking.checklistProgress : []).map((entry) => [normalizeChecklistLabel(entry.item), entry])
    );
    const nextProgress = baseItems.map((item) => {
      const completed = completionByItem.has(item) ? completionByItem.get(item) : Boolean(existingMap.get(item)?.completed);
      return {
        item,
        completed,
        completedAt: completed ? (existingMap.get(item)?.completedAt || nowIso) : null
      };
    });
    await tx.booking.update({ where: { id: booking.id }, data: { checklistProgress: nextProgress } });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: "BOOKING_CHECKLIST_UPDATED", entityType: "Booking", entityId: req.params.id });
  res.json({ booking: serializeBooking(updated, req.user), message: "Checklist pekerjaan diperbarui." });
}));

router.patch("/:id/onsite-check", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    roomLength: z.coerce.number().min(1).max(100),
    roomWidth: z.coerce.number().min(1).max(100),
    addons: z.array(z.object({
      key: z.string().trim().min(2).max(80),
      quantity: z.coerce.number().int().min(1).max(100)
    })).max(30).optional(),
    note: z.string().trim().max(500).optional()
  }).strict().parse(req.body || {});

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const booking = await tx.booking.findFirst({
      where: { id: req.params.id, mitraId: req.user.id },
      include: { service: true }
    });
    if (!booking) throw Object.assign(new Error("Pesanan tidak ditemukan."), { status: 404 });
    if (!["ACCEPTED", "IN_PROGRESS"].includes(booking.status)) {
      throw Object.assign(new Error("Pengecekan di lokasi hanya tersedia sebelum pekerjaan selesai."), { status: 409 });
    }

    const oldArea = toNumber(booking.roomArea);
    const newArea = Math.round(input.roomLength * input.roomWidth * 100) / 100;
    const areaDiff = Math.abs(newArea - oldArea);
    const oldBreakdown = booking.priceBreakdown && typeof booking.priceBreakdown === "object" ? booking.priceBreakdown : {};
    const existingAddons = Array.isArray(booking.selectedAddons) ? booking.selectedAddons : [];
    const requestedAddons = input.addons !== undefined
      ? input.addons
      : existingAddons.map((a) => ({ key: a.key, quantity: a.quantity }));

    const addonRows = await tx.serviceAddon.findMany({
      where: { key: { in: requestedAddons.map((a) => a.key) } }
    });
    let nextAddonFee = 0;
    const nextSelectedAddons = [];
    for (const sel of requestedAddons) {
      const addon = addonRows.find((r) => r.key === sel.key);
      if (!addon) throw Object.assign(new Error(`Add-on ${sel.key} tidak ditemukan.`), { status: 400 });
      const fee = calculateAddonFee(addon, sel.quantity);
      nextAddonFee += fee;
      nextSelectedAddons.push({ key: addon.key, name: addon.name, quantity: sel.quantity, unitPrice: toNumber(addon.unitPrice), fee });
    }
    const codedAddons = buildOrderItemCodes(nextSelectedAddons, booking.createdAt);

    const newBaseFee = calculateBaseTariff(
      newArea,
      toNumber(booking.service.basePrice),
      toNumber(booking.service.areaRate),
      toNumber(booking.service.roundingIncrement)
    );
    const distanceFee = toNumber(booking.distanceFee);
    const previousTotal = toNumber(oldBreakdown.originalTotalPrice ?? booking.totalPrice);
    const effectiveBaseFee = areaDiff > 1 ? newBaseFee : toNumber(oldBreakdown.baseCleaningFee ?? newBaseFee);
    const recomputedTotal = effectiveBaseFee + nextAddonFee + distanceFee;
    const changed = areaDiff > 1 || nextAddonFee !== toNumber(oldBreakdown.addonFee);
    const additionalDue = Math.max(0, recomputedTotal - previousTotal);

    const nextBreakdown = {
      ...oldBreakdown,
      originalTotalPrice: previousTotal,
      baseCleaningFee: effectiveBaseFee,
      roomAreaFee: effectiveBaseFee - toNumber(booking.service.basePrice),
      addons: codedAddons,
      addonFee: nextAddonFee,
      transportationFee: distanceFee,
      totalPrice: recomputedTotal,
      onSiteAdjustment: changed ? {
        previousArea: oldArea,
        checkedArea: newArea,
        additionalPaymentDue: additionalDue,
        checkedAt: new Date().toISOString()
      } : null
    };

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        roomLength: input.roomLength,
        roomWidth: input.roomWidth,
        roomArea: newArea,
        selectedAddons: codedAddons,
        totalPrice: recomputedTotal,
        priceBreakdown: nextBreakdown,
        onSiteVerified: true,
        onSiteAdjusted: changed,
        additionalPaymentDue: additionalDue,
        onSiteAdjustmentNote: input.note || (changed ? `Ukuran dicek di lokasi: ${newArea} m² (selisih Rp${additionalDue.toLocaleString("id-ID")}).` : "Ukuran dan add-on sesuai pesanan.")
      }
    });

    if (additionalDue > 0) {
      await tx.notification.create({
        data: {
          userId: booking.customerId,
          title: "Penyesuaian ukuran/add-on di lokasi",
          message: `Mitra memverifikasi kamar seluas ${newArea} m². Terdapat selisih biaya Rp${additionalDue.toLocaleString("id-ID")} sebelum pengerjaan dimulai.`
        }
      });
    }
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: "BOOKING_ONSITE_VERIFIED", entityType: "Booking", entityId: req.params.id });
  res.json({ booking: serializeBooking(updated, req.user), message: "Verifikasi ukuran & add-on di lokasi berhasil disimpan." });
}));

function bookingPhotoUploadMiddleware(photoType) {
  const allowedStatuses = photoType === "BEFORE" ? ["ACCEPTED", "IN_PROGRESS"] : ["IN_PROGRESS"];
  return [
    asyncHandler(async (req, res, next) => {
      const booking = await prisma.booking.findFirst({ where: { id: req.params.id, mitraId: req.user.id } });
      if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
      if (!allowedStatuses.includes(booking.status)) {
        return res.status(409).json({
          message: photoType === "BEFORE"
            ? "Foto sebelum pengerjaan hanya dapat diunggah setelah pesanan diterima atau sedang berlangsung."
            : "Foto bukti pengerjaan hanya dapat diunggah saat pekerjaan berlangsung."
        });
      }
      if (!booking.photoPermission) return res.status(403).json({ message: "Customer tidak memberikan izin untuk mengambil foto pekerjaan." });
      req.booking = booking;
      next();
    }),
    (req, res, next) => uploadBookingPhotos(req, res, next),
    asyncHandler(async (req, res) => {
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
          const currentBooking = await tx.booking.findUnique({ where: { id: req.booking.id }, select: { status: true, photoPermission: true } });
          if (!currentBooking || !allowedStatuses.includes(currentBooking.status)) {
            throw Object.assign(new Error("Status pesanan tidak lagi mengizinkan unggahan foto ini."), { status: 409 });
          }
          if (!currentBooking.photoPermission) {
            throw Object.assign(new Error("Customer tidak memberikan izin untuk mengambil foto pekerjaan."), { status: 403 });
          }
          const currentCount = await tx.bookingPhoto.count({ where: { bookingId: req.booking.id, photoType } });
          if (currentCount + files.length > 5) {
            throw Object.assign(new Error("Maksimal 5 foto untuk kategori ini dapat diunggah per pesanan."), { status: 409 });
          }
          if (currentCount < 1) {
            await tx.notification.create({
              data: {
                userId: req.booking.customerId,
                title: photoType === "BEFORE" ? "Foto sebelum pengerjaan diunggah" : "Foto hasil pengerjaan diunggah",
                message: photoType === "BEFORE"
                  ? "Mitra mengunggah foto kondisi awal sebelum pengerjaan."
                  : "Mitra mengunggah foto bukti hasil pengerjaan untuk pesanan Anda."
              }
            });
          }
          await tx.bookingPhoto.createMany({
            data: files.map((file) => ({
              bookingId: req.booking.id,
              uploadedById: req.user.id,
              photoType,
              originalName: safeOriginalName(file.originalname),
              storageKey: file.filename,
              mimeType: file.mimetype,
              size: file.size
            }))
          });
          return tx.bookingPhoto.findMany({
            where: { bookingId: req.booking.id, photoType, storageKey: { in: files.map((file) => file.filename) } },
            select: { id: true, photoType: true, originalName: true, mimeType: true, size: true, createdAt: true }
          });
        });
        persisted = true;
        res.status(201).json({
          photos: photos.map((photo) => ({ ...photo, url: `/api/v1/bookings/${req.booking.id}/photos/${photo.id}` })),
          message: photoType === "BEFORE" ? "Foto sebelum pengerjaan berhasil diunggah." : "Foto bukti pekerjaan berhasil diunggah."
        });
      } finally {
        if (!persisted) await removeUploadedFiles(files);
      }
    })
  ];
}

router.post("/:id/photos/before", authenticate, authorize("MITRA"), requireActiveAccount, ...bookingPhotoUploadMiddleware("BEFORE"));
router.post("/:id/photos/after", authenticate, authorize("MITRA"), requireActiveAccount, ...bookingPhotoUploadMiddleware("AFTER"));
router.post("/:id/photos/completion", authenticate, authorize("MITRA"), requireActiveAccount, ...bookingPhotoUploadMiddleware("COMPLETION"));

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
  if (photo.photoType === "BEFORE" && req.user.id === photo.booking.customerId
    && !["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION", "COMPLETED"].includes(photo.booking.status)) {
    return res.status(403).json({ message: "Foto awal belum tersedia untuk pesanan ini." });
  }
  if (["AFTER", "COMPLETION"].includes(photo.photoType) && req.user.id === photo.booking.customerId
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

router.post("/:id/payment-proof", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res, next) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const booking = await prisma.booking.findFirst({
    where: { id: req.params.id, customerId: req.user.id },
    include: { payment: { select: { status: true } } }
  });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (!["PENDING", "ACCEPTED"].includes(booking.status)) return res.status(409).json({ message: "Bukti pembayaran hanya dapat diunggah untuk pesanan yang menunggu atau diterima Mitra." });
  if (booking.payment?.status === "PENDING") return res.status(409).json({ message: "Bukti pembayaran sedang menunggu verifikasi Admin." });
  if (booking.payment?.status === "VERIFIED") return res.status(409).json({ message: "Pembayaran pesanan sudah diverifikasi." });
  req.booking = booking;
  next();
}), (req, res, next) => uploadPaymentProof(req, res, next), asyncHandler(async (req, res) => {
  const file = req.file;
  let persisted = false;
  let previousStorageKey = null;
  if (!file) return res.status(400).json({ message: "Unggah foto bukti pembayaran (JPG, JPEG, atau PNG)." });
  try {
    if (file.size <= 0) {
      return res.status(400).json({ message: "File bukti pembayaran kosong. Pilih foto lain." });
    }
    if (!await validateFileSignature(file)) {
      return res.status(400).json({ message: "Isi file bukti pembayaran tidak sesuai dengan format yang didukung." });
    }
    const proof = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.booking.id}::uuid FOR UPDATE`;
      const currentBooking = await tx.booking.findFirst({
        where: { id: req.booking.id, customerId: req.user.id },
        include: { payment: true }
      });
      if (!currentBooking || !["PENDING", "ACCEPTED"].includes(currentBooking.status)) {
        const error = new Error("Bukti pembayaran hanya dapat diunggah untuk pesanan yang menunggu atau diterima Mitra.");
        error.status = 409;
        throw error;
      }
      if (currentBooking.payment?.status === "VERIFIED") {
        const error = new Error("Pembayaran pesanan sudah diverifikasi.");
        error.status = 409;
        throw error;
      }
      if (currentBooking.payment?.status === "PENDING") {
        const error = new Error("Bukti pembayaran sedang menunggu verifikasi Admin.");
        error.status = 409;
        throw error;
      }

      previousStorageKey = currentBooking.payment?.storageKey || null;
      const data = {
        status: "PENDING",
        rejectionReason: null,
        originalName: safeOriginalName(file.originalname),
        storageKey: file.filename,
        mimeType: file.mimetype,
        size: file.size,
        uploadedById: req.user.id
      };
      return currentBooking.payment
        ? tx.paymentProof.update({ where: { bookingId: req.booking.id }, data })
        : tx.paymentProof.create({ data: { ...data, bookingId: req.booking.id } });
    });
    persisted = true;
    if (previousStorageKey) {
      try { await removeStoredFile(previousStorageKey); }
      catch (error) { console.error("File bukti pembayaran lama gagal dibersihkan:", error.message); }
    }
    await writeAudit({ actorId: req.user.id, action: "PAYMENT_PROOF_UPLOADED", entityType: "PaymentProof", entityId: proof.id });
    res.status(201).json({ message: "Bukti pembayaran berhasil diunggah dan menunggu verifikasi Admin.", payment: { id: proof.id, status: proof.status } });
  } finally {
    if (!persisted) await removeUploadedFiles(file ? [file] : []);
  }
}));

router.get("/:id/payment-proof", authenticate, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const booking = await prisma.booking.findUnique({ where: { id: req.params.id }, select: { customerId: true, mitraId: true } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (req.user.role !== "ADMIN" && ![booking.customerId, booking.mitraId].includes(req.user.id)) {
    return res.status(403).json({ message: "Anda tidak memiliki akses ke bukti pembayaran ini." });
  }
  const proof = await prisma.paymentProof.findUnique({ where: { bookingId: req.params.id } });
  if (!proof) return res.status(404).json({ message: "Bukti pembayaran belum tersedia." });
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Content-Disposition": `inline; filename="${encodeURIComponent(proof.originalName)}"`,
    "X-Content-Type-Options": "nosniff"
  });
  res.type(proof.mimeType);
  createReadStream(storagePath(proof.storageKey)).on("error", (error) => {
    if (!res.headersSent) res.status(error.code === "ENOENT" ? 404 : 500).json({ message: "Bukti pembayaran tidak dapat dibaca." });
    else res.destroy(error);
  }).pipe(res);
}));

router.get("/:id/claims", authenticate, requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const booking = await prisma.booking.findUnique({ where: { id: req.params.id }, select: { customerId: true, mitraId: true } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (req.user.role !== "ADMIN" && booking.customerId !== req.user.id) {
    return res.status(403).json({ message: "Anda tidak memiliki akses ke daftar klaim pesanan ini." });
  }
  const claims = await prisma.claim.findMany({
    where: req.user.role === "CUSTOMER"
      ? { bookingId: req.params.id, customerId: req.user.id }
      : { bookingId: req.params.id },
    orderBy: { createdAt: "desc" }
  });
  res.json({ claims });
}));

router.post("/:id/claims/:claimId/appeal", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success || !z.uuid().safeParse(req.params.claimId).success) {
    return res.status(400).json({ message: "ID pesanan atau klaim tidak valid." });
  }
  const input = z.object({
    reason: z.string().trim().min(10, "Alasan banding minimal 10 karakter.").max(1000)
  }).strict().parse(req.body);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const claim = await tx.claim.findFirst({
      where: { id: req.params.claimId, bookingId: req.params.id, customerId: req.user.id }
    });
    if (!claim) throw Object.assign(new Error("Klaim tidak ditemukan."), { status: 404 });
    if (!["RESOLVED", "CANCELLED"].includes(claim.status)) {
      throw Object.assign(new Error("Banding hanya dapat diajukan untuk klaim yang sudah diputuskan."), { status: 409 });
    }
    const appeal = await tx.claim.update({
      where: { id: claim.id },
      data: {
        status: "APPEAL",
        resolution: `${claim.resolution ? `${claim.resolution}\n` : ""}Banding Customer: ${input.reason}`
      }
    });
    const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    if (admins.length) {
      await tx.notification.createMany({
        data: admins.map(({ id }) => ({
          userId: id,
          title: `Banding klaim ${claim.code}`,
          message: `Customer mengajukan banding atas keputusan klaim ${claim.code}.`
        }))
      });
    }
    return appeal;
  });
  await writeAudit({ actorId: req.user.id, action: "CLAIM_APPEAL", entityType: "Claim", entityId: updated.id, details: updated.code });
  res.json({ claim: updated, message: `Banding untuk klaim ${updated.code} berhasil dikirim.` });
}));

router.post("/:id/claim", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const input = z.object({
    type: z.enum(["KERUSAKAN", "KEHILANGAN", "KEBERSIHAN"], { message: "Pilih jenis klaim." }),
    description: z.string().trim()
      .min(10, "Penjelasan klaim minimal 10 karakter.")
      .max(1000, "Penjelasan klaim maksimal 1000 karakter.")
  }).strict().parse(req.body);
  const claimError = (status, message) => Object.assign(new Error(message), { status });
  // Baris pesanan dikunci agar dua request klaim yang datang bersamaan diproses berurutan:
  // request kedua baru membaca klaim OPEN setelah request pertama selesai menyimpannya.
  const claim = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const booking = await tx.booking.findFirst({ where: { id: req.params.id, customerId: req.user.id } });
    if (!booking) throw claimError(404, "Pesanan tidak ditemukan.");
    if (booking.status !== "COMPLETED") throw claimError(409, "Klaim hanya dapat diajukan untuk pesanan selesai.");
    const openClaim = await tx.claim.findFirst({ where: { bookingId: booking.id, type: input.type, status: "OPEN" }, select: { code: true } });
    if (openClaim) throw claimError(409, `Klaim jenis ini masih diproses dengan kode ${openClaim.code}.`);
    const completedAt = booking.inspectionAt || booking.updatedAt;
    const hours = (Date.now() - completedAt.getTime()) / 3600000;
    if (input.type === "KEBERSIHAN" ? hours > 1 : hours > 24) {
      throw claimError(409, input.type === "KEBERSIHAN"
        ? "Batas waktu pengajuan klaim kebersihan maksimal 1 jam setelah selesai."
        : "Batas waktu pengajuan klaim kerusakan/kehilangan maksimal 1×24 jam setelah selesai.");
    }
    const code = await nextFeatureCode(tx, { prefix: "GR", model: "claim" });
    const created = await tx.claim.create({
      data: { code, bookingId: booking.id, customerId: req.user.id, type: input.type, description: input.description }
    });
    const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    if (admins.length) {
      await tx.notification.createMany({
        data: admins.map(({ id }) => ({
          userId: id,
          title: `Klaim baru ${code}`,
          message: `Customer mengajukan klaim ${input.type} dengan kode ${code}.`
        }))
      });
    }
    return created;
  });
  await writeAudit({ actorId: req.user.id, action: "CLAIM_CREATED", entityType: "Claim", entityId: claim.id, details: claim.code });
  res.status(201).json({ claim, message: `Klaim berhasil diajukan dengan kode ${claim.code}.` });
}));

router.patch("/:id/confirm", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const input = z.object({
    inspectionConfirmed: z.boolean().optional().default(true),
    inspectionNote: z.string().trim().max(500).optional()
  }).parse(req.body || {});
  const booking = await prisma.booking.findFirst({ where: { id: req.params.id, customerId: req.user.id } });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "AWAITING_CONFIRMATION") return res.status(409).json({ message: "Pesanan belum menunggu konfirmasi." });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${booking.id}::uuid FOR UPDATE`;
    const current = await tx.booking.findUnique({ where: { id: booking.id }, select: { status: true } });
    if (current?.status !== "AWAITING_CONFIRMATION") {
      const error = new Error("Pesanan sudah dikonfirmasi atau status berubah.");
      error.status = 409;
      throw error;
    }
    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: "COMPLETED",
        inspectionConfirmed: input.inspectionConfirmed,
        inspectionAt: new Date(),
        ...(input.inspectionNote ? { inspectionNote: input.inspectionNote } : {})
      }
    });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status: "COMPLETED", changedById: req.user.id, note: "Dikonfirmasi selesai oleh customer." } });
    if (booking.mitraId) {
      const wallet = await tx.mitraWallet.upsert({
        where: { mitraId: booking.mitraId },
        create: { mitraId: booking.mitraId, balance: 0 },
        update: {}
      });
      const { amount: earnings, usedFallback } = calculateMitraEarnings(booking);
      if (usedFallback) console.warn(`Rincian harga pesanan ${booking.id} kosong; pendapatan Mitra dihitung 70% dari total harga.`);
      const existingLedger = await tx.mitraWalletLedger.findUnique({ where: { bookingId: booking.id } });
      if (!existingLedger) {
        const settledAt = new Date(Date.now() + WALLET_HOLD_HOURS * 3600 * 1000);
        await tx.mitraWalletLedger.create({
          data: {
            walletId: wallet.id,
            bookingId: booking.id,
            type: "EARNING",
            amount: earnings,
            availableAt: settledAt,
            description: usedFallback
              ? "Pendapatan 70% dari total harga (rincian harga tidak tersedia)."
              : "Pendapatan 70% jasa/add-on dan 100% ongkos perjalanan (tertahan 1×24 jam)."
          }
        });
        await tx.mitraWallet.update({
          where: { id: wallet.id },
          data: { balance: { increment: earnings } }
        });
      }
    }
    const pfPolicy = await tx.protectionFundPolicy.findUnique({ where: { key: "default" } });
    const contribution = pfPolicy?.isEnabled ? toNumber(pfPolicy.contributionPerOrder) : 0;
    if (contribution > 0) {
      const existingContribution = await tx.protectionFundLedger.findFirst({
        where: { bookingId: booking.id, type: "CONTRIBUTION" },
        select: { id: true }
      });
      if (!existingContribution) {
        await tx.protectionFundLedger.create({
          data: {
            bookingId: booking.id,
            actorId: req.user.id,
            type: "CONTRIBUTION",
            amount: contribution,
            description: `Alokasi Dana Proteksi Rp${contribution.toLocaleString("id-ID")} per pesanan selesai (dari komisi perusahaan).`
          }
        });
      }
    }
    if (booking.mitraId) await tx.notification.create({ data: { userId: booking.mitraId, title: "Pesanan selesai", message: "Customer telah mengonfirmasi pesanan selesai." } });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  await writeAudit({ actorId: req.user.id, action: "BOOKING_COMPLETED", entityType: "Booking", entityId: booking.id });
  res.json({ booking: serializeBooking(updated, req.user), message: "Pesanan dikonfirmasi selesai." });
}));

router.patch("/:id/cancel", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${req.params.id}::uuid FOR UPDATE`;
    const booking = await tx.booking.findFirst({
      where: { id: req.params.id, customerId: req.user.id },
      select: { id: true, status: true, mitraId: true }
    });
    if (!booking) {
      const error = new Error("Pesanan tidak ditemukan.");
      error.status = 404;
      throw error;
    }
    if (!["PENDING", "ACCEPTED"].includes(booking.status)) {
      const error = new Error("Pesanan tidak dapat dibatalkan pada tahap ini.");
      error.status = 409;
      throw error;
    }
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: "CANCELLED", matchingNextOfferAt: null, matchingStoppedReason: "CANCELLED" }
    });
    await tx.bookingOffer.updateMany({
      where: { bookingId: booking.id, status: "PENDING" },
      data: { status: "EXPIRED", respondedAt: new Date() }
    });
    await tx.bookingStatusHistory.create({ data: { bookingId: booking.id, status: "CANCELLED", changedById: req.user.id } });
    if (booking.mitraId) await tx.notification.create({ data: { userId: booking.mitraId, title: "Pesanan dibatalkan", message: "Customer membatalkan pesanan." } });
    return tx.booking.findUnique({ where: { id: booking.id }, include: bookingInclude });
  });
  res.json({ booking: serializeBooking(updated, req.user), message: "Pesanan berhasil dibatalkan." });
}));

router.post("/:id/review", authenticate, authorize("CUSTOMER"), requireActiveAccount, asyncHandler(async (req, res, next) => {
  if (!z.uuid().safeParse(req.params.id).success) return res.status(400).json({ message: "ID pesanan tidak valid." });
  const booking = await prisma.booking.findFirst({
    where: { id: req.params.id, customerId: req.user.id },
    select: { status: true, review: { select: { id: true } } }
  });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "COMPLETED") return res.status(409).json({ message: "Ulasan hanya dapat diberikan untuk pesanan selesai." });
  if (booking.review) return res.status(409).json({ message: "Anda sudah memberikan ulasan untuk pesanan ini." });
  next();
}), (req, res, next) => uploadReviewPhotos(req, res, next), asyncHandler(async (req, res) => {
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
      comment: z.string().trim().max(1000, "Komentar maksimal 1000 karakter.").optional().default("")
    }).superRefine((data, context) => {
      if (data.rating < 3 && data.comment.trim().length < 5) {
        context.addIssue({ code: "custom", path: ["comment"], message: "Penilaian di bawah 3 bintang wajib disertai alasan minimal 5 karakter." });
      }
      for (const tag of data.tags) {
        if (!reviewTagsByRating[data.rating].includes(tag)) {
          context.addIssue({ code: "custom", path: ["tags"], message: "Tag ulasan tidak sesuai dengan rating yang dipilih." });
          break;
        }
      }
    }).parse(req.body);
    if (files.length > 5) return res.status(400).json({ message: "Maksimal 5 foto ulasan dapat diunggah." });
    for (const file of files) {
      if (file.size <= 0) {
        return res.status(400).json({ message: `File ${safeOriginalName(file.originalname)} kosong. Pilih foto lain.` });
      }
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
      if (booking.mitraId) await tx.notification.create({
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

router.post("/:id/customer-review", authenticate, authorize("MITRA"), requireActiveAccount, asyncHandler(async (req, res) => {
  const input = z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().max(1000, "Catatan maksimal 1000 karakter.").optional().default("")
  }).superRefine((data, context) => {
    if (data.rating < 3 && data.comment.trim().length < 5) {
      context.addIssue({ code: "custom", path: ["comment"], message: "Penilaian di bawah 3 bintang wajib disertai alasan minimal 5 karakter." });
    }
  }).parse(req.body || {});

  const booking = await prisma.booking.findFirst({
    where: { id: req.params.id, mitraId: req.user.id },
    include: { customerReview: { select: { id: true } } }
  });
  if (!booking) return res.status(404).json({ message: "Pesanan tidak ditemukan." });
  if (booking.status !== "COMPLETED") return res.status(409).json({ message: "Penilaian pelanggan hanya dapat diberikan untuk pesanan selesai." });
  if (booking.customerReview) return res.status(409).json({ message: "Anda sudah memberi penilaian untuk pelanggan pada pesanan ini." });

  const customerReview = await prisma.$transaction(async (tx) => {
    const created = await tx.customerReview.create({
      data: {
        bookingId: booking.id,
        mitraId: req.user.id,
        customerId: booking.customerId,
        rating: input.rating,
        comment: input.comment || null
      }
    });
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: "Penilaian dari Mitra",
        message: `Mitra memberikan penilaian ${input.rating} bintang untuk kerja sama Anda pada pesanan ${booking.code || booking.id.slice(0, 8).toUpperCase()}.`
      }
    });
    return created;
  });
  await writeAudit({ actorId: req.user.id, action: "CUSTOMER_REVIEW_CREATED", entityType: "CustomerReview", entityId: customerReview.id });
  res.status(201).json({ customerReview, message: "Penilaian terhadap pelanggan berhasil dikirim." });
}));

export default router;
