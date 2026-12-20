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
  const kpis = stats?.kpis;
  return <>
    <PageHeading eyebrow="ADMINISTRATOR" title="Ringkasan & KPI Platform" description="Pantau KPI Proposal Week 14, BEP, aktivitas ekosistem, dan saldo Dana Proteksi." action={<Link className="button button-primary" to="/admin/mitras">Periksa mitra <Icon name="arrowRight" size={17} /></Link>} />
    <Alert type="error" onClose={clearFeedback}>{feedback?.message}</Alert>
    {kpis?.protectionMonthlyAlert && (
      <Alert type="warning">Peringatan Dana Proteksi: Kompensasi klaim melebihi Rp500.000/bulan selama 2 bulan berturut-turut. Evaluasi Mitra &amp; pertimbangkan kenaikan iuran menjadi Rp1.500/pesanan.</Alert>
    )}
    <div className="metrics-grid">
      <MetricCard label="Pesanan bulan ini (WIB)" value={`${kpis?.monthlyCompletedBookings ?? 0} / ${kpis?.bepTarget ?? 140}`} note={`BEP normal ${kpis?.bepTarget ?? 140} · Bulan 1–3: ${kpis?.bepEarlyTarget ?? 167}`} icon="calendar" />
      <MetricCard label="Ketepatan waktu kedatangan" value={`${kpis?.onTimeRate ?? 100}%`} note={`Target KPI ≥ ${kpis?.targetOnTimeRate ?? 90}% (maks. +15 mnt)`} icon="clock" accent="blue" />
      <MetricCard label="Rata-rata rating Mitra" value={kpis?.avgMitraRating ? `${kpis.avgMitraRating} / 5` : "Belum ada"} note={`Target ≥ ${kpis?.targetRating ?? 4.3} · Klaim ${kpis?.claimRate ?? 0}%`} icon="activity" accent="amber" />
      <MetricCard label="Mitra aktif & Dana Proteksi" value={`${kpis?.activeMitrasCount ?? 0} / ${kpis?.targetActiveMitras ?? 6}`} note={`Dana Proteksi: ${formatCurrency(stats?.protectionFundBalance)}`} icon="shield" accent="violet" />
    </div>
    <div className="section-grid admin-insight-grid">
      <section className="panel panel-large">
        <div className="panel-heading"><div><h2>Pemesanan terbaru</h2><p>Aktivitas terbaru dari seluruh customer dan mitra.</p></div><Link to="/admin/bookings" className="text-link">Lihat semua <Icon name="arrowRight" size={15} /></Link></div>
        <div className="admin-recent-cards">
          {bookings.length === 0 ? (
            <div className="empty-state"><p>Belum ada pemesanan.</p></div>
          ) : bookings.map((row) => (
            <div className="admin-recent-row" key={row.id}>
              <div>
                <strong>{row.code ? `${row.code} · ` : ""}{row.service?.title}</strong>
                <small>{row.customer?.name} · {row.mitra?.mitraProfile?.businessName || row.mitra?.name || "Belum ada Mitra"}</small>
              </div>
              <div className="admin-recent-right">
                <small>{formatDate(row.createdAt)}</small>
                <StatusBadge status={row.status} />
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="panel admin-side-panel">
        <div className="panel-heading"><div><h2>Perlu perhatian</h2><p>Hal yang membutuhkan tindak lanjut.</p></div></div>
        <div className="attention-card"><div className="attention-icon amber"><Icon name="clock" size={18} /></div><div><strong>{stats?.pendingMitras ?? 0} pendaftaran mitra</strong><p>Menunggu pemeriksaan kelengkapan data &amp; wawancara.</p><Link to="/admin/mitras">Buka verifikasi <Icon name="arrowRight" size={14} /></Link></div></div>
        <div className="attention-card"><div className="attention-icon blue"><Icon name="calendar" size={18} /></div><div><strong>{stats?.totalBookings ?? 0} total pemesanan</strong><p>Pesanan aktif: {stats?.activeBookings ?? 0} · Pembayaran pending: {stats?.pendingPayments ?? 0}</p><Link to="/admin/bookings">Lihat pemesanan <Icon name="arrowRight" size={14} /></Link></div></div>
        <div className="admin-note"><span><Icon name="shield" size={16} /></span><p>Pembagian 70% Mitra + 100% ongkos transportasi; 30% platform (termasuk alokasi Dana Proteksi Rp1.000/pesanan).</p></div>
      </section>
    </div>
    <div className="subtle-summary">
      <span>Nilai total pesanan selesai (gross): <strong>{formatCurrency(stats?.grossCompletedValue)}</strong></span>
      <span>Komisi platform (30% jasa &amp; add-on): <strong>{formatCurrency(stats?.platformCommission)}</strong></span>
      <span>Saldo Dana Proteksi: <strong>{formatCurrency(stats?.protectionFundBalance)}</strong></span>
      <span>Pelanggan memesan ulang: <strong>{kpis?.repeatCustomerRate ?? 0}%</strong> (target ≥ 30%)</span>
    </div>
  </>;
}
