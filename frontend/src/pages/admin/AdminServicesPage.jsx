import { useEffect, useState } from "react";
import { api, formatCurrency } from "../../services/api";
import { Alert, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

export default function AdminServicesPage() {
  const [services, setServices] = useState([]);
  const [addons, setAddons] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [createServiceOpen, setCreateServiceOpen] = useState(false);
  const [createAddonOpen, setCreateAddonOpen] = useState(false);
  const [createCategoryOpen, setCreateCategoryOpen] = useState(false);
  const [editingService, setEditingService] = useState(null);
  const [editingAddon, setEditingAddon] = useState(null);
  const [editingCategory, setEditingCategory] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    const result = await api("/services/admin");
    setServices(result.services || []);
    setAddons(result.addons || []);
    setCategories(result.categories || []);
  };
  useEffect(() => { load().catch((err) => error(err.message)).finally(() => setLoading(false)); }, []);

  const updateService = async (service, body) => {
    setSavingId(service.id); clearFeedback();
    try {
      const result = await api(`/services/${service.id}`, { method: "PATCH", body });
      success(result.message);
      await load();
      return true;
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
    return false;
  };
  const updateAddon = async (addon, body) => {
    setSavingId(addon.id); clearFeedback();
    try {
      const result = await api(`/services/addons/${addon.id}`, { method: "PATCH", body });
      success(result.message);
      await load();
      return true;
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
    return false;
  };
  const remove = async (item, kind) => {
    setSavingId(item.id); clearFeedback();
    try {
      const path = kind === "service"
        ? `/services/${item.id}`
        : kind === "category"
          ? `/services/categories/${item.id}`
          : `/services/addons/${item.id}`;
      const result = await api(path, { method: "DELETE" });
      success(result.message);
      setDeleteTarget(null);
      await load();
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
  };
  const submitCategory = async (event, category = null) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = {
      name: data.get("name"),
      slug: data.get("slug"),
      icon: data.get("icon") || "✦"
    };
    setSavingId(category?.id || "new-category");
    clearFeedback();
    try {
      const result = category
        ? await api(`/services/categories/${category.id}`, { method: "PATCH", body })
        : await api("/services/categories", { method: "POST", body });
      success(result.message);
      if (category) setEditingCategory(null);
      else { form.reset(); setCreateCategoryOpen(false); }
      await load();
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
  };
  const toggleCategory = async (category) => {
    setSavingId(category.id); clearFeedback();
    try {
      const result = await api(`/services/categories/${category.id}`, { method: "PATCH", body: { isActive: !category.isActive } });
      success(result.message);
      await load();
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
  };
  const provisionDefaults = async (forceSync = true) => {
    setSavingId("provision-addons"); clearFeedback();
    try {
      const result = await api("/services/addons/provision-defaults", { method: "POST", body: { forceSync } });
      success(result.message);
      await load();
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
  };
  const submitService = async (event, service) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = {
      title: data.get("title"),
      categoryId: data.get("categoryId") || undefined,
      description: data.get("description"),
      scope: data.get("scope"),
      checklist: data.get("checklist").split("\n").map((line) => line.trim()).filter(Boolean),
      basePrice: Number(data.get("basePrice")),
      areaRate: Number(data.get("areaRate")),
      roundingIncrement: Number(data.get("roundingIncrement")),
      estimatedMinutes: Number(data.get("estimatedMinutes"))
    };
    const changes = Object.fromEntries(Object.entries(values).filter(([field, value]) =>
      JSON.stringify(value) !== JSON.stringify(field === "checklist" ? service.checklist || [] : service[field])
    ));
    if (Object.keys(changes).length && await updateService(service, changes)) setEditingService(null);
  };
  const submitAddon = async (event, addon) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const saved = await updateAddon(addon, {
      name: data.get("name"),
      description: data.get("description"),
      unitPrice: Number(data.get("unitPrice")),
      unitQuantity: Number(data.get("unitQuantity")),
      additionalPrice: Number(data.get("additionalPrice")),
      additionalQuantity: Number(data.get("additionalQuantity")),
      conditions: data.get("conditions").split("\n").map((line) => line.trim()).filter(Boolean)
    });
    if (saved) setEditingAddon(null);
  };
  const create = async (event, kind) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const body = kind === "service"
      ? {
          title: data.get("title"),
          ...(data.get("categoryId") ? { categoryId: data.get("categoryId") } : {}),
          description: data.get("description"),
          scope: data.get("scope"),
          checklist: data.get("checklist").split("\n").map((line) => line.trim()).filter(Boolean),
          basePrice: Number(data.get("basePrice")),
          areaRate: Number(data.get("areaRate")),
          roundingIncrement: Number(data.get("roundingIncrement")),
          estimatedMinutes: Number(data.get("estimatedMinutes"))
        }
      : {
          key: data.get("key"),
          name: data.get("name"),
          description: data.get("description"),
          unitPrice: Number(data.get("unitPrice")),
          unitQuantity: Number(data.get("unitQuantity")),
          additionalPrice: Number(data.get("additionalPrice")),
          additionalQuantity: Number(data.get("additionalQuantity")),
          conditions: data.get("conditions").split("\n").map((line) => line.trim()).filter(Boolean)
        };
    setCreating(true); clearFeedback();
    try {
      const result = await api(kind === "service" ? "/services" : "/services/addons", { method: "POST", body });
      success(result.message);
      form.reset();
      if (kind === "service") setCreateServiceOpen(false);
      else setCreateAddonOpen(false);
      await load();
    } catch (err) { error(err.message); }
    finally { setCreating(false); }
  };

  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="LAYANAN PLATFORM" title="Layanan & Tarif" description="Kelola layanan, tarif, checklist, dan add-on secara terpusat." action={<Button variant="secondary" onClick={() => setCreateServiceOpen((open) => !open)}>{createServiceOpen ? "Tutup Form" : "Tambah Layanan"}</Button>} />
    {!deleteTarget && <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>}
    {createServiceOpen && <form className="panel form-stack" onSubmit={(event) => create(event, "service")}>
      <div className="panel-heading"><div><h2>Layanan baru</h2><p>Isi informasi dan tarif layanan yang akan ditampilkan ke customer.</p></div></div>
      <label className="field-label">Nama layanan<input name="title" minLength={3} maxLength={100} required /></label>
      {categories.length > 0 && <label className="field-label">Kategori layanan<select name="categoryId" defaultValue={categories.find((c) => c.slug === "kebersihan")?.id || categories[0]?.id}>{categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}{cat.isActive ? "" : " (Nonaktif)"}</option>)}</select></label>}
      <label className="field-label">Deskripsi<textarea name="description" minLength={10} maxLength={1200} rows={3} required /></label>
      <label className="field-label">Ruang lingkup<textarea name="scope" minLength={10} maxLength={1200} rows={3} required /></label>
      <div className="form-grid-three">
        <label className="field-label">Harga dasar (Rp)<input name="basePrice" type="number" min="0" max="100000000" defaultValue="12500" required /></label>
        <label className="field-label">Tarif per m² (Rp)<input name="areaRate" type="number" min="0" max="100000000" defaultValue="2500" required /></label>
        <label className="field-label">Pembulatan (Rp)<input name="roundingIncrement" type="number" min="1" max="100000000" defaultValue="500" required /></label>
      </div>
      <label className="field-label">Checklist (satu item per baris)<textarea name="checklist" minLength={2} rows={4} required /></label>
      <label className="field-label">Estimasi durasi (menit)<input name="estimatedMinutes" type="number" min="15" max="1440" defaultValue="60" required /></label>
      <div className="form-actions"><Button type="submit" loading={creating}>Simpan Layanan</Button></div>
    </form>}
    {services.map((service) => <section className="panel" key={service.id} style={{ marginBottom: 16 }}>
      <div className="panel-heading">
        <div><h2>{service.title}</h2><p>{service.description}</p></div>
        <StatusBadge status={service.isActive ? "ACTIVE" : "SUSPENDED"} />
      </div>
      <div className="service-card-summary">
        <span>Kategori: <strong>{service.category?.name || "Kebersihan"}</strong></span>
        <span>Harga dasar: <strong>{formatCurrency(service.basePrice)}</strong></span>
        <span>Tarif per m²: <strong>{formatCurrency(service.areaRate)}</strong></span>
        <span>Durasi: <strong>{service.estimatedMinutes} menit</strong></span>
      </div>
      <div className="form-actions service-admin-actions">
        <Button variant="secondary" onClick={() => setEditingService(service)}>Edit Layanan</Button>
        <Button variant="danger-outline" disabled={savingId === service.id} onClick={() => setDeleteTarget({ item: service, kind: "service" })}>Hapus Layanan</Button>
      </div>
    </section>)}
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="panel-heading">
        <div><h2>Kategori Layanan</h2><p>Kelola kategori dan relasinya dengan layanan tanpa merusak transaksi lama.</p></div>
        <Button variant="secondary" onClick={() => setCreateCategoryOpen((open) => !open)}>{createCategoryOpen ? "Tutup Form" : "Tambah Kategori"}</Button>
      </div>
      {createCategoryOpen && <form className="form-stack" onSubmit={(event) => submitCategory(event)} style={{ marginBottom: 16 }}>
        <div className="form-grid-three">
          <label className="field-label">Nama kategori<input name="name" minLength={2} maxLength={60} required /></label>
          <label className="field-label">Slug<input name="slug" pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={2} maxLength={60} placeholder="contoh: kebersihan-kamar" required /></label>
          <label className="field-label">Ikon<input name="icon" defaultValue="✦" maxLength={16} required /></label>
        </div>
        <div className="form-actions"><Button type="submit" loading={savingId === "new-category"}>Simpan Kategori</Button></div>
      </form>}
      <div className="category-admin-grid">
        {categories.map((cat) => <article className="category-admin-card" key={cat.id}>
          <div className="category-admin-header">
            <div><h3>{cat.icon} {cat.name}</h3><p>Slug: <code>{cat.slug}</code> · {cat._count?.services ?? 0} layanan</p></div>
            <StatusBadge status={cat.isActive ? "ACTIVE" : "SUSPENDED"} label={cat.isActive ? "Aktif" : "Nonaktif"} />
          </div>
          {editingCategory?.id === cat.id ? (
            <form className="form-stack" onSubmit={(event) => submitCategory(event, cat)}>
              <div className="form-grid-three">
                <label className="field-label">Nama kategori<input name="name" defaultValue={cat.name} minLength={2} maxLength={60} required /></label>
                <label className="field-label">Slug<input name="slug" defaultValue={cat.slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" minLength={2} maxLength={60} required /></label>
                <label className="field-label">Ikon<input name="icon" defaultValue={cat.icon} maxLength={16} required /></label>
              </div>
              <div className="form-actions">
                <Button type="button" variant="secondary" size="small" onClick={() => setEditingCategory(null)}>Batal</Button>
                <Button type="submit" size="small" loading={savingId === cat.id}>Simpan Kategori</Button>
              </div>
            </form>
          ) : (
            <div className="form-actions">
              <Button variant="secondary" size="small" onClick={() => setEditingCategory(cat)}>Edit</Button>
              <Button variant="secondary" size="small" disabled={savingId === cat.id} onClick={() => toggleCategory(cat)}>{cat.isActive ? "Nonaktifkan" : "Aktifkan"}</Button>
              {(cat._count?.services ?? 0) === 0 && <Button variant="danger-outline" size="small" disabled={savingId === cat.id} onClick={() => setDeleteTarget({ item: cat, kind: "category" })}>Hapus</Button>}
            </div>
          )}
        </article>)}
      </div>
    </section>

    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Add-on Kebersihan</h2>
          <p>Kelola tarif paket &amp; ketentuan add-on sesuai Proposal Week 14 (kamar mandi, baju, piring, sprei).</p>
        </div>
        <div className="form-actions">
          <Button variant="secondary" loading={savingId === "provision-addons"} onClick={() => provisionDefaults(true)}>Sinkronkan Add-on Proposal</Button>
          <Button variant="primary" onClick={() => setCreateAddonOpen((open) => !open)}>{createAddonOpen ? "Tutup Form" : "Tambah Add-on"}</Button>
        </div>
      </div>
      {createAddonOpen && <form className="form-stack admin-create-subform" onSubmit={(event) => create(event, "addon")}>
        <div className="form-grid-two">
          <label className="field-label">Kunci (huruf kecil dan tanda hubung)<input name="key" pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="misal: bersihkan-kulkas" minLength={2} maxLength={80} required /></label>
          <label className="field-label">Nama add-on<input name="name" minLength={3} maxLength={100} required /></label>
        </div>
        <label className="field-label">Deskripsi<textarea name="description" minLength={5} maxLength={1200} rows={2} required /></label>
        <div className="form-grid-two">
          <label className="field-label">Harga awal (Rp)<input name="unitPrice" type="number" min="0" max="100000000" defaultValue="10000" required /></label>
          <label className="field-label">Kuantitas awal<input name="unitQuantity" type="number" min="1" max="1000" defaultValue="1" required /></label>
          <label className="field-label">Harga per tambahan (Rp)<input name="additionalPrice" type="number" min="0" max="100000000" defaultValue="0" required /></label>
          <label className="field-label">Jumlah per tambahan<input name="additionalQuantity" type="number" min="0" max="1000" defaultValue="0" required /></label>
        </div>
        <label className="field-label">Ketentuan (opsional, satu per baris)<textarea name="conditions" rows={3} placeholder="Misal: Sprei disediakan pelanggan." /></label>
        <div className="form-actions"><Button type="submit" loading={creating}>Simpan Add-on</Button></div>
      </form>}
      {addons.length === 0 ? <p className="notification-empty">Belum ada konfigurasi add-on.</p> : <div className="addon-admin-grid">
        {addons.map((addon) => <article className="addon-admin-card" key={addon.id}>
          <div className="addon-admin-header">
            <div>
              <span className="addon-code-chip">{addon.key === "bathroom" ? "KM" : "AO"} · <code>{addon.key}</code></span>
              <h3>{addon.name}</h3>
            </div>
            <StatusBadge status={addon.isActive ? "ACTIVE" : "SUSPENDED"} label={addon.isActive ? "Aktif" : "Nonaktif"} />
          </div>
          <p className="addon-admin-desc">{addon.description}</p>
          <div className="addon-admin-pricing">
            <div>
              <small>Tarif awal</small>{" "}
              <strong>{formatCurrency(addon.unitPrice)} / {addon.unitQuantity} {addon.key === "bathroom" ? "kamar mandi" : addon.key === "clothes" ? "potong" : addon.key === "dishes" ? "item" : "set"}</strong>
            </div>
            <div>
              <small>Tambahan berikutnya</small>{" "}
              <strong>{addon.additionalQuantity > 0 ? `+${formatCurrency(addon.additionalPrice)} / ${addon.additionalQuantity} berikutnya` : "Sesuai tarif per unit"}</strong>
            </div>
          </div>
          {Array.isArray(addon.conditions) && addon.conditions.length > 0 && (
            <ul className="addon-conditions-list">
              {addon.conditions.map((cond) => <li key={cond}>{cond}</li>)}
            </ul>
          )}
          <div className="addon-admin-actions">
            <Button variant="secondary" size="small" onClick={() => setEditingAddon(addon)}>Edit Add-on</Button>
            <Button variant="secondary" size="small" disabled={savingId === addon.id} onClick={() => updateAddon(addon, { isActive: !addon.isActive })}>{addon.isActive ? "Nonaktifkan" : "Aktifkan"}</Button>
            <Button variant="danger-outline" size="small" disabled={savingId === addon.id} onClick={() => setDeleteTarget({ item: addon, kind: "addon" })}>Hapus</Button>
          </div>
        </article>)}
      </div>}
    </section>
    {editingAddon && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingAddon(null); }}>
      <section className="modal-card service-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-addon-title">
        <div className="modal-header"><div><div className="eyebrow">EDIT ADD-ON · {editingAddon.key}</div><h2 id="edit-addon-title">{editingAddon.name}</h2></div><button type="button" className="close-button" aria-label="Tutup edit add-on" onClick={() => setEditingAddon(null)}>×</button></div>
        <form className="form-stack" onSubmit={(event) => submitAddon(event, editingAddon)}>
          <label className="field-label">Nama add-on<input name="name" defaultValue={editingAddon.name} minLength={3} maxLength={100} required /></label>
          <label className="field-label">Deskripsi<textarea name="description" defaultValue={editingAddon.description} minLength={5} maxLength={1200} rows={2} required /></label>
          <div className="form-grid-two">
            <label className="field-label">Harga awal (Rp)<input name="unitPrice" type="number" min="0" max="100000000" defaultValue={editingAddon.unitPrice} required /></label>
            <label className="field-label">Kuantitas awal<input name="unitQuantity" type="number" min="1" max="1000" defaultValue={editingAddon.unitQuantity} required /></label>
            <label className="field-label">Harga per tambahan (Rp)<input name="additionalPrice" type="number" min="0" max="100000000" defaultValue={editingAddon.additionalPrice} required /></label>
            <label className="field-label">Jumlah per tambahan<input name="additionalQuantity" type="number" min="0" max="1000" defaultValue={editingAddon.additionalQuantity} required /></label>
          </div>
          <label className="field-label">Ketentuan (satu item per baris)<textarea name="conditions" defaultValue={(editingAddon.conditions || []).join("\n")} rows={3} /></label>
          <div className="form-actions"><Button type="button" variant="secondary" onClick={() => setEditingAddon(null)}>Batal</Button><Button type="submit" loading={savingId === editingAddon.id}>Simpan Perubahan</Button></div>
        </form>
      </section>
    </div>}
    {editingService && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditingService(null); }}>
      <section className="modal-card service-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="edit-service-title">
        <div className="modal-header"><div><div className="eyebrow">EDIT LAYANAN</div><h2 id="edit-service-title">{editingService.title}</h2></div><button type="button" className="close-button" aria-label="Tutup edit layanan" onClick={() => setEditingService(null)}>×</button></div>
        <form className="form-stack" onSubmit={(event) => submitService(event, editingService)}>
          <label className="field-label">Nama layanan<input name="title" defaultValue={editingService.title} minLength={3} maxLength={100} required /></label>
          {categories.length > 0 && <label className="field-label">Kategori layanan<select name="categoryId" defaultValue={editingService.categoryId || editingService.category?.id}>{categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}{cat.isActive ? "" : " (Nonaktif)"}</option>)}</select></label>}
          <label className="field-label">Deskripsi<textarea name="description" defaultValue={editingService.description} minLength={10} maxLength={1200} rows={3} required /></label>
          <label className="field-label">Ruang lingkup<textarea name="scope" defaultValue={editingService.scope} minLength={10} maxLength={1200} rows={3} /></label>
          <div className="form-grid-three">
            <label className="field-label">Harga dasar (Rp)<input name="basePrice" type="number" min="0" max="100000000" defaultValue={editingService.basePrice} required /></label>
            <label className="field-label">Tarif per m² (Rp)<input name="areaRate" type="number" min="0" max="100000000" defaultValue={editingService.areaRate} required /></label>
            <label className="field-label">Pembulatan (Rp)<input name="roundingIncrement" type="number" min="1" max="100000000" defaultValue={editingService.roundingIncrement} required /></label>
          </div>
          <label className="field-label">Checklist (satu item per baris)<textarea name="checklist" defaultValue={(editingService.checklist || []).join("\n")} rows={5} /></label>
          <label className="field-label">Estimasi durasi (menit)<input name="estimatedMinutes" type="number" min="15" max="1440" defaultValue={editingService.estimatedMinutes} required /></label>
          <div className="form-actions"><Button type="button" variant="secondary" onClick={() => setEditingService(null)}>Batal</Button><Button type="submit" loading={savingId === editingService.id}>Simpan Perubahan</Button></div>
        </form>
      </section>
    </div>}
    {deleteTarget && <ConfirmDialog
      title={`Hapus ${deleteTarget.kind === "service" ? "layanan" : deleteTarget.kind === "category" ? "kategori" : "add-on"}?`}
      description={deleteTarget.kind === "service"
        ? "Layanan akan dihapus dari katalog. Jika sudah memiliki booking, datanya diarsipkan agar riwayat transaksi tetap utuh."
        : deleteTarget.kind === "category"
          ? "Kategori yang belum memiliki layanan akan dihapus permanen."
          : "Add-on akan dihapus dari katalog. Rincian add-on pada booking lama tetap tersimpan."}
      confirmLabel="Hapus"
      danger
      busy={savingId === deleteTarget.item.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setDeleteTarget(null); clearFeedback(); }}
      onConfirm={() => remove(deleteTarget.item, deleteTarget.kind)}
    />}
  </>;
}
