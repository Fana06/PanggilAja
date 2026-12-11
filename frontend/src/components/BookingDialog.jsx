import { useState } from "react";
import { api, formatCurrency } from "../services/api";
import { Alert, Button } from "./UI";

export default function BookingDialog({ service, onClose, onCreated }) {
  const [form, setForm] = useState({ serviceAddress: "", scheduledAt: "", notes: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const submit = async (event) => {
    event.preventDefault(); setError(""); setSaving(true);
    try {
      const body = {
        serviceId: service.id,
        serviceAddress: form.serviceAddress,
        notes: form.notes,
        scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null
      };
      const result = await api("/bookings", { method: "POST", body });
      onCreated(result.message);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  };
  return <div className="modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="booking-modal-title">
      <div className="modal-header"><div><div className="eyebrow">BUAT PEMESANAN</div><h2 id="booking-modal-title">{service.title}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir pemesanan" onClick={onClose} disabled={saving}>×</button></div>
      <div className="booking-quote"><span>{service.mitraName}</span><strong>{formatCurrency(service.price)}</strong></div>
      <Alert type="error">{error}</Alert>
      <form className="form-stack" onSubmit={submit}>
        <label className="field-label">Alamat layanan<textarea rows={2} value={form.serviceAddress} onChange={(e) => setForm({ ...form, serviceAddress: e.target.value })} placeholder="Masukkan alamat lengkap lokasi layanan" required minLength={5} /></label>
        <label className="field-label">Jadwal yang diinginkan <span className="field-optional">(opsional)</span><input type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} /></label>
        <label className="field-label">Catatan untuk mitra <span className="field-optional">(opsional)</span><textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Jelaskan kebutuhan atau detail tambahan..." /></label>
        <div className="inline-note"><span>ⓘ</span> Pemesanan akan dikirim ke mitra. Pembayaran belum diproses di prototype ini.</div>
        <div className="form-actions"><Button variant="secondary" onClick={onClose} disabled={saving}>Kembali</Button><Button type="submit" loading={saving} loadingLabel="Mengirim pesanan...">Konfirmasi Pesanan</Button></div>
      </form>
    </section>
  </div>;
}
