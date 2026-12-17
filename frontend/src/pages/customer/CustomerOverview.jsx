import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, formatCurrency } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Button, EmptyState, Loading, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import {
  CleaningHeroIllustration,
  ServiceCardArtwork,
  ServiceCartoonIcon
} from "../../components/CleaningIllustrations";
import BookingDialog from "../../components/BookingDialog";
import BookingResultDialog from "../../components/customer/BookingResultDialog";
import { notifyCustomerSummaryChanged } from "../../hooks/useModalBehavior";

const steps = [
  { title: "Pilih layanan", text: "Tentukan layanan kebersihan." },
  { title: "Atur jadwal", text: "Pilih tanggal & jam kedatangan." },
  { title: "Bayar & unggah bukti", text: "QRIS/transfer, lalu unggah foto." },
  { title: "Mitra datang", text: "Konfirmasi setelah selesai." }
];

const addonShortLabels = {
  bathroom: { label: "Kamar Mandi", variant: "bathroom" },
  clothes: { label: "Lipat Baju", variant: "clothes" },
  dishes: { label: "Cuci Piring", variant: "dishes" },
  bedding: { label: "Ganti Sprei", variant: "bedding" }
};

function shortPrice(amount) {
  const value = Number(amount || 0);
  if (value >= 1000) {
    const thousands = value / 1000;
    return `Rp${Number.isInteger(thousands) ? thousands : thousands.toFixed(1).replace(".", ",")}rb`;
  }
  return formatCurrency(value);
}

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
  const [searchQuery, setSearchQuery] = useState("");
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

  const openBooking = (service) => {
    if (!service) return;
    clearFeedback();
    setSelectedService(service);
  };

  const filteredServices = useMemo(() => {
    const keyword = searchQuery.trim().toLowerCase();
    if (!keyword) return services;
    return services.filter((service) =>
      `${service.title || ""} ${service.description || ""} ${service.mitraCity || ""} ${service.serviceArea || ""}`
        .toLowerCase()
        .includes(keyword)
    );
  }, [services, searchQuery]);

  const quickItems = useMemo(() => {
    const primaryService = services[0] || null;
    const serviceShortcuts = services.slice(0, 2).map((service, index) => ({
      id: `svc-${service.id}`,
      label: service.title,
      badge: `± ${service.estimatedMinutes} mnt`,
      sub: `Mulai ${shortPrice(service.price)}`,
      variant: index === 0 ? "room" : "promo",
      service
    }));
    const addonShortcuts = addons.slice(0, 4).map((addon) => {
      const meta = addonShortLabels[addon.key] || { label: addon.name, variant: "promo" };
      return {
        id: `addon-${addon.key}`,
        label: meta.label,
        badge: `+${shortPrice(addon.unitPrice)}`,
        sub: "Add-on bersih",
        variant: meta.variant,
        service: primaryService
      };
    });
    return [...serviceShortcuts, ...addonShortcuts].slice(0, 5);
  }, [services, addons]);

  const scrollToCatalog = () => {
    document.getElementById("katalog-layanan")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loading) return <Loading />;

  return <div className="customer-superapp">
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

    <section className="superapp-hero" aria-label="Sambutan dan pencarian layanan">
      <div className="superapp-hero-top">
        <div className="superapp-hero-greeting">
          <span className="superapp-sparkle-pill">✦ Cepat &amp; Transparan</span>
          <h1>{firstName ? `Halo, ${firstName}!` : "Halo!"}</h1>
        </div>
        <div className="superapp-search-box" role="search">
          <Icon name="search" size={18} />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Cari layanan bersih kamar kos..."
            aria-label="Cari layanan kebersihan"
          />
          {searchQuery && (
            <button
              type="button"
              className="superapp-search-clear"
              onClick={() => setSearchQuery("")}
              aria-label="Hapus pencarian"
            >
              ×
            </button>
          )}
        </div>
      </div>

      <div className="superapp-hero-body">
        <div className="superapp-hero-copy">
          <span className="superapp-quote-tag">✨ Rekomendasi Hari Ini</span>
          <h2>Kamar bersih, pikiran tenang &amp; kuliah makin fokus!</h2>
          <p>Pilih paket kebersihan kamar kos transparan, atur jadwal fleksibel, dan biarkan Mitra terverifikasi merapikan kamarmu.</p>
          <div className="superapp-hero-actions">
            <button type="button" className="superapp-hero-cta" onClick={scrollToCatalog}>
              Lihat katalog <Icon name="arrowRight" size={15} />
            </button>
            <div className="superapp-hero-tags">
              <span>Tarif jelas</span>
              <span>Mitra terverifikasi</span>
            </div>
          </div>
        </div>
        <div className="superapp-hero-art">
          <CleaningHeroIllustration />
        </div>
      </div>
    </section>

    {quickItems.length > 0 && (
      <section className="quick-services-dock" aria-label="Pintasan layanan cepat">
        <div className="quick-services-row">
          {quickItems.map((item) => (
            <button
              type="button"
              key={item.id}
              className="quick-service-card"
              onClick={() => item.service ? openBooking(item.service) : scrollToCatalog()}
            >
              <span className="quick-service-badge">{item.badge}</span>
              <span className="quick-service-icon">
                <ServiceCartoonIcon variant={item.variant} size={46} />
              </span>
              <strong>{item.label}</strong>
              <small>{item.sub}</small>
            </button>
          ))}
        </div>
      </section>
    )}

    <ActionReminders stats={stats} />

    {stats ? (
      <section className="customer-wallet-strip" aria-label="Ringkasan pesanan dan aksi cepat">
        <div className="wallet-strip-metrics">
          <div className="wallet-strip-stat">
            <span>Total pesanan</span>
            <strong>{stats.totalBookings}</strong>
          </div>
          <div className="wallet-strip-divider" aria-hidden="true" />
          <div className="wallet-strip-stat">
            <span>Berjalan</span>
            <strong className="accent-amber">{stats.waitingBookings}</strong>
          </div>
          <div className="wallet-strip-divider" aria-hidden="true" />
          <div className="wallet-strip-stat">
            <span>Selesai</span>
            <strong className="accent-blue">{stats.completedBookings}</strong>
          </div>
        </div>
        <div className="wallet-strip-actions" aria-label="Aksi cepat">
          <Link to="/customer/bookings" className="wallet-quick-action">
            <span className="wallet-quick-circle"><Icon name="calendar" size={18} /></span>
            <span>Pesanan Saya</span>
          </Link>
          <Link to="/help" className="wallet-quick-action">
            <span className="wallet-quick-circle"><Icon name="help" size={18} /></span>
            <span>Bantuan</span>
          </Link>
          <Link to="/profile" className="wallet-quick-action">
            <span className="wallet-quick-circle"><Icon name="user" size={18} /></span>
            <span>Profil</span>
          </Link>
        </div>
      </section>
    ) : (
      <div className="customer-load-retry">
        <Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Muat ulang ringkasan</Button>
      </div>
    )}

    <ol className="customer-steps" aria-label="Cara memesan">
      {steps.map((step, index) => <li key={step.title}><span>{index + 1}</span><div><strong>{step.title}</strong><small>{step.text}</small></div></li>)}
    </ol>

    <div className="section-heading-inline customer-section-heading" id="katalog-layanan">
      <div>
        <div className="eyebrow">KATALOG LAYANAN</div>
        <h2>Pilihan Layanan Buatmu</h2>
      </div>
      {searchQuery && (
        <button type="button" className="text-link button-link-reset" onClick={() => setSearchQuery("")}>
          Reset filter
        </button>
      )}
    </div>

    {servicesFailed ? (
      <div className="customer-service-empty">
        <EmptyState title="Layanan tidak dapat dimuat" description="Periksa koneksi Anda, lalu coba lagi." action={<Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Coba lagi</Button>} />
      </div>
    ) : filteredServices.length ? (
      <div className="customer-service-grid">
        {filteredServices.map((service, index) => (
          <article className="panel customer-service-card visual-service-card" key={service.id}>
            <div className="service-card-visual">
              <ServiceCardArtwork variant={index === 0 ? "room" : "promo"} />
              <span className="service-visual-pill"><Icon name="clock" size={13} />± {service.estimatedMinutes} menit</span>
            </div>
            <div className="service-card-body">
              <h3>{service.title}</h3>
              <p>{service.description}</p>
              <div className="service-provider">
                <span className="provider-avatar">{service.mitraName?.charAt(0) || "M"}</span>
                <div>
                  <strong>{service.mitraName || "Mitra ditentukan setelah pemesanan"}</strong>
                  <small>{service.mitraCity || service.serviceArea || "Mitra tersedia di area Anda"}</small>
                </div>
              </div>
              <div className="customer-service-bottom">
                <div><small>Mulai dari</small><strong>{formatCurrency(service.price)}</strong></div>
                <Button className="customer-order-button button-pill" onClick={() => openBooking(service)}>Pesan Sekarang</Button>
              </div>
            </div>
          </article>
        ))}
      </div>
    ) : services.length ? (
      <div className="customer-service-empty">
        <EmptyState
          icon="search"
          title="Layanan tidak ditemukan"
          description={`Tidak ada layanan yang cocok dengan kata kunci "${searchQuery}".`}
          action={<Button variant="secondary" onClick={() => setSearchQuery("")}>Tampilkan semua layanan</Button>}
        />
      </div>
    ) : (
      <div className="customer-service-empty">
        <EmptyState title="Belum ada layanan kebersihan tersedia" description="Layanan yang aktif akan tampil di sini." action={<Button variant="secondary" onClick={() => loadDashboard()} disabled={loading}>Muat ulang katalog</Button>} />
      </div>
    )}

    {selectedService && <BookingDialog service={selectedService} addons={addons} onClose={() => setSelectedService(null)} onCreated={bookingCreated} />}
    {bookingResult && <BookingResultDialog result={bookingResult} onClose={() => setBookingResult(null)} />}
  </div>;
}
