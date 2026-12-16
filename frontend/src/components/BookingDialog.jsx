import { useEffect, useRef, useState } from "react";
import { api, formatCurrency } from "../services/api";
import { Alert, Button } from "./UI";

export default function BookingDialog({ service, addons = [], onClose, onCreated }) {
  const [form, setForm] = useState({
    serviceAddress: "", serviceCity: "", scheduledAt: "", notes: "", roomLength: "", roomWidth: "",
    transportationDistance: "", genderPreference: "", photoPermission: null,
    addons: {}, approved: false
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const backdropRef = useRef(null);
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const visualViewport = window.visualViewport;
    if (!visualViewport) {
      return () => { document.body.style.overflow = previousOverflow; };
    }
    const setViewport = (height) => {
      backdropRef.current?.style.setProperty("--booking-viewport-height", `${height}px`);
      backdropRef.current?.style.setProperty("--booking-viewport-top", `${visualViewport.offsetTop}px`);
    };
    const updateViewport = () => setViewport(visualViewport.height);
    const updateWindowViewport = () => setViewport(window.innerHeight);
    updateViewport();
    window.addEventListener("resize", updateWindowViewport);
    visualViewport.addEventListener("resize", updateViewport);
    visualViewport.addEventListener("scroll", updateViewport);
    return () => {
      window.removeEventListener("resize", updateWindowViewport);
      visualViewport.removeEventListener("resize", updateViewport);
      visualViewport.removeEventListener("scroll", updateViewport);
      document.body.style.overflow = previousOverflow;
    };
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
  const submit = async (event) => {
    event.preventDefault(); setError("");
    if (form.photoPermission === null) {
      setError("Pilih apakah Mitra diizinkan mengambil foto pekerjaan.");
      return;
    }
    setSaving(true);
    try {
      const body = {
        serviceId: service.id,
        serviceAddress: form.serviceAddress,
        serviceCity: form.serviceCity,
        notes: form.notes,
        scheduledAt: new Date(form.scheduledAt).toISOString(),
        roomLength: Number(form.roomLength),
        roomWidth: Number(form.roomWidth),
        transportationDistance: Number(form.transportationDistance),
        genderPreference: form.genderPreference,
        photoPermission: form.photoPermission,
        approved: form.approved,
        addons: Object.entries(form.addons).filter(([, quantity]) => Number(quantity) > 0).map(([key, quantity]) => ({ key, quantity: Number(quantity) }))
      };
      const result = await api("/bookings", { method: "POST", body });
      onCreated(result.message, result.matchingStatus);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };
  return <div ref={backdropRef} className="modal-backdrop booking-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal-card booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
      <div className="modal-header"><div><div className="eyebrow">BUAT PEMESANAN</div><h2 id="booking-modal-title">{service.title}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir pemesanan" onClick={onClose} disabled={saving}>×</button></div>
      <div className="booking-quote"><span>Estimasi biaya layanan</span><strong>{roomArea ? formatCurrency(totalEstimate) : "Masukkan ukuran kamar"}</strong></div>
      <Alert type="error">{error}</Alert>
      <form className="booking-form" onSubmit={submit}>
        <div className="booking-form-scroll form-stack">
          <label className="field-label">Alamat layanan <span className="required-indicator">*</span><textarea rows={2} maxLength={300} value={form.serviceAddress} onChange={(e) => setForm({ ...form, serviceAddress: e.target.value })} placeholder="Masukkan alamat lengkap lokasi layanan" required minLength={5} /></label>
          <label className="field-label">Kota / Kabupaten layanan <span className="required-indicator">*</span><input value={form.serviceCity} onChange={(e) => setForm({ ...form, serviceCity: e.target.value })} placeholder="Contoh: Yogyakarta" required minLength={2} maxLength={80} /></label>
          <div className="form-grid-three">
            <label className="field-label">Panjang kamar (m) <span className="required-indicator">*</span><input type="number" min="1" max="100" step="0.1" value={form.roomLength} onChange={(e) => setForm({ ...form, roomLength: e.target.value })} required /></label>
            <label className="field-label">Lebar kamar (m) <span className="required-indicator">*</span><input type="number" min="1" max="100" step="0.1" value={form.roomWidth} onChange={(e) => setForm({ ...form, roomWidth: e.target.value })} required /></label>
            <label className="field-label">Jarak transportasi (km) <span className="required-indicator">*</span><input type="number" min="0" max="1000" step="0.1" value={form.transportationDistance} onChange={(e) => setForm({ ...form, transportationDistance: e.target.value })} required /></label>
          </div>
          <label className="field-label">Preferensi gender Mitra <span className="required-indicator">*</span><select value={form.genderPreference} onChange={(e) => setForm({ ...form, genderPreference: e.target.value })} required><option value="">Pilih preferensi</option><option value="ANY">Tidak ada preferensi</option><option value="MALE">Mitra laki-laki</option><option value="FEMALE">Mitra perempuan</option></select></label>
          {addons.length > 0 && <fieldset className="form-stack"><legend className="field-label">Add-on <span className="field-optional">(opsional; isi jumlah jika memilih)</span></legend>{addons.map((addon) => <label className="field-label" key={addon.key}>{addon.name}<small>{addon.description}</small><input type="number" min="0" max="100" value={form.addons[addon.key] ?? ""} onChange={(e) => setForm((current) => ({ ...current, addons: { ...current.addons, [addon.key]: e.target.value } }))} aria-label={`Jumlah ${addon.name}`} /></label>)}</fieldset>}
          <fieldset className="form-stack booking-photo-permission"><legend className="field-label">Izin pengambilan foto <span className="required-indicator">*</span></legend><label className="check-label"><input type="radio" name="photoPermission" checked={form.photoPermission === true} onChange={() => setForm({ ...form, photoPermission: true })} required /> Saya mengizinkan foto pekerjaan</label><label className="check-label"><input type="radio" name="photoPermission" checked={form.photoPermission === false} onChange={() => setForm({ ...form, photoPermission: false })} required /> Saya tidak mengizinkan foto pekerjaan</label></fieldset>
          <label className="field-label">Jadwal yang diinginkan <span className="required-indicator">*</span><input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000 + 60000).toISOString().slice(0, 16)} required /></label>
          <label className="field-label">Catatan untuk mitra <span className="field-optional">(opsional)</span><textarea rows={3} maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Jelaskan kebutuhan atau detail tambahan..." /></label>
          <section className="booking-cost-breakdown" aria-label="Rincian biaya">
            <h3>Rincian biaya</h3>
            <dl>
              <div><dt>Tarif bersih kamar</dt><dd>{formatCurrency(baseCleaningFee)}</dd></div>
              <div><dt>Add-on</dt><dd>{formatCurrency(addonFee)}</dd></div>
              <div><dt>Ongkos perjalanan</dt><dd>{formatCurrency(transportationFee)}</dd></div>
              <div><dt>Diskon voucher</dt><dd>{formatCurrency(0)}</dd></div>
              <div className="booking-cost-total"><dt>Total estimasi</dt><dd>{formatCurrency(totalEstimate)}</dd></div>
            </dl>
          </section>
          <label className="check-label"><input type="checkbox" checked={form.approved} onChange={(e) => setForm({ ...form, approved: e.target.checked })} required /> Saya menyetujui rincian biaya dan membuat pesanan <span className="required-indicator">*</span></label>
          <div className="inline-note"><span>ⓘ</span> Pembayaran dilakukan manual sebagai prototipe. Admin harus memverifikasi bukti transfer atau QRIS.</div>
        </div>
        <div className="form-actions booking-form-footer"><Button variant="secondary" onClick={onClose} disabled={saving}>Kembali</Button><Button type="submit" loading={saving} loadingLabel="Mengirim pesanan..." disabled={!form.approved}>Konfirmasi Pesanan</Button></div>
      </form>
    </section>
  </div>;
}
