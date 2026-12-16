import { mitraIsAvailable, mitraMatchesBooking } from "./bookingMatching.js";

async function notifyAdmins(tx, message) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  if (admins.length) {
    await tx.notification.createMany({
      data: admins.map(({ id }) => ({ userId: id, title: "Penawaran Mitra diperlukan", message }))
    });
  }
}

export async function createMatchingOffers(tx, bookingId, actorId) {
  await tx.$queryRaw`SELECT "id" FROM "bookings" WHERE "id" = ${bookingId}::uuid FOR UPDATE`;
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: { service: { select: { estimatedMinutes: true } } }
  });
  if (!booking || booking.status !== "PENDING" || booking.mitraId) {
    return 0;
  }
  if (!booking.scheduledAt || booking.scheduledAt.getTime() <= Date.now()) {
    await tx.booking.update({ where: { id: booking.id }, data: { status: "EXPIRED" } });
    await tx.bookingStatusHistory.create({
      data: { bookingId: booking.id, status: "EXPIRED", changedById: actorId, note: "Jadwal pesanan telah lewat sebelum matching." }
    });
    await tx.notification.create({
      data: { userId: booking.customerId, title: "Pesanan kedaluwarsa", message: "Jadwal pesanan telah lewat sebelum Mitra dapat menerima penawaran." }
    });
    return 0;
  }

  const [mitras, existingOffers] = await Promise.all([
    tx.user.findMany({
      where: {
        role: "MITRA",
        status: "ACTIVE",
        mitraProfile: { is: { verificationStatus: "APPROVED", businessType: "CLEANING" } }
      },
      select: {
        id: true,
        mitraProfile: { select: { city: true, serviceArea: true, gender: true } }
      }
    }),
    tx.bookingOffer.findMany({ where: { bookingId }, select: { mitraId: true } })
  ]);
  const alreadyOffered = new Set(existingOffers.map(({ mitraId }) => mitraId));
  const eligible = mitras.filter(({ id, mitraProfile }) =>
    !alreadyOffered.has(id)
    && mitraMatchesBooking(mitraProfile, booking)
  );
  if (!eligible.length) {
    await notifyAdmins(tx, "Tidak ada Mitra aktif yang cocok dengan lokasi dan preferensi gender pesanan.");
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: "Mitra belum tersedia",
        message: "Belum ada Mitra yang cocok dengan lokasi dan preferensi Anda. Admin akan membantu mencarikan Mitra."
      }
    });
    return 0;
  }

  const busyBookings = await tx.booking.findMany({
    where: {
      mitraId: { in: eligible.map(({ id }) => id) },
      status: { in: ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"] },
      id: { not: booking.id }
    },
    select: {
      mitraId: true,
      scheduledAt: true,
      service: { select: { estimatedMinutes: true } }
    }
  });
  const available = eligible.filter(({ id }) => mitraIsAvailable(
    busyBookings.filter((item) => item.mitraId === id),
    booking.scheduledAt,
    booking.service.estimatedMinutes
  ));
  if (!available.length) {
    await notifyAdmins(tx, "Mitra yang cocok sedang tidak tersedia pada jadwal pesanan.");
    await tx.notification.create({
      data: {
        userId: booking.customerId,
        title: "Mitra sedang tidak tersedia",
        message: "Mitra yang cocok sedang memiliki jadwal lain. Admin akan membantu mencarikan Mitra."
      }
    });
    return 0;
  }

  await tx.bookingOffer.createMany({
    data: available.map(({ id }) => ({ bookingId: booking.id, mitraId: id }))
  });
  await tx.notification.createMany({
    data: available.map(({ id }) => ({
      userId: id,
      title: "Penawaran pekerjaan baru",
      message: `Ada penawaran pekerjaan kebersihan di ${booking.serviceCity}. Buka Pesanan untuk menanggapi.`
    }))
  });
  await tx.notification.create({
    data: {
      userId: booking.customerId,
      title: "Penawaran Mitra dikirim",
      message: "Penawaran pekerjaan telah dikirim kepada Mitra yang cocok. Anda dapat mengunggah bukti pembayaran sekarang atau setelah Mitra menerima pesanan."
    }
  });
  return available.length;
}
