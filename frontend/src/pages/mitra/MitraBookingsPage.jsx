import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import PhotoPicker from "../../components/PhotoPicker";

export default function MitraBookingsPage() {
  const location = useLocation();
  const isSchedule = location.pathname === "/mitra/schedule";
  const [bookings, setBookings] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFilter = searchParams.get("status") || "";
  const filter = bookingStatusFilters.some(({ status }) => status === requestedFilter) ? requestedFilter : "";
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [rejectingBooking, setRejectingBooking] = useState(null);
  const [evidenceFiles, setEvidenceFiles] = useState({});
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
  const uploadEvidence = async (booking) => {
    const files = evidenceFiles[booking.id] || [];
    if (!files.length) {
      error("Pilih minimal satu foto bukti pekerjaan.");
      return;
    }
    setBusyId(booking.id); clearFeedback();
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    try {
      const result = await api(`/bookings/${booking.id}/photos/completion`, { method: "POST", body });
      setEvidenceFiles((current) => ({ ...current, [booking.id]: [] }));
      success(result.message);
      await load();
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const filtered = isSchedule
    ? bookings.filter((booking) => ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"].includes(booking.status))
      .sort((a, b) => new Date(a.scheduledAt || 8640000000000000) - new Date(b.scheduledAt || 8640000000000000))
    : filter ? bookings.filter((booking) => booking.status === filter) : bookings;
  return <>
    <PageHeading eyebrow={isSchedule ? "JADWAL KERJA" : "PENGELOLAAN PESANAN"} title={isSchedule ? "Jadwal kerja" : "Pesanan masuk"} description={isSchedule ? "Lihat pesanan yang telah diterima dan pekerjaan yang sedang berjalan." : "Tanggapi pesanan customer dan perbarui progres pekerjaan secara bertahap."} />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    {!isSchedule && <div className="filter-tabs compact" aria-label="Filter status pesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setSearchParams(status ? { status } : {})}>{label}</button>)}</div>}
    {loading ? <Loading /> : filtered.length === 0 ? <div className="panel"><div className="empty-state"><div className="empty-icon">▤</div><h3>Tidak ada pesanan</h3><p>{isSchedule ? "Pesanan yang diterima atau sedang dikerjakan akan tampil di sini." : "Pesanan dari customer akan tampil pada halaman ini."}</p></div></div> : <div className="booking-list">
      {filtered.map((booking) => <article className="panel booking-card" key={booking.id}>
        <div className="booking-main">
          <div className="booking-card-heading"><div><h2>{booking.service?.title}</h2></div><StatusBadge status={booking.status} /></div>
          <div className="booking-detail-grid"><div><small>Customer</small><strong>{booking.customer?.name}</strong>{booking.customer?.phone && <span>{booking.customer.phone}</span>}</div><div><small>Jadwal</small><strong>{formatDate(booking.scheduledAt, true)}</strong></div><div><small>Alamat layanan</small><strong>{booking.addressHidden ? booking.serviceCity : booking.serviceAddress}</strong><span>{booking.addressHidden ? "Alamat lengkap & kontak tampil setelah pesanan diterima" : booking.serviceCity}</span></div><div><small>Nilai pesanan</small><strong>{formatCurrency(booking.totalPrice)}</strong></div></div>
          {(booking.roomArea || booking.selectedAddons?.length > 0) && <div className="booking-note"><small>Rincian kebutuhan</small><p>{booking.roomArea ? `Luas ruangan ${booking.roomArea} m².` : ""}{booking.selectedAddons?.length > 0 ? ` Add-on: ${booking.selectedAddons.map((addon) => `${addon.name} (${addon.quantity})`).join(", ")}.` : ""}</p></div>}
          {booking.notes && <div className="booking-note"><small>Catatan customer</small><p>{booking.notes}</p></div>}
          {booking.photos?.some((photo) => photo.photoType === "COMPLETION") && <section className="booking-evidence">
            <h3>Foto bukti pekerjaan</h3>
            <div className="booking-evidence-grid">{booking.photos.filter((photo) => photo.photoType === "COMPLETION").map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Bukti pekerjaan: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>
          </section>}
          {booking.status === "PENDING" && <div className="booking-actions"><Button onClick={() => act(booking, "mitra-action", { action: "ACCEPT" })} loading={busyId === booking.id} loadingLabel="Memproses pesanan...">Terima Pesanan</Button><Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setRejectingBooking(booking)}>Tolak Pesanan</Button></div>}
          {booking.status === "ACCEPTED" && <>{booking.payment?.status === "VERIFIED" ? <div className="booking-actions"><Button onClick={() => act(booking, "mitra-status", { status: "IN_PROGRESS" })} loading={busyId === booking.id} loadingLabel="Memulai pekerjaan...">Mulai Pekerjaan</Button></div> : <div className="inline-note"><span>ⓘ</span>Menunggu Customer mengunggah bukti dan Admin memverifikasi pembayaran sebelum pekerjaan dimulai.</div>}</>}
          {booking.status === "IN_PROGRESS" && <section className="completion-evidence-form">
            {booking.photoPermission ? <PhotoPicker
                id={`completion-photos-${booking.id}`}
                label="Foto bukti pekerjaan"
                files={evidenceFiles[booking.id] || []}
                onChange={(files) => setEvidenceFiles((current) => ({ ...current, [booking.id]: files }))}
                onError={(message) => message ? error(message) : clearFeedback()}
                maxFiles={Math.max(0, 5 - (booking.photos?.filter((photo) => photo.photoType === "COMPLETION").length || 0))}
                disabled={busyId === booking.id}
              /> : <div className="inline-note"><span>ⓘ</span> Customer tidak memberikan izin foto. Pekerjaan dapat diajukan selesai tanpa foto bukti.</div>}
            <div className="booking-actions">
              {booking.photoPermission && <Button variant="secondary" onClick={() => uploadEvidence(booking)} loading={busyId === booking.id} loadingLabel="Mengunggah foto...">Unggah Foto Bukti</Button>}
              <Button onClick={() => act(booking, "mitra-status", { status: "AWAITING_CONFIRMATION" })} disabled={busyId === booking.id || (booking.photoPermission && !(booking.photos || []).some((photo) => photo.photoType === "COMPLETION"))} loading={busyId === booking.id} loadingLabel="Mengirim penyelesaian...">Ajukan Penyelesaian ke Customer</Button>
            </div>
          </section>}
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
