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

export function roundTransportationBreakdown(distanceKm) {
  const numeric = Number(distanceKm);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return { distanceKm: 0, extraKm: 0, roundedExtraKm: 0, fee: 0 };
  }
  const extraKm = Math.max(0, numeric - 2);
  const roundedExtraKm = extraKm <= 0 ? 0 : Math.round(extraKm);
  return {
    distanceKm: Math.round(numeric * 10) / 10,
    extraKm: Math.round(extraKm * 10) / 10,
    roundedExtraKm,
    fee: roundedExtraKm * 2000
  };
}

export function formatDistanceKm(distanceKm) {
  if (distanceKm === null || distanceKm === undefined || Number.isNaN(Number(distanceKm))) return "—";
  return `${Number(distanceKm).toFixed(1).replace(".", ",")} km`;
}

export function googleMapsUrl({ latitude, longitude, address }) {
  if (Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude)) && (Number(latitude) !== 0 || Number(longitude) !== 0)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${Number(latitude)},${Number(longitude)}`;
  }
  const query = encodeURIComponent(String(address || "Universitas Muhammadiyah Yogyakarta"));
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function rupiahToPoints(value) {
  return Math.round((Number(value || 0) / 1000) * 100) / 100;
}

export function formatPoints(value) {
  return `${rupiahToPoints(value).toFixed(2).replace(".", ",")} poin`;
}
