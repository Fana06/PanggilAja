import { useEffect, useState } from "react";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

export default function AdminBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const { feedback, error, clearFeedback } = useFeedback();
  useEffect(() => {
    api("/admin/bookings").then((result) => setBookings(result.bookings)).catch((err) => error(err.message)).finally(() => setLoading(false));
  }, []);
  const filtered = filter ? bookings.filter((booking) => booking.status === filter) : bookings;
  return <>
    <PageHeading eyebrow="MONITORING TRANSAKSI" title="Semua pemesanan" description="Pantau seluruh transaksi layanan yang berlangsung di PanggilAja." />
    <Alert type="error" onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs compact" aria-label="Filter status pemesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setFilter(status)}>{label}</button>)}</div>
    <section className="panel">{loading ? <Loading /> : filtered.length === 0 ? <div className="empty-state"><div className="empty-icon">▤</div><h3>Belum ada pemesanan</h3><p>Data akan muncul ketika customer membuat pesanan.</p></div> : <div className="table-wrap"><table><thead><tr><th>Layanan & customer</th><th>Mitra</th><th>Jadwal</th><th>Nilai pesanan</th><th>Status</th><th>Bukti & ulasan</th><th>Dibuat</th></tr></thead><tbody>{filtered.map((booking) => <tr key={booking.id}><td><div className="table-primary"><strong>{booking.service?.title}</strong><small>{booking.customer?.name}</small></div></td><td><div className="table-primary"><strong>{booking.mitra?.mitraProfile?.businessName || booking.mitra?.name}</strong><small>{booking.mitra?.email}</small></div></td><td>{formatDate(booking.scheduledAt, true)}</td><td>{formatCurrency(booking.totalPrice)}</td><td><StatusBadge status={booking.status} /></td><td><div className="admin-booking-evidence">{booking.photos?.filter((photo) => photo.photoType === "COMPLETION").map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>Bukti · {photo.originalName}</a>)}{booking.review && <span>{booking.review.rating}/5 · {booking.review.tags?.join(", ") || booking.review.comment || "Ulasan terkirim"}</span>}{booking.review?.photos?.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>Foto ulasan · {photo.originalName}</a>)}</div></td><td>{formatDate(booking.createdAt)}</td></tr>)}</tbody></table></div>}</section>
  </>;
}
