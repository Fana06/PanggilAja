import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import { formatDistanceKm } from "../../utils/geography";

const photoTypeLabels = { BEFORE: "Foto Sebelum", AFTER: "Foto Sesudah", COMPLETION: "Bukti Selesai", REVIEW: "Ulasan" };

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [mitras, setMitras] = useState([]);
  const [selectedMitras, setSelectedMitras] = useState({});
  const [busyBookingId, setBusyBookingId] = useState(null);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const { feedback, error, success, clearFeedback } = useFeedback();

  const loadBookings = async () => {
    const result = await api("/admin/bookings");
    setBookings(result.bookings || []);
  };

  useEffect(() => {
    Promise.all([api("/admin/bookings"), api("/admin/users?role=MITRA")])
      .then(([bookingResult, userResult]) => {
        setBookings(bookingResult.bookings || []);
        setMitras((userResult.users || []).filter((user) =>
          user.status === "ACTIVE"
          && user.mitraProfile?.verificationStatus === "APPROVED"
          && user.mitraProfile?.businessType === "CLEANING"
        ));
      })
      .catch((err) => error(err.message))
      .finally(() => setLoading(false));
  }, []);

  const assignMitra = async (booking) => {
    const mitraId = selectedMitras[booking.id] || booking.mitraId;
    if (!mitraId) { error("Pilih Mitra yang akan ditugaskan."); return; }
    setBusyBookingId(booking.id); clearFeedback();
    try {
      const result = await api(`/admin/bookings/${booking.id}/assign`, { method: "PATCH", body: { mitraId } });
      success(result.message);
      await loadBookings();
    } catch (err) { error(err.message); }
    finally { setBusyBookingId(null); }
  };

  const filtered = filter ? bookings.filter((booking) => booking.status === filter) : bookings;

  return <>
    <PageHeading eyebrow="MONITORING TRANSAKSI" title="Semua pemesanan" description="Pantau seluruh kode transaksi, jarak layanan, foto sebelum-sesudah, klaim, dan penugasan Mitra." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs compact" aria-label="Filter status pemesanan">
      {bookingStatusFilters.map(({ status, label }) => (
        <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setFilter(status)}>
          {label} ({status ? bookings.filter((b) => b.status === status).length : bookings.length})
        </button>
      ))}
    </div>

    {loading ? <section className="panel"><Loading /></section> : filtered.length === 0 ? (
      <section className="panel">
        <div className="empty-state">
          <div className="empty-icon">▤</div>
          <h3>Belum ada pemesanan</h3>
          <p>Data akan muncul ketika customer membuat pesanan.</p>
        </div>
      </section>
    ) : (
      <div className="admin-booking-cards">
        {filtered.map((booking) => {
          const pendingOffers = booking.offers?.filter((offer) => offer.status === "PENDING") || [];
          const canAssign = booking.status === "PENDING" && pendingOffers.length === 0;
          const selectedMitra = selectedMitras[booking.id] || booking.mitraId || "";
          const paymentText = booking.payment?.status === "VERIFIED"
            ? "Terverifikasi"
            : booking.payment?.status === "REJECTED"
              ? "Ditolak"
              : booking.payment
                ? (["CANCELLED", "EXPIRED"].includes(booking.status) ? "Dibatalkan" : "Menunggu verifikasi")
                : (["CANCELLED", "EXPIRED"].includes(booking.status) ? "Tidak dibayar" : "Belum diunggah");
          const distanceVal = booking.priceBreakdown?.actualDistanceKm ?? booking.transportationDistance ?? booking.estimatedDistanceKm;

          return (
            <article className="panel admin-booking-card" key={booking.id}>
              <div className="admin-booking-card-top">
                <div>
                  <div className="admin-booking-code-row">
                    <span className="booking-code">{booking.code || `BK-${booking.id.slice(0, 8).toUpperCase()}`}</span>
                    <span className="muted-date">{formatDate(booking.createdAt, true)}</span>
                  </div>
                  <h2>{booking.service?.title}</h2>
                  <p>Customer: <strong>{booking.customer?.name}</strong>{booking.customerArea ? ` · ${booking.customerArea}` : ""}</p>
                </div>
                <div className="admin-booking-badges">
                  <StatusBadge status={booking.status} />
                  {booking.payment && <StatusBadge status={booking.payment.status} context="payment" label={`Bayar: ${paymentText}`} />}
                  {booking.claims?.length > 0 && <StatusBadge status={booking.claims[0].status} context="claim" label={`Klaim ${booking.claims[0].code}`} />}
                </div>
              </div>

              <div className="admin-booking-meta-grid">
                <div>
                  <small>Mitra bertugas</small>
                  <strong>{booking.mitra?.mitraProfile?.businessName || booking.mitra?.name || (pendingOffers.length ? `${pendingOffers.length} penawaran aktif` : "Belum ditugaskan")}</strong>
                  {pendingOffers.length > 0 && <span className="meta-subtext">{pendingOffers.map((o) => o.mitra?.mitraProfile?.businessName || o.mitra?.name).join(", ")}</span>}
                </div>
                <div>
                  <small>Jadwal kedatangan</small>
                  <strong>{formatDate(booking.scheduledAt, true)}</strong>
                </div>
                <div>
                  <small>Luas &amp; jarak</small>
                  <strong>{booking.roomArea ? `${booking.roomArea} m²` : "—"} · {formatDistanceKm(distanceVal)}</strong>
                  {booking.distanceFee > 0 && <span className="meta-subtext">Ongkos {formatCurrency(booking.distanceFee)}</span>}
                </div>
                <div>
                  <small>Total &amp; pembayaran</small>
                  <strong>{formatCurrency(booking.totalPrice)}</strong>
                  <span className="meta-subtext">{paymentText}</span>
                </div>
              </div>

              {booking.onSiteAdjusted && booking.onSiteAdjustmentNote && (
                <div className="booking-note"><small>Cek lokasi Mitra</small><p>{booking.onSiteAdjustmentNote}</p></div>
              )}

              {(booking.photos?.length > 0 || booking.review || booking.customerReview) && (
                <div className="admin-evidence-bar">
                  <div className="admin-evidence-links">
                    {booking.photos?.map((photo) => (
                      <a className="evidence-chip" href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>
                        <span>{photoTypeLabels[photo.photoType] || photo.photoType}:</span>{" "}
                        <small>{photo.originalName}</small>
                      </a>
                    ))}
                  </div>
                  <div className="admin-review-chips">
                    {booking.review && <span className="review-summary-chip">Customer → Mitra: ★ {booking.review.rating}/5 {booking.review.comment || booking.review.tags?.join(", ")}</span>}
                    {booking.customerReview && <span className="review-summary-chip">Mitra → Customer: ★ {booking.customerReview.rating}/5 {booking.customerReview.comment || ""}</span>}
                  </div>
                </div>
              )}

              {canAssign && (
                <div className="admin-booking-assign-bar">
                  <select aria-label={`Pilih Mitra untuk pesanan ${booking.code || booking.id.slice(0, 8)}`} value={selectedMitra} onChange={(event) => setSelectedMitras((current) => ({ ...current, [booking.id]: event.target.value }))}>
                    <option value="">Pilih Mitra aktif untuk penugasan manual...</option>
                    {mitras.map((mitra) => <option value={mitra.id} key={mitra.id}>{mitra.mitraProfile?.businessName || mitra.name} ({mitra.mitraProfile?.areaLabel || mitra.mitraProfile?.city || "Yogyakarta"})</option>)}
                  </select>
                  <Button variant="secondary" size="small" disabled={!selectedMitra || busyBookingId === booking.id} onClick={() => assignMitra(booking)}>
                    {busyBookingId === booking.id ? "Mengirim..." : "Kirim Penawaran"}
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    )}
  </>;
}
