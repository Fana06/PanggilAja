import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Loading, MetricCard, StatusBadge, Table, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import { ServiceCartoonIcon } from "../../components/CleaningIllustrations";

export default function MitraOverview() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const { feedback, success, error, clearFeedback } = useFeedback();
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
  const submitWithdrawal = async (event) => {
    event.preventDefault();
    const amount = Number(withdrawAmount);
    if (!amount || amount <= 0) { error("Masukkan jumlah pencairan yang valid."); return; }
    setWithdrawing(true); clearFeedback();
    try {
      const result = await api("/dashboard/wallet/withdraw", { method: "POST", body: { amount } });
      success(result.message);
      setWithdrawAmount("");
      const summary = await api("/dashboard/summary");
      setStats(summary.summary);
    } catch (err) { error(err.message); }
    finally { setWithdrawing(false); }
  };
  if (loading) return <Loading />;
  return <>
    <section className="mitra-hero-banner" aria-label="Ringkasan Mitra">
      <div className="mitra-hero-copy">
        <span className="superapp-sparkle-pill">✦ Mitra Workspace</span>
        <h1>Halo, {user?.name || "Mitra"}!</h1>
        <p>Pantau tawaran masuk, jadwal kerja hari ini, dan kelola saldo pendapatan Anda dalam satu layar.</p>
      </div>
      <div className="mitra-hero-side">
        <span className="mitra-hero-badge-icon"><ServiceCartoonIcon variant="promo" size={50} /></span>
        <Link className="superapp-hero-cta" to="/mitra/bookings">Kelola Pesanan <Icon name="arrowRight" size={15} /></Link>
      </div>
    </section>
    <Alert type={feedback?.type || "error"} onClose={clearFeedback}>{feedback?.message}</Alert>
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
      </div> : <div className="mitra-dashboard-empty"><p>Tidak ada pesanan yang memerlukan tindakan saat ini.</p><Link to="/mitra/bookings" className="text-link">Lihat pesanan <Icon name="arrowRight" size={15} /></Link></div>}
    </section>
    <div className="metrics-grid mitra-metrics">
      <MetricCard label="Pesanan masuk" value={stats?.pendingBookings ?? 0} note="Menunggu respons Anda" icon="clock" accent="amber" />
      <MetricCard label="Jadwal hari ini" value={stats?.todayBookings ?? 0} note="Pesanan terjadwal" icon="clock" />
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
      <section className="panel revenue-panel mitra-wallet-card">
        <div className="mitra-wallet-header">
          <div className="revenue-top">
            <span>Saldo Mitra Tersedia</span>
            <span className="revenue-icon"><Icon name="activity" size={18} /></span>
          </div>
          <strong>{formatCurrency(stats?.walletBalance ?? 0)}</strong>
          <div className="mitra-wallet-chip">
            <span>Nilai pesanan selesai</span>
            <b>{formatCurrency(stats?.grossCompletedValue)}</b>
          </div>
        </div>
        <div className="mitra-wallet-body">
          <p>Saldo dapat dicairkan satu kali per hari. Biaya transfer ditanggung perusahaan.</p>
          <form className="form-stack" onSubmit={submitWithdrawal}>
            <label className="field-label">Jumlah pencairan (Rp)<input type="number" min="1" max={stats?.walletBalance ?? 0} value={withdrawAmount} onChange={(event) => setWithdrawAmount(event.target.value)} required /></label>
            <button className="button button-primary button-pill" type="submit" disabled={withdrawing || !(stats?.walletBalance > 0)}>{withdrawing ? "Mengajukan..." : "Ajukan Pencairan"}</button>
          </form>
        </div>
      </section>
    </div>
  </>;
}
