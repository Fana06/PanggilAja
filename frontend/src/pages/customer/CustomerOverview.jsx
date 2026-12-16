import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, formatCurrency } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Button, EmptyState, Loading, MetricCard, PageHeading, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import BookingDialog from "../../components/BookingDialog";
import BookingResultDialog from "../../components/customer/BookingResultDialog";
import { notifyCustomerSummaryChanged } from "../../hooks/useModalBehavior";

const steps = [
  { title: "Pilih layanan", text: "Tentukan layanan kebersihan." },
  { title: "Atur jadwal", text: "Pilih tanggal & jam kedatangan." },
  { title: "Bayar & unggah bukti", text: "QRIS/transfer, lalu unggah foto." },
  { title: "Mitra datang", text: "Konfirmasi setelah selesai." }
];

function ActionReminders({ stats }) {
  if (!stats) return null;
  const items = [
    stats.needsPayment > 0 && { key: "PAYMENT", tone: "amber", text: `${stats.needsPayment} pesanan menunggu bukti pembayaran`, cta: "Unggah bukti" },
    stats.awaitingConfirmation > 0 && { key: "AWAITING_CONFIRMATION", tone: "blue", text: `${stats.awaitingConfirmation} pesanan menunggu konfirmasi selesai`, cta: "Periksa" },
    stats.needsReview > 0 && { key: "REVIEW", tone: "green", text: `${stats.needsReview} pesanan belum diberi ulasan`, cta: "Beri ulasan" }
  ].filter(Boolean);
  if (!items.length) return null;
  return <section className="customer-reminders" aria-label="Pesanan yang perlu tindakan">
    {items.map((item) => <Link key={item.key} to={`/customer/bookings?filter=${item.key}`} className={`customer-reminder ${item.tone}`}>
      <span className="customer-reminder-dot" aria-hidden="true" />
      <span className="customer-reminder-text">{item.text}</span>
      <span className="customer-reminder-cta">{item.cta}<Icon name="arrowRight" size={15} /></span>
    </Link>)}
  </section>;
}

export default function CustomerOverview() {
  const { user } = useAuth();
  const location = useLocation();
  const [stats, setStats] = useState(null);
  const [services, setServices] = useState([]);
  const [addons, setAddons] = useState([]);
  const [selectedService, setSelectedService] = useState(null);
  const [bookingResult, setBookingResult] = useState(null);
  const [servicesFailed, setServicesFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const { feedback, error, clearFeedback } = useFeedback();
  const firstName = user?.name?.trim().split(/\s+/)[0] || "";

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
      setServices(serviceResult.value.services);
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

  // Tautan "Pesan layanan" dari menu mengarah ke #katalog-layanan.
  useEffect(() => {
    if (loading || location.hash !== "#katalog-layanan") return;
    document.getElementById("katalog-layanan")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [loading, location.hash, location.key]);

  const bookingCreated = async (result) => {
    setSelectedService(null);
    setBookingResult(result);
    notifyCustomerSummaryChanged();
    try {
      const summary = await api("/dashboard/summary");
      setStats(summary.summary);
    } catch (err) {
      error(`Ringkasan belum diperbarui. ${err.message}`);
    }
  };

  if (loading) return <Loading />;

  return <>
    <PageHeading eyebrow="LAYANAN KEBERSIHAN ON-DEMAND" title={firstName ? `Halo, ${firstName}! Butuh bantuan apa hari ini?` : "Butuh bantuan apa hari ini?"} description="Pilih layanan, atur jadwal, dan Mitra kebersihan datang ke lokasi Anda." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

    <ActionReminders stats={stats} />

    {stats && <div className="metrics-grid customer-metrics" aria-label="Ringkasan pesanan">
      <MetricCard label="Total pesanan" value={stats.totalBookings} icon="calendar" />
      <MetricCard label="Sedang berjalan" value={stats.waitingBookings} icon="clock" accent="amber" />
      <MetricCard label="Selesai" value={stats.completedBookings} icon="check" accent="blue" />
    </div>}
    {!stats && <div className="customer-load-retry"><Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Muat ulang ringkasan</Button></div>}

    <ol className="customer-steps" aria-label="Cara memesan">
      {steps.map((step, index) => <li key={step.title}><span>{index + 1}</span><div><strong>{step.title}</strong><small>{step.text}</small></div></li>)}
    </ol>

    <div className="section-heading-inline customer-section-heading" id="katalog-layanan">
      <div><div className="eyebrow">KATALOG LAYANAN</div><h2>Pilih layanan kebersihan</h2></div>
    </div>
    {servicesFailed ? <div className="customer-service-empty"><EmptyState title="Layanan tidak dapat dimuat" description="Periksa koneksi Anda, lalu coba lagi." action={<Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Coba lagi</Button>} /></div> : services.length ? <div className="customer-service-grid">
      {services.map((service) => <article className="panel customer-service-card" key={service.id}>
        <div className="service-card-top">
          <span className="category-symbol"><Icon name="briefcase" size={18} /></span>
          <span className="customer-service-duration"><Icon name="clock" size={14} />± {service.estimatedMinutes} menit</span>
        </div>
        <h3>{service.title}</h3>
        <p>{service.description}</p>
        <div className="service-provider">
          <span className="provider-avatar">{service.mitraName?.charAt(0) || "M"}</span>
          <div><strong>{service.mitraName || "Mitra ditentukan setelah pemesanan"}</strong><small>{service.mitraCity || service.serviceArea || "Mitra tersedia di area Anda"}</small></div>
        </div>
        <div className="customer-service-bottom">
          <div><small>Mulai dari</small><strong>{formatCurrency(service.price)}</strong></div>
          <Button className="customer-order-button" onClick={() => { clearFeedback(); setSelectedService(service); }}>Pesan Sekarang</Button>
        </div>
      </article>)}
    </div> : <div className="customer-service-empty">
      <EmptyState title="Belum ada layanan kebersihan tersedia" description="Layanan yang aktif akan tampil di sini." action={<Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Muat ulang katalog</Button>} />
    </div>}
    {selectedService && <BookingDialog service={selectedService} addons={addons} onClose={() => setSelectedService(null)} onCreated={bookingCreated} />}
    {bookingResult && <BookingResultDialog result={bookingResult} onClose={() => setBookingResult(null)} />}
  </>;
}
