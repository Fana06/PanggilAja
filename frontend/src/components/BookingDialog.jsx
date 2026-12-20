import { useEffect, useRef, useState } from "react";
import { api, formatCurrency } from "../services/api";
import { Alert, Button, ConfirmDialog } from "./UI";
import SchedulePicker from "./customer/SchedulePicker";
import { combineSchedule, scheduleError } from "../utils/bookingSchedule";

const emptyForm = {
  serviceAddress: "", serviceCity: "", scheduleDate: "", scheduleTime: "", notes: "", roomLength: "", roomWidth: "",
  transportationDistance: "", genderPreference: "", photoPermission: null,
  addons: {}, approved: false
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

/** Validasi seluruh formulir pemesanan; mengembalikan objek { namaField: pesan }. */
export function validateBookingForm(form, now = new Date()) {
  const errors = {};
  const address = form.serviceAddress.trim();
  if (!address) errors.serviceAddress = "Alamat layanan wajib diisi.";
  else if (address.length < 10) errors.serviceAddress = "Alamat minimal 10 karakter. Sertakan nama jalan dan nomor rumah.";

  const city = form.serviceCity.trim();
  if (!city) errors.serviceCity = "Kota / kabupaten wajib diisi.";
  else if (city.length < 2) errors.serviceCity = "Kota / kabupaten minimal 2 huruf.";
  else if (!cityPattern.test(city)) errors.serviceCity = "Gunakan huruf saja, contoh: Yogyakarta atau Kab. Sleman.";

  const length = numberError(form.roomLength, { label: "Panjang kamar", min: 1, max: 100 });
  if (length) errors.roomLength = length;
  const width = numberError(form.roomWidth, { label: "Lebar kamar", min: 1, max: 100 });
  if (width) errors.roomWidth = width;
  const distance = numberError(form.transportationDistance, { label: "Jarak", min: 0, max: 1000 });
  if (distance) errors.transportationDistance = distance;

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

const fieldOrder = ["serviceAddress", "serviceCity", "roomLength", "roomWidth", "transportationDistance", "schedule", "genderPreference", "addons", "photoPermission", "notes", "approved"];

function FieldError({ id, message }) {
  if (!message) return null;
  return <span className="customer-field-error" id={id} role="alert">{message}</span>;
}

export default function BookingDialog({ service, addons = [], onClose, onCreated }) {
  const [form, setForm] = useState(emptyForm);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const backdropRef = useRef(null);
  const scrollRef = useRef(null);

  const errors = validateBookingForm(form);
  const showError = (name) => (submitted || touched[name]) ? errors[name] : "";
  const touch = (name) => setTouched((current) => ({ ...current, [name]: true }));
  const update = (patch) => setForm((current) => ({ ...current, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(emptyForm);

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

  const roomArea = Number(form.roomLength || 0) * Number(form.roomWidth || 0);
  const roundingIncrement = Number(service.roundingIncrement ?? 500);
  const rawCleaningFee = Number(service.basePrice) + Number(service.areaRate) * roomArea;
  const baseCleaningFee = roomArea > 0
    ? Math.ceil(rawCleaningFee / roundingIncrement) * roundingIncrement
    : 0;
  const distance = Number(form.transportationDistance || 0);
  const beyondTwo = Math.max(0, distance - 2);
  const roundedBeyond = beyondTwo - Math.floor(beyondTwo) >= 0.5
    ? Math.ceil(beyondTwo)
    : Math.floor(beyondTwo);
  const transportationFee = distance <= 2 ? 0 : roundedBeyond * 2000;
  const addonFee = addons.reduce((sum, addon) => {
    const quantity = Number(form.addons[addon.key] || 0);
    if (quantity < 1) return sum;
    let fee = Number(addon.unitPrice || 0);
    if (addon.additionalQuantity > 0) {
      fee += Number(addon.additionalPrice || 0) * Math.ceil(Math.max(0, quantity - addon.unitQuantity) / addon.additionalQuantity);
      if (quantity <= addon.unitQuantity) fee = Number(addon.unitPrice || 0);
    } else {
      fee *= quantity;
    }
    return sum + fee;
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
        transportationDistance: Number(form.transportationDistance),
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
            <legend><span>1</span>Lokasi layanan</legend>
            <label className="field-label" data-field="serviceAddress"><span>Alamat lengkap <span className="required-indicator">*</span></span>
              <textarea rows={2} maxLength={300} value={form.serviceAddress} onChange={(e) => update({ serviceAddress: e.target.value })} placeholder="Contoh: Jl. Kaliurang Km 5 No. 12, RT 03/RW 04" autoComplete="street-address" {...inputProps("serviceAddress")} />
              <FieldError id="booking-serviceAddress-error" message={showError("serviceAddress")} />
            </label>
            <label className="field-label" data-field="serviceCity"><span>Kota / Kabupaten <span className="required-indicator">*</span></span>
              <input value={form.serviceCity} onChange={(e) => update({ serviceCity: e.target.value })} placeholder="Contoh: Yogyakarta" maxLength={80} autoComplete="address-level2" {...inputProps("serviceCity")} />
              <FieldError id="booking-serviceCity-error" message={showError("serviceCity")} />
            </label>
          </fieldset>

          <fieldset className="booking-section">
            <legend><span>2</span>Detail ruangan</legend>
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
            {roomArea > 0 && !errors.roomLength && !errors.roomWidth && <small className="booking-area-note">Luas ruangan: <strong>{roomArea.toLocaleString("id-ID", { maximumFractionDigits: 2 })} m²</strong></small>}
            <label className="field-label" data-field="transportationDistance"><span>Jarak lokasi dari Mitra <span className="required-indicator">*</span></span>
              <span className="input-suffix"><input type="number" inputMode="decimal" min="0" max="1000" step="0.1" value={form.transportationDistance} onChange={(e) => update({ transportationDistance: e.target.value })} placeholder="0" {...inputProps("transportationDistance")} /><span>km</span></span>
              <small className="booking-field-hint">Gratis ongkos untuk 2 km pertama, selanjutnya Rp2.000/km.</small>
              <FieldError id="booking-transportationDistance-error" message={showError("transportationDistance")} />
            </label>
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
                return <div className={`booking-addon ${quantity > 0 ? "selected" : ""}`} key={addon.key}>
                  <div className="booking-addon-copy"><strong>{addon.name}</strong>{addon.description && <small>{addon.description}</small>}<small className="booking-addon-price">{formatCurrency(addon.unitPrice)}</small></div>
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
              <div><dt>Ongkos perjalanan</dt><dd>{formatCurrency(transportationFee)}</dd></div>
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
