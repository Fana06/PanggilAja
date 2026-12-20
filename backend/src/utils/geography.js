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

export function findNearestPreset(latitude, longitude) {
  if (!isValidCoordinates(latitude, longitude)) return null;
  let best = null;
  for (const preset of UMY_AREA_PRESETS) {
    const distanceKm = haversineDistanceKm(latitude, longitude, preset.latitude, preset.longitude);
    if (distanceKm === null) continue;
    if (!best || distanceKm < best.distanceKm) {
      best = { preset, distanceKm };
    }
  }
  return best;
}

function formatNominatimAddress(data) {
  const addr = data?.address || {};
  const streetParts = [
    addr.road || addr.pedestrian || addr.residential || addr.footway,
    addr.house_number ? `No. ${addr.house_number}` : null
  ].filter(Boolean).join(" ");
  const neighborhoodParts = [
    addr.neighbourhood || addr.hamlet,
    addr.village || addr.suburb,
    addr.city_district || addr.district
  ].filter(Boolean);
  const full = [streetParts, ...neighborhoodParts].filter(Boolean).join(", ");
  const cityRaw = addr.city || addr.county || addr.town || addr.municipality || addr.state_district || "";
  const city = String(cityRaw).replace(/^(Kabupaten|Kab\.?)\s+/i, "").trim();
  return { address: full || data?.display_name || "", city };
}

/**
 * Reverse geocode koordinat GPS Customer ke alamat jalan & kota menggunakan OpenStreetMap Nominatim,
 * dengan fallback aman ke preset wilayah Yogyakarta/UMY terdekat agar tidak pernah gagal fatal.
 */
export async function reverseGeocodeCoordinates(latitude, longitude, fetchImpl = fetch) {
  const lat = Number(Number(latitude).toFixed(6));
  const lng = Number(Number(longitude).toFixed(6));
  const nearest = findNearestPreset(lat, lng);
  const fallbackArea = nearest?.preset?.label || UMY_AREA_PRESETS[0].label;
  const fallbackCity = nearest?.preset?.city || "Bantul";

  if (typeof fetchImpl === "function") {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=id&addressdetails=1`;
      const response = await fetchImpl(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "PanggilAja/1.0 (+https://panggilaja.aquillafazanaufan.my.id)"
        },
        signal: AbortSignal.timeout(2500)
      });
      if (response.ok) {
        const data = await response.json();
        const formatted = formatNominatimAddress(data);
        if (formatted.address || formatted.city) {
          return {
            latitude: lat,
            longitude: lng,
            address: formatted.address || fallbackArea,
            city: formatted.city || fallbackCity,
            areaLabel: fallbackArea,
            source: "NOMINATIM"
          };
        }
      }
    } catch {
      // Fallback ke preset lokal bila jaringan eksternal lambat atau tidak tersedia.
    }
  }

  return {
    latitude: lat,
    longitude: lng,
    address: `Sekitar ${fallbackArea}`,
    city: fallbackCity,
    areaLabel: fallbackArea,
    source: "PRESET_FALLBACK"
  };
}
