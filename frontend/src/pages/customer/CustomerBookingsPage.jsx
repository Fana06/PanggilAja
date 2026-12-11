import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

export default function CustomerBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [actionToConfirm, setActionToConfirm] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, comment: "" });
  const { feedback, success, error, clearFeedback } = useFeedback();
  const load = async () => { const result = await api("/bookings"); setBookings(result.bookings); };
  useEffect(() => { load().catch((err) => error(err.message)).finally(() => setLoading(false)); }, []);
  const act = async (booking, endpoint, body = {}) => {
    setBusyId(booking.id); clearFeedback();
    try { const result = await api(`/bookings/${booking.id}/${endpoint}`, { method: "PATCH", body }); success(result.message); setActionToConfirm(null); await load(); }
    catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const submitReview = async (event) => {
    event.preventDefault(); if (!reviewing) return; setBusyId(reviewing.id);
    try {
      const result = await api(`/bookings/${reviewing.id}/review`, { method: "POST", body: reviewForm });
      success(result.message); setReviewing(null); setReviewForm({ rating: 5, comment: "" }); await load();
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const filtered = filter ? bookings.filter((booking) => booking.status === filter) : bookings;

  return <>
    <PageHeading eyebrow="RIWAYAT CUSTOMER" title="Pesanan saya" description="Pantau status layanan, konfirmasi pekerjaan selesai, dan beri ulasan kepada mitra." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs compact" aria-label="Filter status pesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setFilter(status)}>{label}</button>)}</div>
    {loading ? <Loading /> : filtered.length === 0 ? <div className="panel"><div className="empty-state"><div className="empty-icon">▤</div><h3>Belum ada pemesanan</h3><p>Pesanan yang Anda buat akan muncul di sini.</p></div></div> : <div className="booking-list">
      {filtered.map((booking) => <article className="panel booking-card customer-booking-card" key={booking.id}>
        <div className="booking-main">
          <div className="booking-card-heading"><div><div className="service-category-text">{booking.service?.category?.name}</div><h2>{booking.service?.title}</h2></div><StatusBadge status={booking.status} /></div>
          <div className="booking-detail-grid"><div><small>Mitra</small><strong>{booking.mitra?.mitraProfile?.businessName || booking.mitra?.name}</strong><span>{booking.mitra?.email}</span></div><div><small>Jadwal</small><strong>{formatDate(booking.scheduledAt, true)}</strong></div><div><small>Alamat layanan</small><strong>{booking.serviceAddress}</strong></div><div><small>Nilai pesanan</small><strong>{formatCurrency(booking.totalPrice)}</strong></div></div>
          {booking.notes && <div className="booking-note"><small>Catatan</small><p>{booking.notes}</p></div>}
          {booking.status === "PENDING" && <div className="booking-actions"><Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setActionToConfirm({ booking, endpoint: "cancel" })}>Batalkan Pesanan</Button></div>}
          {booking.status === "ACCEPTED" && <div className="booking-actions"><span className="inline-note"><span>✓</span> Mitra menerima pesanan. Menunggu pekerjaan dimulai.</span><Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setActionToConfirm({ booking, endpoint: "cancel" })}>Batalkan Pesanan</Button></div>}
          {booking.status === "AWAITING_CONFIRMATION" && <div className="booking-actions"><Button disabled={busyId === booking.id} onClick={() => setActionToConfirm({ booking, endpoint: "confirm" })}>Konfirmasi Selesai</Button></div>}
          {booking.status === "COMPLETED" && !booking.review && <div className="booking-actions"><Button variant="secondary" onClick={() => { clearFeedback(); setReviewing(booking); setReviewForm({ rating: 5, comment: "" }); }}>Berikan Ulasan</Button></div>}
          {booking.review && <div className="review-preview"><strong>{"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}</strong><span>{booking.review.comment || "Anda telah memberikan rating untuk layanan ini."}</span></div>}
        </div>
        <div className="booking-date"><small>ID PESANAN</small><strong>#{booking.id.slice(0, 8).toUpperCase()}</strong><span>Dibuat {formatDate(booking.createdAt)}</span></div>
      </article>)}
    </div>}
    {actionToConfirm && <ConfirmDialog
      title={actionToConfirm.endpoint === "cancel" ? "Batalkan pesanan?" : "Konfirmasi pekerjaan selesai?"}
      description={actionToConfirm.endpoint === "cancel"
        ? `Pesanan “${actionToConfirm.booking.service?.title}” akan dibatalkan.`
        : "Konfirmasi hanya setelah layanan selesai sesuai kesepakatan."}
      confirmLabel={actionToConfirm.endpoint === "cancel" ? "Batalkan pesanan" : "Konfirmasi selesai"}
      danger={actionToConfirm.endpoint === "cancel"}
      busy={busyId === actionToConfirm.booking.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setActionToConfirm(null); clearFeedback(); }}
      onConfirm={() => act(actionToConfirm.booking, actionToConfirm.endpoint)}
    />}
    {reviewing && <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title">
      <div className="modal-header"><div><div className="eyebrow">PENILAIAN LAYANAN</div><h2 id="review-dialog-title">{reviewing.service?.title}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir ulasan" onClick={() => setReviewing(null)} disabled={busyId === reviewing.id}>×</button></div>
      {feedback?.type === "error" && <Alert type="error">{feedback.message}</Alert>}
      <form className="form-stack" onSubmit={submitReview}><label className="field-label">Rating<select value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} bintang</option>)}</select></label><label className="field-label">Komentar <span className="field-optional">(opsional)</span><textarea rows={4} value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} placeholder="Bagaimana pengalaman Anda menggunakan layanan ini?" /></label><div className="form-actions"><Button variant="secondary" onClick={() => setReviewing(null)} disabled={busyId === reviewing.id}>Batal</Button><Button type="submit" loading={busyId === reviewing.id} loadingLabel="Mengirim ulasan...">Kirim Ulasan</Button></div></form>
    </section></div>}
  </>;
}
