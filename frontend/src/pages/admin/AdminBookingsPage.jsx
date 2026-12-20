import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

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
    setBookings(result.bookings);
  };
  useEffect(() => {
    Promise.all([api("/admin/bookings"), api("/admin/users?role=MITRA")])
      .then(([bookingResult, userResult]) => {
        setBookings(bookingResult.bookings);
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
    <PageHeading eyebrow="MONITORING TRANSAKSI" title="Semua pemesanan" description="Pantau seluruh transaksi layanan yang berlangsung di PanggilAja." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs compact" aria-label="Filter status pemesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setFilter(status)}>{label}</button>)}</div>
    <section className="panel">{loading ? <Loading /> : filtered.length === 0 ? <div className="empty-state"><div className="empty-icon">▤</div><h3>Belum ada pemesanan</h3><p>Data akan muncul ketika customer membuat pesanan.</p></div> : <div className="table-wrap"><table>
      <thead><tr><th>Layanan & customer</th><th>Mitra</th><th>Jadwal</th><th>Nilai pesanan</th><th>Status</th><th>Pembayaran</th><th>Tugaskan</th><th>Bukti & ulasan</th><th>Dibuat</th></tr></thead>
      <tbody>{filtered.map((booking) => {
        const pendingOffers = booking.offers?.filter((offer) => offer.status === "PENDING") || [];
        const canAssign = booking.status === "PENDING" && pendingOffers.length === 0;
        const selectedMitra = selectedMitras[booking.id] || booking.mitraId || "";
        return <tr key={booking.id}>
          <td><div className="table-primary"><strong>{booking.service?.title}</strong><small>{booking.customer?.name}</small></div></td>
          <td><div className="table-primary"><strong>{booking.mitra?.mitraProfile?.businessName || booking.mitra?.name || (pendingOffers.length ? `${pendingOffers.length} penawaran terkirim` : "Belum ditugaskan")}</strong><small>{booking.mitra?.email || pendingOffers.map((offer) => offer.mitra?.mitraProfile?.businessName || offer.mitra?.name).join(", ")}</small></div></td>
          <td>{formatDate(booking.scheduledAt, true)}</td>
          <td>{formatCurrency(booking.totalPrice)}</td>
          <td><StatusBadge status={booking.status} /></td>
          <td>{booking.payment?.status === "VERIFIED" ? "Terverifikasi" : booking.payment?.status === "REJECTED" ? "Ditolak" : booking.payment ? (["CANCELLED", "EXPIRED"].includes(booking.status) ? "Dibatalkan" : "Menunggu verifikasi") : (["CANCELLED", "EXPIRED"].includes(booking.status) ? "Tidak dibayar" : "Belum diunggah")}</td>
          <td>{canAssign ? <div className="admin-booking-assign">
            <select aria-label={`Pilih Mitra untuk pesanan ${booking.id.slice(0, 8)}`} value={selectedMitra} onChange={(event) => setSelectedMitras((current) => ({ ...current, [booking.id]: event.target.value }))}>
              <option value="">Pilih Mitra</option>
              {mitras.map((mitra) => <option value={mitra.id} key={mitra.id}>{mitra.mitraProfile?.businessName || mitra.name}</option>)}
            </select>
            <button type="button" className="button button-secondary button-small" disabled={!selectedMitra || busyBookingId === booking.id} onClick={() => assignMitra(booking)}>{busyBookingId === booking.id ? "Mengirim..." : "Kirim Penawaran"}</button>
          </div> : booking.status === "PENDING" ? pendingOffers.length ? "Menunggu Mitra merespons" : "Belum ada penawaran aktif" : "—"}</td>
          <td><div className="admin-booking-evidence">
            {booking.photos?.filter((photo) => photo.photoType === "COMPLETION").map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>Bukti · {photo.originalName}</a>)}
            {booking.review && <span>{booking.review.rating}/5 · {booking.review.tags?.join(", ") || booking.review.comment || "Ulasan terkirim"}</span>}
            {booking.review?.photos?.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>Foto ulasan · {photo.originalName}</a>)}
          </div></td>
          <td>{formatDate(booking.createdAt)}</td>
        </tr>;
      })}</tbody>
    </table></div>}</section>
  </>;
}
