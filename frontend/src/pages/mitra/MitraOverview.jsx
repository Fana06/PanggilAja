import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Loading, MetricCard, PageHeading, StatusBadge, Table, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";

export default function MitraOverview() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, error, clearFeedback } = useFeedback();
  useEffect(() => {
    Promise.all([api("/dashboard/summary"), api("/bookings")])
      .then(([summary, result]) => { setStats(summary.summary); setBookings(result.bookings); })
      .catch((err) => error(err.message))
      .finally(() => setLoading(false));
  }, []);
  const prioritizedBookings = [
    ...bookings.filter((booking) => booking.status === "PENDING"),
    ...bookings.filter((booking) => ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"].includes(booking.status))
  ].slice(0, 5);
  const nextAction = {
    PENDING: "Tanggapi pesanan",
    ACCEPTED: "Lihat jadwal kerja",
    IN_PROGRESS: "Unggah bukti pekerjaan",
    AWAITING_CONFIRMATION: "Lihat status konfirmasi"
  };
  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="MITRA WORKSPACE" title={`Halo, ${user?.name || "Mitra"}.`} description="Pantau pesanan kebersihan, jadwal kerja, dan layanan Anda." />
    <Alert type="error" onClose={clearFeedback}>{feedback?.message}</Alert>
    <section className="panel mitra-dashboard-bookings" aria-labelledby="mitra-next-bookings">
      <div className="panel-heading">
        <div><h2 id="mitra-next-bookings">Pesanan yang perlu ditindaklanjuti</h2><p>Prioritas pesanan dan jadwal layanan kebersihan terbaru.</p></div>
        <Link className="text-link" to="/mitra/bookings">Semua pesanan <Icon name="arrowRight" size={15} /></Link>
      </div>
      {prioritizedBookings.length ? <div className="mitra-dashboard-mobile-list">
        {prioritizedBookings.map((booking) => <article className="mitra-dashboard-mobile-card" key={booking.id}>
          <div className="mitra-mobile-card-heading"><h3>{booking.service?.title || "Layanan kebersihan"}</h3><StatusBadge status={booking.status} /></div>
          <dl className="mitra-mobile-booking-meta">
            <div><dt>Customer</dt><dd>{booking.customer?.name || "Customer"}</dd></div>
            <div><dt>Jadwal</dt><dd>{formatDate(booking.scheduledAt, true)}</dd></div>
            <div><dt>Nilai pesanan</dt><dd>{formatCurrency(booking.totalPrice)}</dd></div>
          </dl>
          <Link className="button button-secondary button-small mitra-mobile-booking-action" to={`/mitra/bookings?status=${booking.status}`}>
            {nextAction[booking.status] || "Lihat pesanan"} <Icon name="arrowRight" size={15} />
          </Link>
        </article>)}
      </div> : <div className="mitra-dashboard-empty"><p>Tidak ada pesanan yang memerlukan tindakan saat ini.</p><Link to="/mitra/services" className="text-link">Kelola layanan kebersihan <Icon name="arrowRight" size={15} /></Link></div>}
    </section>
    <div className="metrics-grid mitra-metrics">
      <MetricCard label="Pesanan masuk" value={stats?.pendingBookings ?? 0} note="Menunggu respons Anda" icon="clock" accent="amber" />
      <MetricCard label="Layanan aktif" value={stats?.activeServices ?? 0} note={`${stats?.totalServices ?? 0} layanan terdaftar`} icon="store" />
      <MetricCard label="Total pesanan" value={stats?.totalBookings ?? 0} note="Sepanjang waktu" icon="calendar" accent="blue" />
      <MetricCard label="Pesanan selesai" value={stats?.completedBookings ?? 0} note="Berhasil diselesaikan" icon="check" accent="violet" />
    </div>
    <div className="section-grid mitra-overview-grid">
      <section className="panel panel-large mitra-overview-table"><div className="panel-heading"><div><h2>Pesanan terbaru</h2><p>Perbarui status pesanan agar customer mengetahui progresnya.</p></div><Link className="text-link" to="/mitra/bookings">Lihat semua <Icon name="arrowRight" size={15} /></Link></div>
        <Table columns={[
          { key: "service", label: "Layanan", render: (row) => <div className="table-primary"><strong>{row.service?.title}</strong><small>{row.customer?.name}</small></div> },
          { key: "scheduledAt", label: "Jadwal", render: (row) => formatDate(row.scheduledAt, true) },
          { key: "totalPrice", label: "Nilai", render: (row) => formatCurrency(row.totalPrice) },
          { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> }
        ]} rows={bookings.slice(0, 5)} empty="Pesanan baru akan muncul di sini." />
      </section>
      <section className="panel revenue-panel"><div className="revenue-top"><span>Nilai pesanan selesai</span><span className="revenue-icon"><Icon name="activity" size={19} /></span></div><strong>{formatCurrency(stats?.grossCompletedValue)}</strong><p>Akumulasi nilai pesanan berstatus selesai. Belum dikurangi komisi atau biaya lain.</p><div className="revenue-footer"><span>Catatan prototype</span><span>Tanpa pembayaran otomatis</span></div></section>
    </div>
  </>;
}
