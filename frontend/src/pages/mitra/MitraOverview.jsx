import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Loading, MetricCard, PageHeading, StatusBadge, Table, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import { ServiceCartoonIcon } from "../../components/CleaningIllustrations";

const withdrawalStatusLabels = { PENDING: "Diproses", PAID: "Dibayar", REJECTED: "Ditolak", CANCELLED: "Dibatalkan" };

export default function MitraOverview() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState("");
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
  const minWithdrawal = stats?.minWithdrawalAmount ?? 10000;
  const walletBalance = stats?.walletBalance ?? 0;
  const canWithdraw = Boolean(stats?.payoutAccount) && walletBalance >= minWithdrawal;
  const submitWithdrawal = async (event) => {
    event.preventDefault();
    const amount = Number(withdrawAmount);
    if (!Number.isInteger(amount) || amount < minWithdrawal) { setWithdrawError(`Minimal pencairan ${formatCurrency(minWithdrawal)} dalam rupiah bulat.`); return; }
    if (amount > walletBalance) { setWithdrawError("Jumlah pencairan melebihi saldo tersedia."); return; }
    setWithdrawing(true); clearFeedback(); setWithdrawError("");
    try {
      const result = await api("/dashboard/wallet/withdraw", { method: "POST", body: { amount } });
      success(result.message);
      setWithdrawAmount("");
      const summary = await api("/dashboard/summary");
      setStats(summary.summary);
    } catch (err) { setWithdrawError(err.message); }
    finally { setWithdrawing(false); }
  };
  if (loading) return <Loading />;
  return <>
    <PageHeading eyebrow="MITRA WORKSPACE" title={`Halo, ${user?.name || "Mitra"}.`} description="Pantau tawaran, jadwal kerja, dan status pesanan Anda." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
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
      <section className="panel revenue-panel">
        <div className="revenue-top"><span>Saldo Mitra</span><span className="revenue-icon"><Icon name="activity" size={19} /></span></div>
        <strong>{formatCurrency(walletBalance)}</strong>
        <p>Saldo dapat dicairkan satu kali per hari (WIB), minimal {formatCurrency(minWithdrawal)}. Biaya transfer ditanggung perusahaan.</p>
        {stats?.payoutAccount
          ? <p className="payout-account-note">Dikirim ke <strong>{stats.payoutAccount.bankName} · {stats.payoutAccount.accountNumber}</strong> a.n. {stats.payoutAccount.accountHolder}. <Link className="text-link" to="/profile">Ubah</Link></p>
          : <p className="payout-account-note">Belum ada rekening pencairan. <Link className="text-link" to="/profile">Lengkapi di Profil</Link></p>}
        <form className="form-stack" onSubmit={submitWithdrawal}>
          <label className="field-label">Jumlah pencairan (Rp)<input type="number" min={minWithdrawal} step="1" max={walletBalance} value={withdrawAmount} onChange={(event) => { setWithdrawAmount(event.target.value); setWithdrawError(""); }} disabled={!canWithdraw} required /></label>
          {withdrawError && <Alert type="error" onClose={() => setWithdrawError("")}>{withdrawError}</Alert>}
          <button className="button button-primary" type="submit" disabled={withdrawing || !canWithdraw}>{withdrawing ? "Mengajukan..." : "Ajukan Pencairan"}</button>
        </form>
        <div className="revenue-footer"><span>Pendapatan dari pesanan selesai</span><strong>{formatCurrency(stats?.completedEarnings)}</strong></div>
        <Link className="text-link wallet-history-link" to="/mitra/wallet">Lihat riwayat transaksi <Icon name="arrowRight" size={15} /></Link>
      </section>
    </div>
    <section className="panel" aria-labelledby="mitra-withdrawal-history">
      <div className="panel-heading"><div><h2 id="mitra-withdrawal-history">Riwayat pencairan</h2><p>Status 10 pengajuan pencairan terakhir.</p></div><Link className="text-link" to="/mitra/wallet?tab=withdrawals">Semua riwayat <Icon name="arrowRight" size={15} /></Link></div>
      <Table columns={[
        { key: "createdAt", label: "Diajukan", render: (row) => formatDate(row.createdAt, true) },
        { key: "amount", label: "Jumlah", render: (row) => formatCurrency(row.amount) },
        { key: "account", label: "Rekening", render: (row) => row.bankName ? `${row.bankName} · ${row.accountNumber}` : "-" },
        { key: "status", label: "Status", render: (row) => <div className="table-primary"><StatusBadge status={row.status} label={withdrawalStatusLabels[row.status]} />{row.status === "REJECTED" && row.rejectionReason && <small>Alasan: {row.rejectionReason}</small>}{row.processedAt && <small>Diproses {formatDate(row.processedAt, true)}</small>}</div> }
      ]} rows={stats?.withdrawals || []} empty="Belum ada pengajuan pencairan." />
    </section>
  </>;
}
