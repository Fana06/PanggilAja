import { useEffect, useMemo, useRef, useState } from "react";
import { api, formatCurrency } from "../services/api";
import { Alert, Button, ConfirmDialog } from "./UI";
import SchedulePicker from "./customer/SchedulePicker";
import { combineSchedule, scheduleError } from "../utils/bookingSchedule";
import {
  formatDistanceKm,
  roundTransportationBreakdown,
  UMY_AREA_PRESETS
} from "../utils/geography";

const ROOM_PRESETS = [
  { id: "3x3", label: "3 × 3 m", caption: "9 m² · Rp35.000", length: "3", width: "3" },
  { id: "3x4", label: "3 × 4 m", caption: "12 m² · Rp42.500", length: "3", width: "4" },
  { id: "4x4", label: "4 × 4 m", caption: "16 m² · Rp52.500", length: "4", width: "4" },
  { id: "4x5", label: "4 × 5 m", caption: "20 m² · Rp62.500", length: "4", width: "5" }
];

const emptyForm = {
  serviceAddress: "",
  serviceCity: "",
  customerArea: "",
  customerLat: null,
  customerLng: null,
  useManualDistance: false,
  scheduleDate: "",
  scheduleTime: "",
  notes: "",
  roomLength: "",
  roomWidth: "",
  transportationDistance: "",
  genderPreference: "",
  photoPermission: null,
  addons: {},
  approved: false
};

const cityPattern = /^[\p{L}\s.'-]+$/u;
const MAX_ADDON_QUANTITY = 100;

function numberError(value, { label, min, max }) {
  if (value === "" || value === null || value === undefined) return `${label} wajib diisi.`;
  const number = Number(value);
  if (!Number.isFinite(number)) return `${label} harus berupa angka.`;
  if (number < min) return `${label} minimal ${String(min).replace(".", ",")}.`;
  if (number > max) return `${label} maksimal ${max}.`;
  return "";
}

function calcAddonItemFee(addon, quantity) {
  if (quantity < 1) return 0;
  if (addon.additionalQuantity > 0) {
    if (quantity <= addon.unitQuantity) return Number(addon.unitPrice || 0);
    const extraBlocks = Math.ceil(Math.max(0, quantity - addon.unitQuantity) / addon.additionalQuantity);
    return Number(addon.unitPrice || 0) + Number(addon.additionalPrice || 0) * extraBlocks;
  }
  return Number(addon.unitPrice || 0) * quantity;
}

function formatAddonRate(addon) {
  const unitLabel = addon.unitLabel || "unit";
  const base = `${formatCurrency(addon.unitPrice)} / ${addon.unitQuantity > 1 ? `${addon.unitQuantity} ` : ""}${unitLabel}`;
  if (addon.additionalQuantity > 0 && Number(addon.additionalPrice) > 0) {
    return `${base}, lalu +${formatCurrency(addon.additionalPrice)} / ${addon.additionalQuantity} ${unitLabel} berikutnya`;
  }
  return base;
}

function matchPresetId(roomLength, roomWidth) {
  const l = Number(roomLength);
  const w = Number(roomWidth);
  if (!l || !w) return "";
  const hit = ROOM_PRESETS.find(
    (preset) => (Number(preset.length) === l && Number(preset.width) === w) || (Number(preset.length) === w && Number(preset.width) === l)
  );
  return hit ? hit.id : "custom";
}

/** Validasi seluruh formulir pemesanan; mengembalikan objek { namaField: pesan }. */
export function validateBookingForm(form, now = new Date()) {
  const errors = {};
  const address = form.serviceAddress.trim();
  if (!address) errors.serviceAddress = "Alamat layanan wajib diisi.";
  else if (address.length < 10) errors.serviceAddress = "Alamat minimal 10 karakter. Sertakan nama jalan dan nomor rumah.";

  const city = form.serviceCity.trim();
  if (!city) errors.serviceCity = "Kota / kabupaten wajib diisi.";
  else if (city.length < 2) errors.serviceCity = "Kota / kabupaten minimal 2 huruf.";
  else if (!cityPattern.test(city)) errors.serviceCity = "Gunakan huruf saja, contoh: Yogyakarta atau Kab. Bantul.";

  const hasCoords = form.customerLat !== null && form.customerLng !== null && Number.isFinite(Number(form.customerLat)) && Number.isFinite(Number(form.customerLng));
  if (form.useManualDistance) {
    const distance = numberError(form.transportationDistance, { label: "Jarak", min: 0, max: 1000 });
    if (distance) errors.transportationDistance = distance;
  } else if (!form.customerArea && !hasCoords) {
    errors.customerArea = "Pilih zona area lokasi atau aktifkan GPS agar jarak Mitra terhitung otomatis.";
  }

  const length = numberError(form.roomLength, { label: "Panjang kamar", min: 1, max: 100 });
  if (length) errors.roomLength = length;
  const width = numberError(form.roomWidth, { label: "Lebar kamar", min: 1, max: 100 });
  if (width) errors.roomWidth = width;

  const schedule = scheduleError(form.scheduleDate, form.scheduleTime, now);
  if (schedule) errors.schedule = schedule;

  if (!form.genderPreference) errors.genderPreference = "Pilih preferensi gender Mitra.";
  if (form.photoPermission === null) errors.photoPermission = "Pilih apakah Mitra boleh mengambil foto pekerjaan.";
  if (form.notes.length > 1000) errors.notes = "Catatan maksimal 1000 karakter.";
  if (Object.values(form.addons).some((quantity) => quantity !== "" && (!Number.isInteger(Number(quantity)) || Number(quantity) < 0 || Number(quantity) > MAX_ADDON_QUANTITY))) {
    errors.addons = `Jumlah add-on harus bilangan bulat 0–${MAX_ADDON_QUANTITY}.`;
  }
  if (!form.approved) errors.approved = "Centang persetujuan rincian biaya untuk melanjutkan.";
  return errors;
}

const fieldOrder = ["serviceAddress", "serviceCity", "customerArea", "transportationDistance", "roomLength", "roomWidth", "schedule", "genderPreference", "addons", "photoPermission", "notes", "approved"];

function FieldError({ id, message }) {
  if (!message) return null;
  return <span className="customer-field-error" id={id} role="alert">{message}</span>;
}

export default function BookingDialog({ service, addons = [], onClose, onCreated }) {
  const [form, setForm] = useState(emptyForm);
  const [baselineForm, setBaselineForm] = useState(emptyForm);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationHint, setLocationHint] = useState("");
  const [distanceEstimate, setDistanceEstimate] = useState(null);
  const [estimatingDistance, setEstimatingDistance] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const backdropRef = useRef(null);
  const scrollRef = useRef(null);

  const errors = validateBookingForm(form);
  const showError = (name) => (submitted || touched[name]) ? errors[name] : "";
  const touch = (name) => setTouched((current) => ({ ...current, [name]: true }));
  const update = (patch) => setForm((current) => ({ ...current, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(baselineForm);

  const requestClose = () => {
    if (saving) return;
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("panggilaja:modal-open"));
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const visualViewport = window.visualViewport;
    const setViewport = (height) => {
      backdropRef.current?.style.setProperty("--booking-viewport-height", `${height}px`);
      backdropRef.current?.style.setProperty("--booking-viewport-top", `${visualViewport?.offsetTop || 0}px`);
    };
    const updateViewport = () => setViewport(visualViewport.height);
    const updateWindowViewport = () => setViewport(window.innerHeight);
    if (visualViewport) {
      updateViewport();
      window.addEventListener("resize", updateWindowViewport);
      visualViewport.addEventListener("resize", updateViewport);
      visualViewport.addEventListener("scroll", updateViewport);
    }
    return () => {
      if (visualViewport) {
        window.removeEventListener("resize", updateWindowViewport);
        visualViewport.removeEventListener("resize", updateViewport);
        visualViewport.removeEventListener("scroll", updateViewport);
      }
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  // Escape menutup formulir (dengan konfirmasi bila sudah diisi).
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !document.querySelector(".confirm-dialog")) requestCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  // Prefill alamat & area kos tersimpan dari profil Customer saat dialog dibuka.
  useEffect(() => {
    let active = true;
    api("/profile")
      .then((res) => {
        if (!active || !res?.profile) return;
        const p = res.profile;
        const preset = UMY_AREA_PRESETS.find((item) => item.label === p.areaLabel);
        const prefill = {
          serviceAddress: p.address || "",
          serviceCity: p.city || preset?.city || "",
          customerArea: p.areaLabel || "",
          customerLat: p.latitude ?? preset?.latitude ?? null,
          customerLng: p.longitude ?? preset?.longitude ?? null
        };
        setBaselineForm((curr) => ({ ...curr, ...prefill }));
        setForm((curr) => ({
          ...curr,
          serviceAddress: curr.serviceAddress || prefill.serviceAddress,
          serviceCity: curr.serviceCity || prefill.serviceCity,
          customerArea: curr.customerArea || prefill.customerArea,
          customerLat: curr.customerLat ?? prefill.customerLat,
          customerLng: curr.customerLng ?? prefill.customerLng
        }));
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Estimasi jarak otomatis antara Mitra terdekat & lokasi Customer.
  useEffect(() => {
    if (form.useManualDistance) return;
    if (!form.customerArea && (form.customerLat === null || form.customerLng === null)) {
      setDistanceEstimate(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setEstimatingDistance(true);
      try {
        const scheduledAt = form.scheduleDate && form.scheduleTime
          ? combineSchedule(form.scheduleDate, form.scheduleTime).toISOString()
          : undefined;
        const res = await api("/bookings/estimate-distance", {
          method: "POST",
          body: {
            ...(form.customerLat !== null && form.customerLng !== null ? { customerLat: Number(form.customerLat), customerLng: Number(form.customerLng) } : {}),
            ...(form.customerArea ? { customerArea: form.customerArea } : {}),
            ...(form.serviceCity.trim() ? { serviceCity: form.serviceCity.trim() } : {}),
            ...(scheduledAt ? { scheduledAt } : {}),
            ...(form.genderPreference ? { genderPreference: form.genderPreference } : {})
          }
        });
        if (!cancelled) setDistanceEstimate(res);
      } catch {
        if (!cancelled) setDistanceEstimate(null);
      } finally {
        if (!cancelled) setEstimatingDistance(false);
      }
    }, 220);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [form.useManualDistance, form.customerArea, form.customerLat, form.customerLng, form.serviceCity, form.scheduleDate, form.scheduleTime, form.genderPreference]);

  const handleAreaSelect = (areaLabel) => {
    const preset = UMY_AREA_PRESETS.find((item) => item.label === areaLabel);
    setLocationHint("");
    update({
      customerArea: areaLabel,
      customerLat: preset?.latitude ?? null,
      customerLng: preset?.longitude ?? null,
      useManualDistance: false,
      ...(preset && !form.serviceCity.trim() ? { serviceCity: preset.city } : {})
    });
    touch("customerArea");
  };

  const detectGpsLocation = () => {
    if (!navigator.geolocation) {
      setLocationHint("Browser tidak mendukung deteksi GPS. Pilih Zona / Area kos terdekat.");
      return;
    }
    setLocating(true);
    setLocationHint("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        update({
          customerLat: Number(position.coords.latitude.toFixed(6)),
          customerLng: Number(position.coords.longitude.toFixed(6)),
          useManualDistance: false
        });
        touch("customerArea");
        setLocating(false);
        setLocationHint("Titik GPS terbaca. Estimasi jarak dihitung otomatis terhadap Mitra terdekat.");
      },
      () => {
        setLocating(false);
        setLocationHint("Izin lokasi ditolak atau GPS tidak tersedia. Pilih Zona / Area kos terdekat.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const roomArea = Number(form.roomLength || 0) * Number(form.roomWidth || 0);
  const activePreset = matchPresetId(form.roomLength, form.roomWidth);
  const roundingIncrement = Number(service.roundingIncrement ?? 500);
  const rawCleaningFee = Number(service.basePrice) + Number(service.areaRate) * roomArea;
  const baseCleaningFee = roomArea > 0
    ? Math.ceil(rawCleaningFee / roundingIncrement) * roundingIncrement
    : 0;

  const effectiveDistanceKm = form.useManualDistance
    ? Number(form.transportationDistance || 0)
    : Number(distanceEstimate?.distanceKm ?? 0);
  const transportBreakdown = useMemo(
    () => roundTransportationBreakdown(effectiveDistanceKm),
    [effectiveDistanceKm]
  );
  const transportationFee = form.useManualDistance
    ? transportBreakdown.fee
    : Number(distanceEstimate?.distanceFee ?? transportBreakdown.fee);

  const addonFee = addons.reduce((sum, addon) => {
    const quantity = Number(form.addons[addon.key] || 0);
    return sum + calcAddonItemFee(addon, quantity);
  }, 0);
  const totalEstimate = baseCleaningFee + addonFee + transportationFee;

  const setAddonQuantity = (key, value) => {
    const digits = String(value).replace(/[^\d]/g, "");
    const quantity = digits === "" ? "" : String(Math.min(MAX_ADDON_QUANTITY, Number(digits)));
    setForm((current) => ({ ...current, addons: { ...current.addons, [key]: quantity } }));
  };

  const focusFirstError = (currentErrors) => {
    const first = fieldOrder.find((name) => currentErrors[name]);
    if (!first) return;
    window.requestAnimationFrame(() => {
      const target = scrollRef.current?.querySelector(`[data-field="${first}"]`);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.querySelector("input, select, textarea, button:not(:disabled)")?.focus({ preventScroll: true });
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitted(true);
    const currentErrors = validateBookingForm(form);
    if (Object.keys(currentErrors).length) {
      setError("Masih ada data yang belum lengkap atau tidak valid. Periksa kolom bertanda merah.");
      focusFirstError(currentErrors);
      return;
    }
    const scheduledAt = combineSchedule(form.scheduleDate, form.scheduleTime);
    setSaving(true);
    try {
      const body = {
        serviceId: service.id,
        serviceAddress: form.serviceAddress.trim(),
        serviceCity: form.serviceCity.trim(),
        notes: form.notes.trim(),
        scheduledAt: scheduledAt.toISOString(),
        roomLength: Number(form.roomLength),
        roomWidth: Number(form.roomWidth),
        ...(form.customerArea ? { customerArea: form.customerArea } : {}),
        ...(form.customerLat !== null && form.customerLng !== null ? { customerLat: Number(form.customerLat), customerLng: Number(form.customerLng) } : {}),
        ...(form.useManualDistance && form.transportationDistance !== "" ? { transportationDistance: Number(form.transportationDistance) } : {}),
        genderPreference: form.genderPreference,
        photoPermission: form.photoPermission,
        approved: form.approved,
        addons: Object.entries(form.addons).filter(([, quantity]) => Number(quantity) > 0).map(([key, quantity]) => ({ key, quantity: Number(quantity) }))
      };
      const result = await api("/bookings", { method: "POST", body });
      onCreated(result);
    } catch (err) {
      setError(err.message);
      scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } finally { setSaving(false); }
  };

  const inputProps = (name) => ({
    onBlur: () => touch(name),
    "aria-invalid": showError(name) ? true : undefined,
    "aria-describedby": showError(name) ? `booking-${name}-error` : undefined
  });

  return <div ref={backdropRef} className="modal-backdrop booking-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose(); }}>
    <section className="modal-card booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
      <div className="modal-header"><div><div className="eyebrow">BUAT PEMESANAN</div><h2 id="booking-modal-title">{service.title}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir pemesanan" onClick={requestClose} disabled={saving}>×</button></div>
      <form className="booking-form" onSubmit={submit} noValidate>
        <div className="booking-form-scroll form-stack" ref={scrollRef}>
          <Alert type="error">{error}</Alert>

          <fieldset className="booking-section">
            <legend><span>1</span>Lokasi layanan &amp; jarak otomatis</legend>
            <label className="field-label" data-field="serviceAddress"><span>Alamat lengkap <span className="required-indicator">*</span></span>
              <textarea rows={2} maxLength={300} value={form.serviceAddress} onChange={(e) => update({ serviceAddress: e.target.value })} placeholder="Contoh: Jl. Brawijaya Tamantirto Gg. Teratai No. 8, Kasihan" autoComplete="street-address" {...inputProps("serviceAddress")} />
              <FieldError id="booking-serviceAddress-error" message={showError("serviceAddress")} />
            </label>
            <label className="field-label" data-field="serviceCity"><span>Kota / Kabupaten <span className="required-indicator">*</span></span>
              <input value={form.serviceCity} onChange={(e) => update({ serviceCity: e.target.value })} placeholder="Contoh: Bantul atau Yogyakarta" maxLength={80} autoComplete="address-level2" {...inputProps("serviceCity")} />
              <FieldError id="booking-serviceCity-error" message={showError("serviceCity")} />
            </label>

            {!form.useManualDistance ? (
              <div className="booking-location-box" data-field="customerArea">
                <label className="field-label">
                  <span>Zona / area kos (sekitar UMY) <span className="required-indicator">*</span></span>
                  <div className="geo-coord-bar">
                    <select value={form.customerArea} onChange={(e) => handleAreaSelect(e.target.value)} {...inputProps("customerArea")}>
                      <option value="">Pilih zona / area lokasi kos...</option>
                      {UMY_AREA_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.label}>{preset.label} ({preset.city})</option>
                      ))}
                    </select>
                    <Button type="button" variant="secondary" onClick={detectGpsLocation} loading={locating} loadingLabel="Mencari GPS...">
                      Gunakan GPS
                    </Button>
                  </div>
                  <FieldError id="booking-customerArea-error" message={showError("customerArea")} />
                </label>

                {locationHint && <small className="booking-field-hint">{locationHint}</small>}

                {(estimatingDistance || distanceEstimate) && (
                  <div className="distance-estimate-card" role="status">
                    <div className="distance-estimate-header">
                      <strong>
                        {estimatingDistance
                          ? "Menghitung jarak otomatis ke Mitra terdekat..."
                          : `Estimasi jarak: ${formatDistanceKm(distanceEstimate?.distanceKm)}`}
                      </strong>
                      {!estimatingDistance && distanceEstimate && (
                        <span className="distance-fee-pill">
                          {transportationFee > 0 ? `+${formatCurrency(transportationFee)}` : "Gratis ongkos"}
                        </span>
                      )}
                    </div>
                    {!estimatingDistance && distanceEstimate && (
                      <div className="distance-estimate-meta">
                        <span>
                          {distanceEstimate.nearestMitraArea
                            ? `Basis Mitra terdekat: ${distanceEstimate.nearestMitraArea} (${distanceEstimate.matchedCount || 0} Mitra cocok)`
                            : "Menggunakan acuan jarak kampus UMY (belum ada Mitra aktif di jadwal ini)"}
                        </span>
                        <small>
                          2 km pertama gratis · Kelebihan {String(transportBreakdown.extraKm).replace(".", ",")} km → dibulatkan {transportBreakdown.roundedExtraKm} km (&lt;0,5 km ke bawah, ≥0,5 km ke atas) × Rp2.000 = {formatCurrency(transportationFee)} (100% untuk Mitra).
                        </small>
                      </div>
                    )}
                  </div>
                )}

                <button type="button" className="text-link-button" onClick={() => update({ useManualDistance: true })}>
                  Lokasi tidak ada di daftar? Hitung estimasi jarak manual
                </button>
              </div>
            ) : (
              <div className="booking-location-box" data-field="transportationDistance">
                <label className="field-label">
                  <span>Perkiraan jarak manual dari Mitra <span className="required-indicator">*</span></span>
                  <span className="input-suffix"><input type="number" inputMode="decimal" min="0" max="1000" step="0.1" value={form.transportationDistance} onChange={(e) => update({ transportationDistance: e.target.value })} placeholder="2.5" {...inputProps("transportationDistance")} /><span>km</span></span>
                  <small className="booking-field-hint">
                    2 km pertama gratis · Kelebihan {String(transportBreakdown.extraKm).replace(".", ",")} km → dibulatkan {transportBreakdown.roundedExtraKm} km × Rp2.000 = {formatCurrency(transportationFee)}.
                  </small>
                  <FieldError id="booking-transportationDistance-error" message={showError("transportationDistance")} />
                </label>
                <button type="button" className="text-link-button" onClick={() => update({ useManualDistance: false, transportationDistance: "" })}>
                  Kembali ke hitung jarak otomatis (Area / GPS)
                </button>
              </div>
            )}
          </fieldset>

          <fieldset className="booking-section">
            <legend><span>2</span>Ukuran ruangan</legend>
            <div className="room-preset-group" role="group" aria-label="Pilih ukuran kamar cepat">
              <span className="field-label"><span>Pilihan ukuran cepat</span></span>
              <div className="room-preset-grid">
                {ROOM_PRESETS.map((preset) => (
                  <button
                    type="button"
                    key={preset.id}
                    className={`room-preset-chip ${activePreset === preset.id ? "selected" : ""}`}
                    onClick={() => {
                      update({ roomLength: preset.length, roomWidth: preset.width });
                      touch("roomLength");
                      touch("roomWidth");
                    }}
                  >
                    <strong>{preset.label}</strong>
                    <small>{preset.caption}</small>
                  </button>
                ))}
                <button
                  type="button"
                  className={`room-preset-chip ${activePreset === "custom" ? "selected" : ""}`}
                  onClick={() => scrollRef.current?.querySelector('[data-field="roomLength"] input')?.focus()}
                >
                  <strong>Isi sendiri</strong>
                  <small>Panjang × lebar</small>
                </button>
              </div>
            </div>
            <div className="booking-grid-two">
              <label className="field-label" data-field="roomLength"><span>Panjang kamar <span className="required-indicator">*</span></span>
                <span className="input-suffix"><input type="number" inputMode="decimal" min="1" max="100" step="0.1" value={form.roomLength} onChange={(e) => update({ roomLength: e.target.value })} placeholder="4" {...inputProps("roomLength")} /><span>m</span></span>
                <FieldError id="booking-roomLength-error" message={showError("roomLength")} />
              </label>
              <label className="field-label" data-field="roomWidth"><span>Lebar kamar <span className="required-indicator">*</span></span>
                <span className="input-suffix"><input type="number" inputMode="decimal" min="1" max="100" step="0.1" value={form.roomWidth} onChange={(e) => update({ roomWidth: e.target.value })} placeholder="3" {...inputProps("roomWidth")} /><span>m</span></span>
                <FieldError id="booking-roomWidth-error" message={showError("roomWidth")} />
              </label>
            </div>
            {roomArea > 0 && !errors.roomLength && !errors.roomWidth && (
              <small className="booking-area-note">
                Luas ruangan: <strong>{roomArea.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m²</strong> · Tarif dasar {formatCurrency(service.basePrice)} + {formatCurrency(service.areaRate)}/m² (dibulatkan ke kelipatan Rp{roundingIncrement}).
              </small>
            )}
            <small className="booking-field-hint">
              Jika saat pengecekan di lokasi ukuran kamar berbeda (&gt; 1 m²) atau ada add-on tambahan, Mitra akan mengonfirmasi selisihnya sebelum mulai bekerja.
            </small>
          </fieldset>

          <fieldset className="booking-section" data-field="schedule">
            <legend><span>3</span>Jadwal layanan <span className="required-indicator">*</span></legend>
            <SchedulePicker
              date={form.scheduleDate}
              time={form.scheduleTime}
              disabled={saving}
              error={showError("schedule")}
              onChange={({ date, time }) => { update({ scheduleDate: date, scheduleTime: time }); if (time) touch("schedule"); }}
            />
            <FieldError id="booking-schedule-error" message={showError("schedule")} />
          </fieldset>

          <fieldset className="booking-section">
            <legend><span>4</span>Preferensi</legend>
            <label className="field-label" data-field="genderPreference"><span>Preferensi gender Mitra <span className="required-indicator">*</span></span>
              <select value={form.genderPreference} onChange={(e) => { update({ genderPreference: e.target.value }); touch("genderPreference"); }} {...inputProps("genderPreference")}><option value="">Pilih preferensi</option><option value="ANY">Tidak ada preferensi</option><option value="MALE">Mitra laki-laki</option><option value="FEMALE">Mitra perempuan</option></select>
              <FieldError id="booking-genderPreference-error" message={showError("genderPreference")} />
            </label>

            <div className="booking-choice-group" data-field="photoPermission" role="radiogroup" aria-labelledby="photo-permission-label">
              <span className="field-label" id="photo-permission-label"><span>Izin Mitra memfoto hasil pekerjaan <span className="required-indicator">*</span></span></span>
              <div className="booking-choice-cards">
                <label className={`booking-choice ${form.photoPermission === true ? "selected" : ""}`}><input type="radio" name="photoPermission" checked={form.photoPermission === true} onChange={() => { update({ photoPermission: true }); touch("photoPermission"); }} /><span><strong>Boleh difoto</strong><small>Bukti pekerjaan dikirim ke Anda</small></span></label>
                <label className={`booking-choice ${form.photoPermission === false ? "selected" : ""}`}><input type="radio" name="photoPermission" checked={form.photoPermission === false} onChange={() => { update({ photoPermission: false }); touch("photoPermission"); }} /><span><strong>Tidak boleh</strong><small>Privasi ruangan lebih terjaga</small></span></label>
              </div>
              <FieldError id="booking-photoPermission-error" message={showError("photoPermission")} />
            </div>

            {addons.length > 0 && <div className="booking-addons" data-field="addons">
              <span className="field-label"><span>Layanan tambahan <span className="field-optional">(opsional)</span></span></span>
              {addons.map((addon) => {
                const quantity = Number(form.addons[addon.key] || 0);
                const itemSubtotal = calcAddonItemFee(addon, quantity);
                return <div className={`booking-addon ${quantity > 0 ? "selected" : ""}`} key={addon.key}>
                  <div className="booking-addon-copy">
                    <strong>{addon.name}</strong>
                    {addon.description && <small>{addon.description}</small>}
                    <small className="booking-addon-price">
                      {formatAddonRate(addon)}
                      {quantity > 0 && ` · Dipilih: ${formatCurrency(itemSubtotal)}`}
                    </small>
                    {addon.conditions && <small className="booking-addon-conditions">Ketentuan: {addon.conditions}</small>}
                  </div>
                  <div className="quantity-stepper">
                    <button type="button" onClick={() => setAddonQuantity(addon.key, Math.max(0, quantity - 1))} disabled={quantity < 1 || saving} aria-label={`Kurangi ${addon.name}`}>−</button>
                    <input type="text" inputMode="numeric" pattern="[0-9]*" value={form.addons[addon.key] ?? ""} placeholder="0" onChange={(e) => setAddonQuantity(addon.key, e.target.value)} aria-label={`Jumlah ${addon.name}`} />
                    <button type="button" onClick={() => setAddonQuantity(addon.key, quantity + 1)} disabled={quantity >= MAX_ADDON_QUANTITY || saving} aria-label={`Tambah ${addon.name}`}>+</button>
                  </div>
                </div>;
              })}
              <FieldError id="booking-addons-error" message={errors.addons} />
            </div>}

            <label className="field-label" data-field="notes"><span>Catatan untuk Mitra <span className="field-optional">(opsional)</span></span>
              <textarea rows={3} maxLength={1000} value={form.notes} onChange={(e) => update({ notes: e.target.value })} placeholder="Contoh: ada hewan peliharaan, parkir di depan pagar hijau..." />
              <small className="booking-char-count">{form.notes.length}/1000</small>
            </label>
          </fieldset>

          <section className="booking-cost-breakdown" aria-label="Rincian biaya">
            <h3>Rincian biaya</h3>
            <dl>
              <div><dt>Tarif bersih kamar{roomArea > 0 ? ` (${roomArea.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m²)` : ""}</dt><dd>{formatCurrency(baseCleaningFee)}</dd></div>
              <div><dt>Layanan tambahan</dt><dd>{formatCurrency(addonFee)}</dd></div>
              <div><dt>Ongkos perjalanan ({effectiveDistanceKm > 0 ? formatDistanceKm(effectiveDistanceKm) : "otomatis"})</dt><dd>{formatCurrency(transportationFee)}</dd></div>
              <div className="booking-cost-perk"><dt>Proteksi Dasar PanggilAja (maks. Rp500.000)</dt><dd>Gratis</dd></div>
              <div className="booking-cost-total"><dt>Total estimasi</dt><dd>{formatCurrency(totalEstimate)}</dd></div>
            </dl>
          </section>
          <div data-field="approved">
            <label className="check-label booking-approval"><input type="checkbox" checked={form.approved} onChange={(e) => { update({ approved: e.target.checked }); touch("approved"); }} aria-invalid={showError("approved") ? true : undefined} /> <span>Saya sudah memeriksa data dan menyetujui rincian biaya. <span className="required-indicator">*</span></span></label>
            <FieldError id="booking-approved-error" message={showError("approved")} />
          </div>
          <div className="inline-note"><span>ⓘ</span> Pembayaran dilakukan manual (QRIS/transfer). Setelah memesan, unggah foto bukti pembayaran di menu Pesanan Saya.</div>
        </div>
        <div className="booking-form-footer">
          <div className="booking-footer-total"><small>Total estimasi</small><strong>{roomArea > 0 ? formatCurrency(totalEstimate) : "—"}</strong></div>
          <div className="booking-footer-actions">
            <Button variant="secondary" className="booking-cancel-button" onClick={requestClose} disabled={saving}>Batal</Button>
            <Button type="submit" loading={saving} loadingLabel="Mengirim...">Pesan Sekarang</Button>
          </div>
        </div>
      </form>
    </section>
    {confirmDiscard && <ConfirmDialog
      title="Batalkan pengisian pesanan?"
      description="Data yang sudah Anda isi akan hilang."
      confirmLabel="Ya, batalkan"
      cancelLabel="Lanjut mengisi"
      danger
      onCancel={() => setConfirmDiscard(false)}
      onConfirm={() => { setConfirmDiscard(false); onClose(); }}
    />}
  </div>;
}
