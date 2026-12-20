import {
  MATCHING_OFFER_INTERVAL_MINUTES,
  MATCHING_TIMEOUT_MINUTES,
  mitraIsAvailable,
  mitraMatchesBooking,
  mitraMatchesWorkSchedule,
  mitraRatingEligible,
  resolveCandidateDistanceKm,
  sortMatchingCandidates,
  summarizeMitraRating
} from "./bookingMatching.js";

import { roundTransportationFee } from "./pricing.js";
import { UMY_AREA_PRESETS, haversineDistanceKm, resolveLocationPoint } from "./geography.js";

async function notifyAdmins(tx, message) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  if (admins.length) {
    await tx.notification.createMany({
      data: admins.map(({ id }) => ({ userId: id, title: "Penawaran Mitra diperlukan", message }))
    });
  }
}

async function computeMitraRatings(tx, mitraIds) {
  if (!mitraIds.length) return new Map();
  const reviews = await tx.review.findMany({
    where: { booking: { mitraId: { in: mitraIds } } },
    orderBy: { createdAt: "desc" },
    select: { rating: true, booking: { select: { mitraId: true } } }
  });
  const byMitra = new Map();
  for (const review of reviews) {
    const mitraId = review.booking?.mitraId;
    if (!mitraId) continue;
    if (!byMitra.has(mitraId)) byMitra.set(mitraId, []);
    byMitra.get(mitraId).push(review);
  }
  const result = new Map();
  for (const [mitraId, list] of byMitra.entries()) {
    result.set(mitraId, summarizeMitraRating(list));
  }
  return result;
}

export async function dispatchNextSequentialOffer(tx, bookingId, actorId = null, { now = new Date() } = {}) {
  await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${bookingId}::uuid FOR UPDATE`;
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: { service: { select: { estimatedMinutes: true } } }
  });
  if (!booking || booking.status !== "PENDING" || booking.mitraId) {
    return { dispatched: false, offerCount: 0, stopped: false };
  }
  if (!booking.scheduledAt || booking.scheduledAt.getTime() <= now.getTime()) {
    await tx.bookingOffer.updateMany({
      where: { bookingId: booking.id, status: "PENDING" },
      data: { status: "EXPIRED", respondedAt: now }
    });
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: "EXPIRED", matchingStatus: "NO_MATCH", matchingNextOfferAt: null, matchingStoppedReason: "SCHEDULE_PASSED" }
    });
    await tx.bookingStatusHistory.create({
      data: { bookingId: booking.id, status: "EXPIRED", changedById: actorId, note: "Jadwal pesanan telah lewat sebelum matching." }
    });
    await tx.notification.create({
      data: { userId: booking.customerId, title: "Pesanan kedaluwarsa", message: "Jadwal pesanan telah lewat sebelum Mitra dapat menerima penawaran." }
    });
    return { dispatched: false, offerCount: 0, stopped: true, reason: "SCHEDULE_PASSED" };
  }

  const startedAt = booking.matchingStartedAt || now;
  const matchingExpiresAt = booking.matchingExpiresAt || new Date(startedAt.getTime() + MATCHING_TIMEOUT_MINUTES * 60000);

  if (now.getTime() >= matchingExpiresAt.getTime()) {
    await tx.bookingOffer.updateMany({
      where: { bookingId: booking.id, status: "PENDING" },
      data: { status: "EXPIRED", respondedAt: now }
    });
    await tx.booking.update({
      where: { id: booking.id },
      data: {
        matchingStatus: "NO_MATCH",
        matchingStartedAt: startedAt,
        matchingExpiresAt,
        matchingNextOfferAt: null,
        matchingStoppedReason: "EXPIRED_30_MIN"
      }
    });
    await notifyAdmins(tx, `Matching otomatis untuk pesanan #${booking.id.slice(0, 8).toUpperCase()} berhenti setelah 30 menit. Silakan tugaskan Mitra secara manual.`);
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: "Pencarian Mitra selesai",
        message: "Belum ada Mitra yang menerima penawaran dalam 30 menit. Admin akan membantu menugaskan Mitra."
      }
    });
    return { dispatched: false, offerCount: 0, stopped: true, reason: "EXPIRED_30_MIN" };
  }

  const activePending = await tx.bookingOffer.findFirst({
    where: {
      bookingId: booking.id,
      status: "PENDING",
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }]
    },
    select: { id: true }
  });
  if (activePending) {
    return { dispatched: false, offerCount: 0, waitingCurrentOffer: true };
  }

  await tx.bookingOffer.updateMany({
    where: { bookingId: booking.id, status: "PENDING", expiresAt: { lte: now } },
    data: { status: "EXPIRED", respondedAt: now }
  });

  const [mitras, existingOffers] = await Promise.all([
    tx.user.findMany({
      where: {
        role: "MITRA",
        status: "ACTIVE",
        mitraProfile: { is: { verificationStatus: "APPROVED", businessType: "CLEANING", isAvailable: true } }
      },
      select: {
        id: true,
        createdAt: true,
        mitraProfile: {
          select: {
            city: true,
            serviceArea: true,
            areaLabel: true,
            latitude: true,
            longitude: true,
            gender: true,
            isAvailable: true,
            workDays: true,
            workStartHour: true,
            workEndHour: true
          }
        }
      }
    }),
    tx.bookingOffer.findMany({ where: { bookingId: booking.id }, select: { mitraId: true } })
  ]);

  const alreadyOffered = new Set(existingOffers.map(({ mitraId }) => mitraId));
  const areaAndScheduleMatched = mitras.filter(({ id, mitraProfile }) =>
    !alreadyOffered.has(id)
    && mitraMatchesBooking(mitraProfile, booking)
    && mitraMatchesWorkSchedule(mitraProfile, booking.scheduledAt)
  );

  const candidateIds = areaAndScheduleMatched.map(({ id }) => id);
  const [ratingsMap, busyBookings] = await Promise.all([
    computeMitraRatings(tx, candidateIds),
    candidateIds.length
      ? tx.booking.findMany({
          where: {
            mitraId: { in: candidateIds },
            status: { in: ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] },
            id: { not: booking.id }
          },
          select: {
            mitraId: true,
            scheduledAt: true,
            service: { select: { estimatedMinutes: true } }
          }
        })
      : []
  ]);

  const eligible = areaAndScheduleMatched
    .filter(({ id }) => {
      const ratingStats = ratingsMap.get(id);
      if (!mitraRatingEligible(ratingStats)) return false;
      const mitraBusy = busyBookings.filter((item) => item.mitraId === id);
      return mitraIsAvailable(mitraBusy, booking.scheduledAt, booking.service.estimatedMinutes, now);
    })
    .map((candidate) => {
      const ratingStats = ratingsMap.get(candidate.id);
      const distanceKm = resolveCandidateDistanceKm(candidate.mitraProfile, booking);
      return {
        ...candidate,
        distanceKm,
        ratingCount: ratingStats?.count || 0,
        ratingAverage: ratingStats?.average || 0,
        activeBookingCount: busyBookings.filter((item) => item.mitraId === candidate.id).length
      };
    });

  if (!eligible.length) {
    const isFirstAttempt = existingOffers.length === 0;
    await tx.booking.update({
      where: { id: booking.id },
      data: {
        matchingStatus: "NO_MATCH",
        matchingStartedAt: startedAt,
        matchingExpiresAt,
        matchingNextOfferAt: null,
        matchingStoppedReason: isFirstAttempt ? "NO_ELIGIBLE_MITRA" : "NO_MORE_CANDIDATES"
      }
    });
    await notifyAdmins(
      tx,
      isFirstAttempt
        ? "Tidak ada Mitra aktif (rating ≥ 4, area, jadwal, dan preferensi gender) yang cocok dengan pesanan."
        : "Seluruh kandidat Mitra yang cocok sudah mendapat penawaran. Silakan tugaskan Mitra secara manual."
    );
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: "Mitra belum tersedia",
        message: isFirstAttempt
          ? "Belum ada Mitra yang cocok dengan lokasi, jadwal, dan preferensi Anda. Admin akan membantu mencarikan Mitra."
          : "Mitra yang ditawari belum tersedia. Admin akan membantu mencarikan Mitra untuk pesanan Anda."
      }
    });
    return { dispatched: false, offerCount: 0, stopped: true, reason: isFirstAttempt ? "NO_ELIGIBLE_MITRA" : "NO_MORE_CANDIDATES" };
  }

  const ordered = sortMatchingCandidates(eligible);
  const nextCandidate = ordered[0];
  const sequenceOrder = existingOffers.length + 1;
  const offerExpiresAt = new Date(Math.min(
    now.getTime() + MATCHING_OFFER_INTERVAL_MINUTES * 60000,
    matchingExpiresAt.getTime()
  ));

  await tx.bookingOffer.create({
    data: {
      bookingId: booking.id,
      mitraId: nextCandidate.id,
      sequenceOrder,
      expiresAt: offerExpiresAt
    }
  });
  await tx.booking.update({
    where: { id: booking.id },
    data: {
      matchingStatus: "OFFERS_SENT",
      matchingStartedAt: startedAt,
      matchingExpiresAt,
      matchingNextOfferAt: offerExpiresAt,
      matchingStoppedReason: null
    }
  });
  await tx.notification.create({
    data: {
      userId: nextCandidate.id,
      title: "Penawaran pekerjaan baru",
      message: `Ada penawaran pekerjaan kebersihan di ${booking.serviceCity}. Tanggapi dalam ${MATCHING_OFFER_INTERVAL_MINUTES} menit melalui menu Pesanan.`
    }
  });
  if (sequenceOrder === 1) {
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: "Penawaran Mitra dikirim",
        message: "Penawaran pekerjaan telah dikirim ke Mitra terbaik yang cocok. Anda dapat mengunggah bukti pembayaran sekarang atau setelah Mitra menerima pesanan."
      }
    });
  }
  return { dispatched: true, offerCount: 1, mitraId: nextCandidate.id, sequenceOrder, expiresAt: offerExpiresAt };
}

export async function createMatchingOffers(tx, bookingId, actorId) {
  const result = await dispatchNextSequentialOffer(tx, bookingId, actorId);
  return result.offerCount;
}

export async function processPendingMatchingQueue(prisma, { now = new Date() } = {}) {
  const dueBookings = await prisma.booking.findMany({
    where: {
      status: "PENDING",
      mitraId: null,
      matchingStatus: "OFFERS_SENT",
      OR: [
        { matchingExpiresAt: { lte: now } },
        { matchingNextOfferAt: { lte: now } }
      ]
    },
    select: { id: true },
    take: 25
  });

  let processed = 0;
  for (const { id } of dueBookings) {
    try {
      await prisma.$transaction((tx) => dispatchNextSequentialOffer(tx, id, null, { now }));
      processed += 1;
    } catch (error) {
      console.error(`Gagal memproses antrean matching booking ${id}:`, error);
    }
  }
  return processed;
}

/**
 * Menghitung jarak otomatis (km) dan estimasi ongkos transportasi dari lokasi Customer
 * ke Mitra aktif terdekat yang memenuhi preferensi & jadwal (Proposal Subbab 4.2 & 10.4.b).
 */
export async function estimateBookingDistance(db, {
  customerLat = null,
  customerLng = null,
  customerArea = null,
  serviceAddress = null,
  serviceCity = null,
  scheduledAt = null,
  genderPreference = "ANY"
} = {}) {
  const customerPoint = resolveLocationPoint({
    latitude: customerLat,
    longitude: customerLng,
    areaLabel: customerArea,
    serviceArea: serviceAddress,
    city: serviceCity
  });
  const mitras = await db.user.findMany({
    where: {
      role: "MITRA",
      status: "ACTIVE",
      mitraProfile: { is: { verificationStatus: "APPROVED", businessType: "CLEANING", isAvailable: true } }
    },
    select: {
      id: true,
      createdAt: true,
      mitraProfile: {
        select: {
          city: true,
          serviceArea: true,
          areaLabel: true,
          latitude: true,
          longitude: true,
          gender: true,
          isAvailable: true,
          workDays: true,
          workStartHour: true,
          workEndHour: true
        }
      }
    }
  });

  const bookingProbe = {
    customerLat: customerPoint?.latitude ?? null,
    customerLng: customerPoint?.longitude ?? null,
    customerArea,
    serviceCity,
    genderPreference: genderPreference || "ANY"
  };

  const genderAndAreaMatched = mitras.filter(({ mitraProfile }) => mitraMatchesBooking(mitraProfile, bookingProbe));
  const scheduled = scheduledAt ? new Date(scheduledAt) : null;
  const scheduleValid = scheduled && !Number.isNaN(scheduled.getTime());
  const scheduleMatched = scheduleValid
    ? genderAndAreaMatched.filter(({ mitraProfile }) => mitraMatchesWorkSchedule(mitraProfile, scheduled))
    : genderAndAreaMatched;

  const ratingsMap = await computeMitraRatings(db, scheduleMatched.map((m) => m.id));
  const scored = sortMatchingCandidates(
    scheduleMatched
      .filter(({ id }) => mitraRatingEligible(ratingsMap.get(id)))
      .map((m) => ({
        ...m,
        distanceKm: resolveCandidateDistanceKm(m.mitraProfile, bookingProbe),
        ratingCount: ratingsMap.get(m.id)?.count || 0,
        ratingAverage: ratingsMap.get(m.id)?.average || 0,
        activeBookingCount: 0
      }))
  );

  const nearestWithDist = scored.find((item) => typeof item.distanceKm === "number");
  if (nearestWithDist) {
    const distanceKm = nearestWithDist.distanceKm;
    return {
      customerPoint,
      distanceKm,
      distanceFee: roundTransportationFee(distanceKm),
      matchedCount: scored.length,
      nearestMitraArea: nearestWithDist.mitraProfile?.areaLabel || nearestWithDist.mitraProfile?.city || null,
      distanceSource: customerPoint?.source === "EXACT_COORDS" ? "AUTO_MITRA_GPS" : "AUTO_MITRA_AREA",
      fallbackUsed: false
    };
  }

  // Jika belum ada Mitra di slot/area dengan koordinat, ukur jarak ke titik pusat UMY sebagai estimasi radius awal.
  const umyHub = UMY_AREA_PRESETS[0];
  const hubKm = customerPoint
    ? (haversineDistanceKm(customerPoint.latitude, customerPoint.longitude, umyHub.latitude, umyHub.longitude) ?? 0)
    : 0;
  return {
    customerPoint,
    distanceKm: hubKm,
    distanceFee: roundTransportationFee(hubKm),
    matchedCount: scored.length,
    nearestMitraArea: scored.length ? null : umyHub.label,
    distanceSource: customerPoint ? "UMY_RADIUS_ESTIMATE" : "DEFAULT_ZERO",
    fallbackUsed: true
  };
}
