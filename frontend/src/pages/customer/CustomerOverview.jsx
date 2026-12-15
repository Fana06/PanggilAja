import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, formatCurrency } from "../../services/api";
import { Alert, Button, EmptyState, Loading, MetricCard, PageHeading, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import BookingDialog from "../../components/BookingDialog";

export default function CustomerOverview() {
  const [stats, setStats] = useState(null);
  const [services, setServices] = useState([]);
  const [addons, setAddons] = useState([]);
  const [searchValue, setSearchValue] = useState("");
  const [selectedService, setSelectedService] = useState(null);
  const [servicesFailed, setServicesFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { feedback, success, error, clearFeedback } = useFeedback();

  const loadDashboard = async (signal) => {
    setLoading(true);
    clearFeedback();
    const [summaryResult, serviceResult] = await Promise.allSettled([
      api("/dashboard/summary", { signal }),
      api("/services", { signal })
    ]);
    if (signal?.aborted) return;

    const errors = [];
    if (summaryResult.status === "fulfilled") setStats(summaryResult.value.summary);
    else {
      setStats(null);
      errors.push(`Ringkasan pesanan tidak dapat dimuat. ${summaryResult.reason.message}`);
    }
    if (serviceResult.status === "fulfilled") {
      setServices(serviceResult.value.services.slice(0, 3));
      setAddons(serviceResult.value.addons || []);
      setServicesFailed(false);
    } else {
      setServices([]);
      setServicesFailed(true);
      errors.push(`Layanan tidak dapat dimuat. ${serviceResult.reason.message}`);
    }
    if (errors.length) error(errors.join(" "));
    setLoading(false);
  };

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal);
    return () => controller.abort();
  }, []);

  const searchServices = (event) => {
    event.preventDefault();
    const query = searchValue.trim();
    navigate(`/customer/services${query ? `?q=${encodeURIComponent(query)}` : ""}`);
  };
  const bookingCreated = async (message) => {
    setSelectedService(null);
    success(message);
    try {
      const result = await api("/dashboard/summary");
      setStats(result.summary);
    } catch (err) {
      error(`Pesanan berhasil dibuat, tetapi ringkasan belum diperbarui. ${err.message}`);
    }
  };

  if (loading) return <Loading />;

  return <>
    <PageHeading eyebrow="LAYANAN KEBERSIHAN ON-DEMAND" title="Butuh bantuan apa hari ini?" description="Temukan tenaga kebersihan untuk rumah dan kebutuhan Anda." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

    <form className="customer-home-search" role="search" onSubmit={searchServices}>
      <Icon name="search" size={20} />
      <input
        aria-label="Cari layanan"
        placeholder="Contoh: deep cleaning, cuci sofa, kamar mandi..."
        value={searchValue}
        onChange={(event) => setSearchValue(event.target.value)}
      />
      <Button type="submit">Cari layanan</Button>
    </form>

    {stats && <div className="metrics-grid customer-metrics" aria-label="Ringkasan pesanan">
      <MetricCard label="Total pesanan" value={stats.totalBookings} icon="calendar" />
      <MetricCard label="Sedang berjalan" value={stats.waitingBookings} icon="clock" accent="amber" />
      <MetricCard label="Selesai" value={stats.completedBookings} icon="check" accent="blue" />
    </div>}
    {!stats && <div className="customer-load-retry"><Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Muat ulang ringkasan</Button></div>}

    <div className="section-heading-inline customer-section-heading">
      <div><div className="eyebrow">LAYANAN TERSEDIA</div><h2>Temukan layanan untuk Anda</h2></div>
      <Link className="text-link" to="/customer/services">Lihat semua <Icon name="arrowRight" size={15} /></Link>
    </div>
    {servicesFailed ? <div className="customer-service-empty"><EmptyState title="Layanan tidak dapat dimuat" description="Periksa koneksi Anda, lalu coba lagi." action={<Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Coba lagi</Button>} /></div> : services.length ? <div className="customer-service-grid">
      {services.map((service) => <article className="panel customer-service-card" key={service.id}>
        <div className="service-card-top">
          <span className="category-symbol"><Icon name="briefcase" size={18} /></span>
        </div>
        <h3>{service.title}</h3>
        <p>{service.description}</p>
        <div className="service-provider">
          <span className="provider-avatar">{service.mitraName?.charAt(0) || "M"}</span>
          <div><strong>{service.mitraName || "Mitra ditentukan setelah pemesanan"}</strong><small>{service.mitraCity || service.serviceArea || "Mitra tersedia di area Anda"}</small></div>
        </div>
        <div className="customer-service-bottom">
          <div><strong>{formatCurrency(service.price)}</strong><small>Estimasi {service.estimatedMinutes} menit</small></div>
        </div>
        <div className="service-card-actions">
          <Link className="button button-secondary" to={`/customer/services?q=${encodeURIComponent(service.title)}`}>Lihat Detail</Link>
          <Button onClick={() => setSelectedService(service)}>Pesan Sekarang</Button>
        </div>
      </article>)}
    </div> : <div className="customer-service-empty">
      <EmptyState title="Belum ada layanan kebersihan tersedia" description="Cari kembali nanti atau lihat layanan kebersihan lainnya." action={<Link className="button button-secondary" to="/customer/services">Lihat layanan kebersihan</Link>} />
    </div>}
    {selectedService && <BookingDialog service={selectedService} addons={addons} onClose={() => setSelectedService(null)} onCreated={bookingCreated} />}
  </>;
}
