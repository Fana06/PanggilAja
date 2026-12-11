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
      .then(([summary, result]) => { setStats(summary.summary); setBookings(result.bookings.slice(0, 5)); })
      .catch((err) => error(err.message))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="MITRA WORKSPACE" title={`Halo, ${user?.name || "Mitra"}.`} description="Kelola layanan, terima pesanan, dan pantau aktivitas usaha Anda." action={<Link to="/mitra/services" className="button button-primary">Kelola Layanan <Icon name="arrowRight" size={17} /></Link>} />
    <Alert type="error" onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="metrics-grid">
      <MetricCard label="Layanan aktif" value={stats?.activeServices ?? 0} note={`${stats?.totalServices ?? 0} layanan terdaftar`} icon="store" />
      <MetricCard label="Pesanan masuk" value={stats?.pendingBookings ?? 0} note="Menunggu respons Anda" icon="clock" accent="amber" />
      <MetricCard label="Total pesanan" value={stats?.totalBookings ?? 0} note="Sepanjang waktu" icon="calendar" accent="blue" />
      <MetricCard label="Pesanan selesai" value={stats?.completedBookings ?? 0} note="Berhasil diselesaikan" icon="check" accent="violet" />
    </div>
    <div className="section-grid">
      <section className="panel panel-large"><div className="panel-heading"><div><h2>Pesanan terbaru</h2><p>Perbarui status pesanan agar customer mengetahui progresnya.</p></div><Link className="text-link" to="/mitra/bookings">Lihat semua <Icon name="arrowRight" size={15} /></Link></div>
        <Table columns={[
          { key: "service", label: "Layanan", render: (row) => <div className="table-primary"><strong>{row.service?.title}</strong><small>{row.customer?.name}</small></div> },
          { key: "scheduledAt", label: "Jadwal", render: (row) => formatDate(row.scheduledAt, true) },
          { key: "totalPrice", label: "Nilai", render: (row) => formatCurrency(row.totalPrice) },
          { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> }
        ]} rows={bookings} empty="Pesanan baru akan muncul di sini." />
      </section>
      <section className="panel revenue-panel"><div className="revenue-top"><span>Nilai pesanan selesai</span><span className="revenue-icon"><Icon name="activity" size={19} /></span></div><strong>{formatCurrency(stats?.grossCompletedValue)}</strong><p>Akumulasi nilai pesanan berstatus selesai. Belum dikurangi komisi atau biaya lain.</p><div className="revenue-footer"><span>Catatan prototype</span><span>Tanpa pembayaran otomatis</span></div></section>
    </div>
  </>;
}
