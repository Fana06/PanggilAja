const EARTH_RADIUS_KM = 6371;

export const UMY_AREA_PRESETS = Object.freeze([
  { id: "umy-kampus", label: "Kampus Terpadu UMY / Geblagan", city: "Bantul", latitude: -7.8099, longitude: 110.3216 },
  { id: "tamantirto-utara", label: "Tamantirto Utara / Kasihan", city: "Bantul", latitude: -7.8042, longitude: 110.3208 },
  { id: "tamantirto-selatan", label: "Tamantirto Selatan / Brajan", city: "Bantul", latitude: -7.8172, longitude: 110.3248 },
  { id: "ambarketawang", label: "Ambarketawang / Gamping", city: "Sleman", latitude: -7.7985, longitude: 110.3125 },
  { id: "ngestiharjo", label: "Ngestiharjo / Sonosewu", city: "Bantul", latitude: -7.7972, longitude: 110.3412 },
  { id: "tirtonirmolo", label: "Tirtonirmolo / Madukismo", city: "Bantul", latitude: -7.8185, longitude: 110.3415 },
  { id: "bantul-kota", label: "Bantul Kota", city: "Bantul", latitude: -7.8842, longitude: 110.3289 },
  { id: "kota-yogyakarta", label: "Kota Yogyakarta / Malioboro", city: "Yogyakarta", latitude: -7.7926, longitude: 110.3658 },
  { id: "sleman-utara", label: "Sleman / Condongcatur", city: "Sleman", latitude: -7.7565, longitude: 110.4024 }
]);

const toRadians = (deg) => (deg * Math.PI) / 180;

export function isValidCoordinates(latitude, longitude) {
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat)
    && Number.isFinite(lng)
    && lat >= -90 && lat <= 90
    && lng >= -180 && lng <= 180
    && (lat !== 0 || lng !== 0);
}

/** Hitung jarak Haversine antar dua titik koordinat dalam km (presisi 0,1 km). */
export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  if (!isValidCoordinates(lat1, lng1) || !isValidCoordinates(lat2, lng2)) return null;
  const dLat = toRadians(Number(lat2) - Number(lat1));
  const dLng = toRadians(Number(lng2) - Number(lng1));
  const rLat1 = toRadians(Number(lat1));
  const rLat2 = toRadians(Number(lat2));
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLng / 2) ** 2;
  const km = 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(km * 10) / 10;
}

export function findPresetByArea(text) {
  const normalized = String(text || "").trim().toLowerCase();
  if (!normalized) return null;
  const exact = UMY_AREA_PRESETS.find((preset) =>
    preset.id === normalized || preset.label.toLowerCase() === normalized
  );
  if (exact) return exact;
  return UMY_AREA_PRESETS.find((preset) => {
    const labelTokens = preset.label.toLowerCase().split(/[\s/,]+/).filter((t) => t.length >= 3);
    return labelTokens.some((token) => normalized.includes(token))
      || preset.city.toLowerCase() === normalized;
  }) || null;
}

export function resolveLocationPoint({ latitude, longitude, areaLabel, city, serviceArea } = {}) {
  if (isValidCoordinates(latitude, longitude)) {
    return {
      latitude: Number(Number(latitude).toFixed(6)),
      longitude: Number(Number(longitude).toFixed(6)),
      areaLabel: areaLabel || null,
      source: "EXACT_COORDS"
    };
  }
  const byArea = findPresetByArea(areaLabel) || findPresetByArea(serviceArea) || findPresetByArea(city);
  if (byArea) {
    return {
      latitude: byArea.latitude,
      longitude: byArea.longitude,
      areaLabel: areaLabel || byArea.label,
      source: "AREA_PRESET"
    };
  }
  return null;
}

export function computeMitraDistanceKm(customerPoint, mitraProfile) {
  if (!customerPoint) return null;
  const mitraPoint = resolveLocationPoint({
    latitude: mitraProfile?.latitude,
    longitude: mitraProfile?.longitude,
    areaLabel: mitraProfile?.areaLabel,
    serviceArea: mitraProfile?.serviceArea,
    city: mitraProfile?.city
  });
  if (!mitraPoint) return null;
  const distanceKm = haversineDistanceKm(
    customerPoint.latitude,
    customerPoint.longitude,
    mitraPoint.latitude,
    mitraPoint.longitude
  );
  if (distanceKm === null) return null;
  return {
    distanceKm,
    exactCoords: customerPoint.source === "EXACT_COORDS" && mitraPoint.source === "EXACT_COORDS",
    mitraAreaLabel: mitraPoint.areaLabel
  };
}
