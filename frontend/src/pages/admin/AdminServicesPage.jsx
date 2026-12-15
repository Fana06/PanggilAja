import { useEffect, useState } from "react";
import { api, formatCurrency } from "../../services/api";
import { Alert, Button, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

export default function AdminServicesPage() {
  const [services, setServices] = useState([]);
  const [addons, setAddons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    const result = await api("/services/admin");
    setServices(result.services || []);
    setAddons(result.addons || []);
  };
  useEffect(() => { load().catch((err) => error(err.message)).finally(() => setLoading(false)); }, []);

  const updateService = async (service, field, value) => {
    setSavingId(service.id); clearFeedback();
    try {
      const result = await api(`/services/${service.id}`, { method: "PATCH", body: { [field]: value } });
      success(result.message);
      await load();
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
  };
  const updateAddon = async (addon, field, value) => {
    setSavingId(addon.id); clearFeedback();
    try {
      const result = await api(`/services/addons/${addon.id}`, { method: "PATCH", body: { [field]: value } });
      success(result.message);
      await load();
    } catch (err) { error(err.message); }
    finally { setSavingId(null); }
  };

  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="LAYANAN PLATFORM" title="Layanan & Tarif" description="Kelola konfigurasi bersih kamar kos, checklist, dan add-on secara terpusat." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    {services.map((service) => <section className="panel" key={service.id} style={{ marginBottom: 16 }}>
      <div className="panel-heading">
        <div><h2>{service.title}</h2><p>{service.description}</p></div>
        <StatusBadge status={service.isActive ? "ACTIVE" : "SUSPENDED"} />
      </div>
      <div className="form-grid-three">
        <label className="field-label">Harga dasar (Rp)<input type="number" defaultValue={service.basePrice} onBlur={(event) => updateService(service, "basePrice", Number(event.target.value))} /></label>
        <label className="field-label">Tarif per m² (Rp)<input type="number" defaultValue={service.areaRate} onBlur={(event) => updateService(service, "areaRate", Number(event.target.value))} /></label>
        <label className="field-label">Pembulatan (Rp)<input type="number" defaultValue={service.roundingIncrement} onBlur={(event) => updateService(service, "roundingIncrement", Number(event.target.value))} /></label>
      </div>
      <label className="field-label">Checklist kebersihan<textarea defaultValue={(service.checklist || []).join("\n")} rows={5} onBlur={(event) => updateService(service, "checklist", event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))} /></label>
      <div className="form-actions">
        <Button variant="secondary" disabled={savingId === service.id} onClick={() => updateService(service, "isActive", !service.isActive)}>{service.isActive ? "Nonaktifkan" : "Aktifkan"} layanan</Button>
      </div>
    </section>)}
    <section className="panel">
      <div className="panel-heading"><div><h2>Add-on</h2><p>Harga dan kuantitas yang dapat dipilih customer.</p></div></div>
      {addons.length === 0 ? <p className="notification-empty">Belum ada konfigurasi add-on.</p> : <div className="booking-list">
        {addons.map((addon) => <article className="booking-card" key={addon.id} style={{ padding: 16 }}>
          <div className="booking-card-heading"><div><h3>{addon.name}</h3><p>{addon.description}</p></div><StatusBadge status={addon.isActive ? "ACTIVE" : "SUSPENDED"} /></div>
          <div className="form-grid-three">
            <label className="field-label">Harga dasar<input type="number" defaultValue={addon.unitPrice} onBlur={(event) => updateAddon(addon, "unitPrice", Number(event.target.value))} /></label>
            <label className="field-label">Kuantitas pertama<input type="number" defaultValue={addon.unitQuantity} onBlur={(event) => updateAddon(addon, "unitQuantity", Number(event.target.value))} /></label>
            <label className="field-label">Status<Button variant="secondary" disabled={savingId === addon.id} onClick={() => updateAddon(addon, "isActive", !addon.isActive)}>{addon.isActive ? "Nonaktifkan" : "Aktifkan"}</Button></label>
          </div>
          <p><strong>{formatCurrency(addon.unitPrice)} / {addon.unitQuantity} unit</strong></p>
        </article>)}
      </div>}
    </section>
  </>;
}
