import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency } from "../../services/api";
import { Alert, Loading, MetricCard, PageHeading, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";

export default function CustomerOverview() {
  const [stats, setStats] = useState(null);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, error, clearFeedback } = useFeedback();
  useEffect(() => {
    Promise.all([api("/dashboard/summary"), api("/services")])
      .then(([summary, serviceResult]) => { setStats(summary.summary); setServices(serviceResult.services.slice(0, 3)); })
      .catch((err) => error(err.message))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="CUSTOMER WORKSPACE" title="Selamat datang di PanggilAja" description="Temukan tenaga layanan lokal dan atur pemesanan Anda tanpa proses yang rumit." action={<Link className="button button-primary" to="/customer/services">Jelajahi Layanan <Icon name="arrowRight" size={17} /></Link>} />
    <Alert type="error" onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="customer-welcome-banner"><div><span className="welcome-kicker">BANTUAN UNTUK KEBUTUHAN HARIAN</span><h2>Ada yang perlu<br />dibantu hari ini?</h2><p>Temukan layanan yang sesuai, bandingkan informasi, lalu pesan langsung dari dashboard Anda.</p><Link to="/customer/services" className="button button-light">Cari Layanan <Icon name="arrowRight" size={17} /></Link></div></div>
    <div className="metrics-grid customer-metrics">
      <MetricCard label="Total pesanan" value={stats?.totalBookings ?? 0} note="Seluruh pemesanan Anda" icon="calendar" />
      <MetricCard label="Sedang berjalan" value={stats?.waitingBookings ?? 0} note="Menunggu atau dikerjakan" icon="clock" accent="amber" />
      <MetricCard label="Selesai" value={stats?.completedBookings ?? 0} note="Layanan telah diselesaikan" icon="check" accent="blue" />
    </div>
    <div className="section-heading-inline"><div><div className="eyebrow">PILIHAN LAYANAN</div><h2>Layanan untuk kebutuhan Anda</h2></div><Link className="text-link" to="/customer/services">Lihat semua <Icon name="arrowRight" size={15} /></Link></div>
    <div className="customer-service-grid">{services.map((service) => <article className="panel customer-service-card" key={service.id}><div className="service-card-top"><span className="category-symbol"><Icon name="briefcase" size={19} /></span><span className="service-category-text">{service.category?.name}</span></div><h3>{service.title}</h3><p>{service.description}</p><div className="customer-service-bottom"><div><strong>{formatCurrency(service.price)}</strong><small>{service.mitraName}</small></div><Link to="/customer/services" className="text-link">Lihat layanan <Icon name="arrowRight" size={15} /></Link></div></article>)}</div>
  </>;
}
