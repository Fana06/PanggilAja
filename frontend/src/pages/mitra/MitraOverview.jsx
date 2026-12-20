import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Alert, Loading, MetricCard, PageHeading, StatusBadge, Table, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import { formatDistanceKm, formatPoints } from "../../utils/geography";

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
  const heldBalance = stats?.heldBalance ?? 0;
  const nextFee = stats?.nextWithdrawalFee ?? 0;
  const canWithdraw = Boolean(stats?.payoutAccount) && walletBalance >= minWithdrawal;
  const submitWithdrawal = async (event) => {
    event.preventDefault();
    const amount = Number(withdrawAmount);
    if (!Number.isInteger(amount) || amount < minWithdrawal) { setWithdrawError(`Minimal pencairan ${formatCurrency(minWithdrawal)} dalam rupiah bulat.`); return; }
    if (amount > walletBalance) { setWithdrawError("Jumlah pencairan melebihi saldo siap cair."); return; }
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
          <div className="mitra-mobile-card-heading">
            <div><small>{booking.code || `#${booking.id.slice(0, 8).toUpperCase()}`}</small><h3>{booking.service?.title || "Layanan kebersihan"}</h3></div>
            <StatusBadge status={booking.status} context="booking" />
          </div>
          <dl className="mitra-mobile-booking-meta">
            <div><dt>Customer</dt><dd>{booking.customer?.name || "Customer"}</dd></div>
            <div><dt>Jadwal</dt><dd>{formatDate(booking.scheduledAt, true)}</dd></div>
            <div><dt>Area &amp; jarak</dt><dd>{booking.customerArea || booking.serviceCity} · {formatDistanceKm(booking.estimatedDistanceKm ?? booking.transportationDistance)}</dd></div>
            <div><dt>Nilai pesanan</dt><dd>{formatCurrency(booking.totalPrice)}</dd></div>
          </dl>
          <Link className="button button-secondary button-small mitra-mobile-booking-action" to={booking.status === "ACCEPTED" ? "/mitra/schedule" : `/mitra/bookings?status=${booking.status}`}>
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
          { key: "service", label: "Layanan", render: (row) => <div className="table-primary"><strong>{row.service?.title}</strong><small>{row.code ? `${row.code} · ` : ""}{row.customer?.name} · {formatDistanceKm(row.estimatedDistanceKm ?? row.transportationDistance)}</small></div> },
          { key: "scheduledAt", label: "Jadwal", render: (row) => formatDate(row.scheduledAt, true) },
          { key: "totalPrice", label: "Nilai", render: (row) => formatCurrency(row.totalPrice) },
          { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} context="booking" /> }
        ]} rows={bookings.slice(0, 5)} empty="Pesanan baru akan muncul di sini." />
      </section>
      <section className="panel revenue-panel">
        <div className="revenue-top"><span>Saldo siap cair Mitra</span><span className="revenue-icon"><Icon name="activity" size={19} /></span></div>
        <strong>{formatCurrency(walletBalance)}</strong>
        <div className="wallet-points-pill">{formatPoints(walletBalance)} (1 poin = Rp1.000)</div>
        {heldBalance > 0 && (
          <div className="wallet-hold-breakdown">
            <small>Saldo tertahan: <strong>{formatCurrency(heldBalance)}</strong></small>
            <span>
              Jeda 1×24 jam: {formatCurrency(stats?.heldBySettlement || 0)}
              {(stats?.heldByClaims || 0) > 0 ? ` · Klaim aktif: ${formatCurrency(stats.heldByClaims)}` : ""}
            </span>
          </div>
        )}
        <p>
          Pencairan mandiri maks. 1× per hari (min. {formatCurrency(minWithdrawal)}). Gratis transfer {stats?.freeTransfersRemaining ?? 8} dari {stats?.freeTransfersLimit ?? 8} kali tersisa bulan ini
          {nextFee > 0 ? ` · Penarikan berikut dikenakan biaya BI-FAST ${formatCurrency(nextFee)}.` : ". Penarikan terjadwal rutin diproses tiap Senin & Kamis."}
        </p>
        {stats?.payoutAccount
          ? <p className="payout-account-note">Dikirim ke <strong>{stats.payoutAccount.bankName} · {stats.payoutAccount.accountNumber}</strong> a.n. {stats.payoutAccount.accountHolder}. <Link className="text-link" to="/profile">Ubah</Link></p>
          : <p className="payout-account-note">Belum ada rekening pencairan. <Link className="text-link" to="/profile">Lengkapi di Profil</Link></p>}
        <form className="form-stack" onSubmit={submitWithdrawal}>
          <label className="field-label"><span>Jumlah pencairan (Rp)</span><input type="number" min={minWithdrawal} step="1" max={walletBalance} value={withdrawAmount} onChange={(event) => { setWithdrawAmount(event.target.value); setWithdrawError(""); }} disabled={!canWithdraw} required /></label>
          {withdrawError && <Alert type="error" onClose={() => setWithdrawError("")}>{withdrawError}</Alert>}
          <button className="button button-primary" type="submit" disabled={withdrawing || !canWithdraw}>{withdrawing ? "Mengajukan..." : "Ajukan Pencairan"}</button>
        </form>
        <div className="revenue-footer"><span>Total pendapatan (70% jasa + 100% ongkos)</span><strong>{formatCurrency(stats?.completedEarnings)}</strong></div>
        <Link className="text-link wallet-history-link" to="/mitra/wallet">Lihat riwayat transaksi <Icon name="arrowRight" size={15} /></Link>
      </section>
    </div>
    <section className="panel" aria-labelledby="mitra-withdrawal-history">
      <div className="panel-heading"><div><h2 id="mitra-withdrawal-history">Riwayat pencairan</h2><p>Status 10 pengajuan pencairan terakhir.</p></div><Link className="text-link" to="/mitra/wallet?tab=withdrawals">Semua riwayat <Icon name="arrowRight" size={15} /></Link></div>
      <Table columns={[
        { key: "code", label: "Kode", render: (row) => <div className="table-primary"><strong>{row.code || `#${row.id.slice(0, 8)}`}</strong><small>{formatDate(row.createdAt, true)}</small></div> },
        { key: "amount", label: "Nominal", render: (row) => <div className="table-primary"><strong>{formatCurrency(row.amount)}</strong><small>{row.transferFee > 0 ? `Potongan BI-FAST ${formatCurrency(row.transferFee)} · Diterima ${formatCurrency(row.netAmount ?? row.amount - row.transferFee)}` : "Bebas biaya admin"}</small></div> },
        { key: "account", label: "Rekening", render: (row) => row.bankName ? `${row.bankName} · ${row.accountNumber}` : "-" },
        { key: "status", label: "Status", render: (row) => <div className="table-primary"><StatusBadge status={row.status} context="withdrawal" label={withdrawalStatusLabels[row.status]} />{row.status === "REJECTED" && row.rejectionReason && <small>Alasan: {row.rejectionReason}</small>}{row.processedAt && <small>Diproses {formatDate(row.processedAt, true)}</small>}</div> }
      ]} rows={stats?.withdrawals || []} empty="Belum ada pengajuan pencairan." />
    </section>
  </>;
}
