import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

export default function MitraBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [rejectingBooking, setRejectingBooking] = useState(null);
  const { feedback, success, error, clearFeedback } = useFeedback();
  const load = async () => { const result = await api("/bookings"); setBookings(result.bookings); };
  useEffect(() => { load().catch((err) => error(err.message)).finally(() => setLoading(false)); }, []);

  const act = async (booking, action, payload) => {
    setBusyId(booking.id); clearFeedback();
    try {
      const result = await api(`/bookings/${booking.id}/${action}`, { method: "PATCH", body: payload });
      success(result.message);
      if (payload.action === "REJECT") setRejectingBooking(null);
      await load();
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const filtered = filter ? bookings.filter((booking) => booking.status === filter) : bookings;
  return <>
    <PageHeading eyebrow="PENGELOLAAN PESANAN" title="Pesanan masuk" description="Tanggapi pesanan customer dan perbarui progres pekerjaan secara bertahap." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs compact" aria-label="Filter status pesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setFilter(status)}>{label}</button>)}</div>
    {loading ? <Loading /> : filtered.length === 0 ? <div className="panel"><div className="empty-state"><div className="empty-icon">▤</div><h3>Tidak ada pesanan</h3><p>Pesanan dari customer akan tampil pada halaman ini.</p></div></div> : <div className="booking-list">
      {filtered.map((booking) => <article className="panel booking-card" key={booking.id}>
        <div className="booking-main">
          <div className="booking-card-heading"><div><div className="service-category-text">{booking.service?.category?.name}</div><h2>{booking.service?.title}</h2></div><StatusBadge status={booking.status} /></div>
          <div className="booking-detail-grid"><div><small>Customer</small><strong>{booking.customer?.name}</strong><span>{booking.customer?.email}</span></div><div><small>Jadwal</small><strong>{formatDate(booking.scheduledAt, true)}</strong></div><div><small>Alamat layanan</small><strong>{booking.serviceAddress}</strong></div><div><small>Nilai pesanan</small><strong>{formatCurrency(booking.totalPrice)}</strong></div></div>
          {booking.notes && <div className="booking-note"><small>Catatan customer</small><p>{booking.notes}</p></div>}
          {booking.status === "PENDING" && <div className="booking-actions"><Button onClick={() => act(booking, "mitra-action", { action: "ACCEPT" })} loading={busyId === booking.id} loadingLabel="Memproses pesanan...">Terima Pesanan</Button><Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setRejectingBooking(booking)}>Tolak Pesanan</Button></div>}
          {booking.status === "ACCEPTED" && <div className="booking-actions"><Button onClick={() => act(booking, "mitra-status", { status: "IN_PROGRESS" })} loading={busyId === booking.id} loadingLabel="Memulai pekerjaan...">Mulai Pekerjaan</Button></div>}
          {booking.status === "IN_PROGRESS" && <div className="booking-actions"><Button onClick={() => act(booking, "mitra-status", { status: "AWAITING_CONFIRMATION" })} loading={busyId === booking.id} loadingLabel="Mengirim penyelesaian...">Ajukan Penyelesaian ke Customer</Button></div>}
          {booking.status === "AWAITING_CONFIRMATION" && <div className="inline-note"><span>◷</span> Menunggu customer mengonfirmasi pekerjaan selesai.</div>}
          {booking.status === "COMPLETED" && booking.review && <div className="review-preview"><strong>{"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}</strong><span>{booking.review.comment || "Customer memberikan rating."}</span></div>}
        </div>
        <div className="booking-date"><small>ID PESANAN</small><strong>#{booking.id.slice(0, 8).toUpperCase()}</strong><span>Dibuat {formatDate(booking.createdAt)}</span></div>
      </article>)}
    </div>}
    {rejectingBooking && <ConfirmDialog
      title="Tolak pesanan?"
      description={`Pesanan “${rejectingBooking.service?.title}” dari ${rejectingBooking.customer?.name} akan ditolak.`}
      confirmLabel="Tolak pesanan"
      danger
      busy={busyId === rejectingBooking.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setRejectingBooking(null); clearFeedback(); }}
      onConfirm={() => act(rejectingBooking, "mitra-action", { action: "REJECT" })}
    />}
  </>;
}
