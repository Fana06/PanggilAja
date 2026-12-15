import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatCurrency } from "../../services/api";
import { Alert, Button, EmptyState, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import BookingDialog from "../../components/BookingDialog";
import { Icon } from "../../components/Icons";

export default function CustomerServicesPage() {
  const [services, setServices] = useState([]);
  const [addons, setAddons] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get("q")?.trim() || "";
  const [searchValue, setSearchValue] = useState("");
  const [selectedService, setSelectedService] = useState(null);
  const [detailService, setDetailService] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const { feedback, success, error, clearFeedback } = useFeedback();

  useEffect(() => setSearchValue(q), [q]);

  const load = async (signal) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    const serviceResult = await api(`/services?${params.toString()}`, { signal });
    setServices(serviceResult.services);
    setAddons(serviceResult.addons || []);
  };
  const reload = async (signal) => {
    setLoading(true);
    setLoadError(false);
    clearFeedback();
    try { await load(signal); }
    catch (err) {
      if (err.name !== "AbortError") {
        setLoadError(true);
        error(err.message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  };
  useEffect(() => {
    const controller = new AbortController();
    reload(controller.signal);
    return () => controller.abort();
  }, [q]);
  const booked = (message) => { setSelectedService(null); success(message); };
  const updateQuery = (value) => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set("q", value);
      else next.delete("q");
      next.delete("categoryId");
      return next;
    });
  };
  const submitSearch = (event) => {
    event.preventDefault();
    updateQuery(searchValue.trim());
  };
  const clearFilters = () => setSearchParams(new URLSearchParams());

  return <>
    <PageHeading eyebrow="LAYANAN KEBERSIHAN" title="Cari layanan kebersihan" description="Temukan tenaga kebersihan untuk rumah dan kebutuhan Anda." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <section className="service-discovery-toolbar">
      <form className="search-control large-search" role="search" onSubmit={submitSearch}>
        <Icon name="search" size={18} />
        <input aria-label="Cari layanan kebersihan" placeholder="Cari deep cleaning, cuci sofa, kamar mandi..." value={searchValue} onChange={(e) => setSearchValue(e.target.value)} />
        {searchValue && <button className="search-clear" type="button" onClick={() => { setSearchValue(""); updateQuery(""); }} aria-label="Hapus kata pencarian">×</button>}
        <Button type="submit">Cari</Button>
      </form>
    </section>
    {loading ? <Loading label="Memuat layanan kebersihan..." /> : loadError ? <div className="panel"><EmptyState title="Layanan tidak dapat dimuat" description="Periksa koneksi Anda, lalu coba lagi." action={<Button onClick={() => reload()}>Coba Lagi</Button>} /></div> : services.length === 0 ? <div className="panel"><EmptyState title="Layanan kebersihan belum ditemukan" description="Coba kata kunci lain, misalnya deep cleaning, kamar mandi, atau cuci sofa." action={<Button variant="secondary" onClick={clearFilters}>Hapus pencarian</Button>} /></div> : <div className="customer-service-grid discover-grid">
      {services.map((service) => <article className="panel customer-service-card" key={service.id}>
        <div className="service-card-top"><span className="category-symbol"><Icon name="briefcase" size={18} /></span><StatusBadge status="ACTIVE" /></div>
        <h3>{service.title}</h3><p>{service.description}</p>
        <div className="service-provider"><div className="provider-avatar">{service.mitraName?.charAt(0) || "M"}</div><div><strong>{service.mitraName}</strong><small>{service.mitraCity || service.serviceArea || "Area layanan belum diisi"}</small></div><span className="verified-mark" title="Mitra aktif">✓</span></div>
        <div className="customer-service-bottom"><div><strong>{formatCurrency(service.price)}</strong><small>Estimasi {service.estimatedMinutes} menit</small></div></div>
        <div className="service-card-actions"><Button variant="secondary" onClick={() => setDetailService(service)}>Lihat Detail</Button><Button onClick={() => setSelectedService(service)}>Pesan Sekarang</Button></div>
      </article>)}
    </div>}
    {detailService && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailService(null); }}>
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="service-detail-title">
        <div className="modal-header"><div><div className="eyebrow">LAYANAN KEBERSIHAN</div><h2 id="service-detail-title">{detailService.title}</h2></div><button type="button" className="close-button" aria-label="Tutup detail layanan" onClick={() => setDetailService(null)}>×</button></div>
        <div className="service-detail-status"><StatusBadge status="ACTIVE" /><span>Layanan tersedia untuk dipesan</span></div>
        <p className="service-detail-description">{detailService.description}</p>
        <dl className="service-detail-list"><div><dt>Mitra</dt><dd>{detailService.mitraName}</dd></div><div><dt>Area layanan</dt><dd>{detailService.mitraCity || detailService.serviceArea || "Belum dicantumkan"}</dd></div><div><dt>Harga</dt><dd>{formatCurrency(detailService.price)}</dd></div><div><dt>Estimasi</dt><dd>{detailService.estimatedMinutes} menit</dd></div></dl>
        <div className="form-actions"><Button variant="secondary" onClick={() => setDetailService(null)}>Tutup</Button><Button onClick={() => { setSelectedService(detailService); setDetailService(null); }}>Pesan Sekarang</Button></div>
      </section>
    </div>}
    {selectedService && <BookingDialog service={selectedService} addons={addons} onClose={() => setSelectedService(null)} onCreated={booked} />}
  </>;
}
