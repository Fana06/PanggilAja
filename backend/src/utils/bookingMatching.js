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

export function mitraMatchesBooking(profile, booking) {
  if (!profile || !booking.serviceCity) return false;
  if (booking.genderPreference !== "ANY" && profile.gender !== booking.genderPreference) return false;

  const areas = [
    profile.city,
    ...(profile.serviceArea || "").split(/[,;|]/)
  ];
  return areas.some((area) => isLocationMatch(booking.serviceCity, area));
}

export function mitraIsAvailable(bookings, scheduledAt, durationMinutes) {
  const requestedStart = new Date(scheduledAt).getTime();
  const requestedDuration = Number(durationMinutes);
  if (!Number.isFinite(requestedStart) || requestedStart <= Date.now()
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
