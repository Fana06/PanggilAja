import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, Loading, MetricCard, PageHeading, StatusBadge, Table, useFeedback } from "../../components/UI";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icons";

export default function AdminOverview() {
  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const { feedback, error, clearFeedback } = useFeedback();

  useEffect(() => {
    Promise.all([api("/dashboard/summary"), api("/admin/bookings")])
      .then(([summary, bookingData]) => { setStats(summary.summary); setBookings(bookingData.bookings.slice(0, 6)); })
      .catch((err) => error(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="ADMINISTRATOR" title="Ringkasan platform" description="Pantau aktivitas PanggilAja dan kelola ekosistem layanan dari satu tempat." action={<Link className="button button-primary" to="/admin/mitras">Periksa mitra <Icon name="arrowRight" size={17} /></Link>} />
    <Alert type="error" onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="metrics-grid">
      <MetricCard label="Total pengguna" value={stats?.totalUsers ?? 0} note="Seluruh akun terdaftar" icon="users" />
      <MetricCard label="Mitra terdaftar" value={stats?.totalMitras ?? 0} note="Akun dengan role mitra" icon="briefcase" accent="blue" />
      <MetricCard label="Menunggu verifikasi" value={stats?.pendingMitras ?? 0} note="Perlu tindakan admin" icon="clock" accent="amber" />
      <MetricCard label="Total pemesanan" value={stats?.totalBookings ?? 0} note={`${stats?.completedBookings ?? 0} pesanan selesai`} icon="calendar" accent="violet" />
    </div>
    <div className="section-grid admin-insight-grid">
      <section className="panel panel-large">
        <div className="panel-heading"><div><h2>Pemesanan terbaru</h2><p>Aktivitas terbaru dari seluruh customer dan mitra.</p></div><Link to="/admin/bookings" className="text-link">Lihat semua <Icon name="arrowRight" size={15} /></Link></div>
        <Table columns={[
          { key: "service", label: "Layanan", render: (row) => <div className="table-primary"><strong>{row.service?.title}</strong><small>{row.customer?.name}</small></div> },
          { key: "mitra", label: "Mitra", render: (row) => row.mitra?.mitraProfile?.businessName || row.mitra?.name },
          { key: "createdAt", label: "Tanggal", render: (row) => formatDate(row.createdAt) },
          { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> }
        ]} rows={bookings} empty="Belum ada pemesanan." />
      </section>
      <section className="panel admin-side-panel">
        <div className="panel-heading"><div><h2>Perlu perhatian</h2><p>Hal yang membutuhkan tindak lanjut.</p></div></div>
        <div className="attention-card"><div className="attention-icon amber"><Icon name="clock" size={18} /></div><div><strong>{stats?.pendingMitras ?? 0} pendaftaran mitra</strong><p>Menunggu pemeriksaan kelengkapan data.</p><Link to="/admin/mitras">Buka verifikasi <Icon name="arrowRight" size={14} /></Link></div></div>
        <div className="attention-card"><div className="attention-icon blue"><Icon name="calendar" size={18} /></div><div><strong>{stats?.totalBookings ?? 0} total pemesanan</strong><p>Pantau perkembangan seluruh layanan.</p><Link to="/admin/bookings">Lihat pemesanan <Icon name="arrowRight" size={14} /></Link></div></div>
        <div className="admin-note"><span><Icon name="shield" size={16} /></span><p>Pastikan mitra telah diverifikasi sebelum menawarkan layanan ke customer.</p></div>
      </section>
    </div>
    <div className="subtle-summary">
      <span>Nilai total pesanan selesai (gross): <strong>{formatCurrency(stats?.grossCompletedValue)}</strong></span>
      <span>Komisi platform (30% jasa & add-on): <strong>{formatCurrency(stats?.platformCommission)}</strong></span>
      <span>Saldo Dana Proteksi: <strong>{formatCurrency(stats?.protectionFundBalance)}</strong></span>
    </div>
  </>;
}
