import test from "node:test";
import assert from "node:assert/strict";
import {
  UMY_AREA_PRESETS,
  computeMitraDistanceKm,
  findNearestPreset,
  haversineDistanceKm,
  resolveLocationPoint,
  reverseGeocodeCoordinates
} from "../src/utils/geography.js";
import { sortMatchingCandidates } from "../src/utils/bookingMatching.js";

test("haversine computes accurate distance between UMY campus and Yogyakarta city", () => {
  const umy = UMY_AREA_PRESETS.find((p) => p.id === "umy-kampus");
  const jogja = UMY_AREA_PRESETS.find((p) => p.id === "kota-yogyakarta");
  const km = haversineDistanceKm(umy.latitude, umy.longitude, jogja.latitude, jogja.longitude);
  assert.ok(km >= 4 && km <= 7, `Expected 4-7 km between UMY and Malioboro, got ${km}`);
  assert.equal(haversineDistanceKm(0, 0, umy.latitude, umy.longitude), null);
});

test("resolveLocationPoint resolves GPS coordinates and falls back to UMY area presets", () => {
  const gps = resolveLocationPoint({ latitude: -7.81, longitude: 110.32 });
  assert.equal(gps.source, "EXACT_COORDS");

  const area = resolveLocationPoint({ areaLabel: "Tamantirto Selatan / Brajan" });
  assert.equal(area.source, "AREA_PRESET");
  assert.ok(Math.abs(area.latitude - -7.8172) < 0.01);
});

test("computeMitraDistanceKm calculates automatic distance and prioritizes nearest candidate", () => {
  const customerPoint = resolveLocationPoint({ areaLabel: "Kampus Terpadu UMY / Geblagan" });
  const nearDist = computeMitraDistanceKm(customerPoint, { areaLabel: "Tamantirto Utara / Kasihan" });
  const farDist = computeMitraDistanceKm(customerPoint, { areaLabel: "Sleman / Condongcatur" });
  assert.ok(nearDist.distanceKm < 2);
  assert.ok(farDist.distanceKm > 8);

  const ordered = sortMatchingCandidates([
    { id: "far", distanceKm: farDist.distanceKm, ratingCount: 10, ratingAverage: 5, activeBookingCount: 0, createdAt: "2026-01-01T00:00:00Z" },
    { id: "near", distanceKm: nearDist.distanceKm, ratingCount: 1, ratingAverage: 4.2, activeBookingCount: 1, createdAt: "2026-01-02T00:00:00Z" }
  ]);
  assert.deepEqual(ordered.map((c) => c.id), ["near", "far"]);
});

test("findNearestPreset and reverseGeocodeCoordinates format street and fall back safely", async () => {
  const nearest = findNearestPreset(-7.8099, 110.3216);
  assert.equal(nearest.preset.id, "umy-kampus");

  const mocked = await reverseGeocodeCoordinates(-7.81, 110.3216, async () => ({
    ok: true,
    async json() {
      return {
        address: {
          road: "Jalan Brawijaya",
          house_number: "12",
          village: "Tamantirto",
          city_district: "Kasihan",
          county: "Kabupaten Bantul"
        }
      };
    }
  }));
  assert.equal(mocked.source, "NOMINATIM");
  assert.match(mocked.address, /Jalan Brawijaya No\. 12, Tamantirto, Kasihan/);
  assert.equal(mocked.city, "Bantul");

  const fallback = await reverseGeocodeCoordinates(-7.81, 110.3216, async () => {
    throw new Error("network down");
  });
  assert.equal(fallback.source, "PRESET_FALLBACK");
  assert.equal(fallback.city, "Bantul");
});
