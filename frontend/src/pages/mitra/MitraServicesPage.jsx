import { useEffect, useState } from "react";
import { api, formatCurrency } from "../../services/api";
import { Alert, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

const emptyForm = { title: "", description: "", categoryId: "", price: "", estimatedMinutes: 60, serviceArea: "" };

export default function MitraServicesPage() {
  const [services, setServices] = useState([]);
  const [categories, setCategories] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyServiceId, setBusyServiceId] = useState(null);
  const [deactivatingService, setDeactivatingService] = useState(null);
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    const [serviceResult, categoryResult] = await Promise.all([api("/services/mine"), api("/services/categories")]);
    setServices(serviceResult.services);
    setCategories(categoryResult.categories);
  };
  useEffect(() => { load().catch((err) => error(err.message)).finally(() => setLoading(false)); }, []);
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const startCreate = () => { setEditingId(null); setForm({ ...emptyForm, categoryId: categories[0]?.id || "" }); setShowForm(true); };
  const startEdit = (service) => {
    setEditingId(service.id);
    setForm({ title: service.title, description: service.description, categoryId: service.categoryId, price: service.price, estimatedMinutes: service.estimatedMinutes, serviceArea: service.serviceArea || "" });
    setShowForm(true);
  };
  const submit = async (event) => {
    event.preventDefault(); setSaving(true); clearFeedback();
    try {
      const body = { ...form, price: Number(form.price), estimatedMinutes: Number(form.estimatedMinutes) };
      const result = editingId
        ? await api(`/services/${editingId}`, { method: "PATCH", body })
        : await api("/services", { method: "POST", body });
      success(result.message); setShowForm(false); setEditingId(null); setForm(emptyForm); await load();
    } catch (err) { error(err.message); }
    finally { setSaving(false); }
  };
  const deactivate = async () => {
    if (!deactivatingService) return;
    setBusyServiceId(deactivatingService.id);
    clearFeedback();
    try {
      const result = await api(`/services/${deactivatingService.id}`, { method: "DELETE" });
      success(result.message);
      setDeactivatingService(null);
      await load();
    }
    catch (err) { error(err.message); }
    finally { setBusyServiceId(null); }
  };

  return <>
    <PageHeading eyebrow="KATALOG LAYANAN" title="Layanan saya" description="Atur layanan, kategori, harga, dan area layanan yang ditawarkan kepada customer." action={<Button onClick={startCreate}>＋ Tambah Layanan</Button>} />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    {showForm && <section className="panel service-editor">
      <div className="panel-heading"><div><h2>{editingId ? "Ubah layanan" : "Tambah layanan baru"}</h2><p>Pastikan informasi layanan dan harga mudah dipahami customer.</p></div><button type="button" className="close-button" aria-label="Tutup formulir layanan" onClick={() => setShowForm(false)} disabled={saving}>×</button></div>
      <form onSubmit={submit} className="form-stack">
        <div className="form-grid-two"><label className="field-label">Nama layanan<input value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Contoh: Servis AC Rumah" required minLength={4} /></label>
        <label className="field-label">Kategori<select value={form.categoryId} onChange={(e) => update("categoryId", e.target.value)} required><option value="">Pilih kategori</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div>
        <label className="field-label">Deskripsi<textarea value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Jelaskan cakupan layanan, apa yang termasuk, dan informasi penting lainnya." rows={3} required minLength={10} /></label>
        <div className="form-grid-three"><label className="field-label">Harga mulai (Rp)<input type="number" min="1" value={form.price} onChange={(e) => update("price", e.target.value)} placeholder="125000" required /></label><label className="field-label">Estimasi (menit)<input type="number" min="15" max="1440" value={form.estimatedMinutes} onChange={(e) => update("estimatedMinutes", e.target.value)} required /></label><label className="field-label">Area layanan<input value={form.serviceArea} onChange={(e) => update("serviceArea", e.target.value)} placeholder="Yogyakarta" /></label></div>
        <div className="form-actions"><Button variant="secondary" onClick={() => setShowForm(false)} disabled={saving}>Batal</Button><Button type="submit" loading={saving} loadingLabel="Menyimpan...">{editingId ? "Simpan Perubahan" : "Simpan Layanan"}</Button></div>
      </form>
    </section>}
    {loading ? <Loading /> : services.length === 0 ? <div className="panel"><div className="empty-state"><div className="empty-icon">✳</div><h3>Belum ada layanan</h3><p>Tambahkan layanan pertama agar customer dapat menemukannya.</p><Button onClick={startCreate}>Tambah Layanan</Button></div></div> : <div className="service-manage-grid">
      {services.map((service) => <article className={`panel service-manage-card ${!service.isActive ? "inactive" : ""}`} key={service.id}>
        <div className="service-card-top"><span className="category-symbol">{service.category?.icon || "✳"}</span><StatusBadge status={service.isActive ? "ACTIVE" : "SUSPENDED"} /></div>
        <div className="service-category-text">{service.category?.name}</div><h2>{service.title}</h2><p>{service.description}</p>
        <div className="service-price-line"><strong>{formatCurrency(service.price)}</strong><small>{service.estimatedMinutes} menit</small></div>
        <div className="service-card-actions"><Button variant="secondary" onClick={() => startEdit(service)}>Edit Layanan</Button>{service.isActive && <Button variant="danger-outline" disabled={busyServiceId === service.id} onClick={() => setDeactivatingService(service)}>Nonaktifkan Layanan</Button>}</div>
      </article>)}
    </div>}
    {deactivatingService && <ConfirmDialog
      title="Nonaktifkan layanan?"
      description={`“${deactivatingService.title}” tidak akan terlihat oleh customer. Anda dapat menghubungi admin jika ingin mengaktifkannya kembali.`}
      confirmLabel="Nonaktifkan layanan"
      danger
      busy={busyServiceId === deactivatingService.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setDeactivatingService(null); clearFeedback(); }}
      onConfirm={deactivate}
    />}
  </>;
}
