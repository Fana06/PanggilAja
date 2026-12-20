export const MATCHING_OFFER_INTERVAL_MINUTES = 10;
export const MATCHING_TIMEOUT_MINUTES = 30;
export const MIN_MITRA_RATING = 4;
const BOOKING_TIMEZONE_OFFSET_MINUTES = 7 * 60;

function normalizeLocation(value) {
  return String(value || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/^(kota|kabupaten|kab)\s+/, "")
    .trim();
}

function isLocationMatch(serviceCity, area) {
  const city = normalizeLocation(serviceCity);
  const normalizedArea = normalizeLocation(area);
  return Boolean(city && normalizedArea && (
    city === normalizedArea
    || city.startsWith(`${normalizedArea} `)
    || normalizedArea.startsWith(`${city} `)
  ));
}

export function mitraRatingEligible(ratingStats) {
  if (!ratingStats || !ratingStats.count) return true;
  return Number(ratingStats.average) >= MIN_MITRA_RATING;
}

export function mitraMatchesWorkSchedule(profile, scheduledAt) {
  if (!profile) return false;
  if (profile.isAvailable === false) return false;
  const scheduledMs = new Date(scheduledAt).getTime();
  if (!Number.isFinite(scheduledMs)) return false;

  const wib = new Date(scheduledMs + BOOKING_TIMEZONE_OFFSET_MINUTES * 60000);
  const wibDay = wib.getUTCDay();
  const wibHour = wib.getUTCHours() + wib.getUTCMinutes() / 60;

  const workDays = Array.isArray(profile.workDays) && profile.workDays.length > 0
    ? profile.workDays
    : [0, 1, 2, 3, 4, 5, 6];
  if (!workDays.includes(wibDay)) return false;

  const startHour = Number.isInteger(profile.workStartHour) ? profile.workStartHour : 7;
  const endHour = Number.isInteger(profile.workEndHour) ? profile.workEndHour : 18;
  return wibHour >= startHour && wibHour <= endHour;
}

export function validateScheduleUpdateConflict(activeBookings, schedule) {
  return activeBookings.filter((booking) => {
    if (!booking.scheduledAt) return false;
    return !mitraMatchesWorkSchedule({ ...schedule, isAvailable: true }, booking.scheduledAt);
  });
}

export function mitraMatchesBooking(profile, booking) {
  if (!profile || !booking.serviceCity) return false;
  if (profile.isAvailable === false) return false;
  if (booking.genderPreference !== "ANY" && profile.gender !== booking.genderPreference) return false;

  const areas = [
    profile.city,
    ...(profile.serviceArea || "").split(/[,;|]/)
  ];
  return areas.some((area) => isLocationMatch(booking.serviceCity, area));
}

export function mitraIsAvailable(bookings, scheduledAt, durationMinutes, now = new Date()) {
  const requestedStart = new Date(scheduledAt).getTime();
  const requestedDuration = Number(durationMinutes);
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  if (!Number.isFinite(requestedStart) || requestedStart <= nowMs
    || !Number.isFinite(requestedDuration) || requestedDuration <= 0) return false;
  const requestedEnd = requestedStart + requestedDuration * 60000;

  return !bookings.some((booking) => {
    if (!booking.scheduledAt) return true;
    const start = new Date(booking.scheduledAt).getTime();
    const duration = Number(booking.service?.estimatedMinutes);
    if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) return true;
    const end = start + duration * 60000;
    return requestedStart < end && start < requestedEnd;
  });
}

export function sortMatchingCandidates(candidates) {
  return [...candidates].sort((a, b) => {
    const aHasRating = a.ratingCount > 0;
    const bHasRating = b.ratingCount > 0;
    const aScore = aHasRating ? a.ratingAverage : 4.5;
    const bScore = bHasRating ? b.ratingAverage : 4.5;
    if (bScore !== aScore) return bScore - aScore;
    if (a.activeBookingCount !== b.activeBookingCount) return a.activeBookingCount - b.activeBookingCount;
    return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  });
}
