import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, ConfirmDialog, EmptyState, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import PhotoPicker from "../../components/PhotoPicker";

const reviewTagsByRating = {
  5: ["Pelayanan sangat ramah", "Tepat waktu", "Pekerjaan rapi", "Hasil memuaskan", "Profesional", "Harga sesuai", "Komunikasi sangat baik"],
  4: ["Pelayanan baik", "Hasil pekerjaan bagus", "Respons cepat", "Tepat waktu", "Komunikasi baik", "Harga sesuai"],
  3: ["Pelayanan cukup baik", "Hasil sesuai harapan", "Perlu lebih teliti", "Sedikit terlambat", "Komunikasi cukup baik", "Masih bisa ditingkatkan"],
  2: ["Pelayanan kurang memuaskan", "Terlambat", "Hasil kurang rapi", "Komunikasi kurang", "Perlu banyak perbaikan"],
  1: ["Tidak responsif", "Sangat terlambat", "Hasil tidak sesuai", "Pelayanan mengecewakan", "Tidak memenuhi kesepakatan"]
};
const nextStepByStatus = {
  PENDING: "Menunggu Mitra menanggapi penawaran. Unggah bukti pembayaran untuk diproses Admin.",
  EXPIRED: "Jadwal pesanan telah lewat sebelum Mitra menerima pekerjaan.",
  ACCEPTED: "Mitra menerima pesanan. Anda akan mendapat kabar saat pekerjaan dimulai.",
  IN_PROGRESS: "Mitra sedang mengerjakan pesanan Anda.",
  AWAITING_CONFIRMATION: "Periksa bukti pekerjaan sebelum mengonfirmasi pesanan selesai.",
  COMPLETED: "Pesanan selesai. Bagikan pengalaman Anda dengan memberi ulasan."
};

function getNextStep(booking) {
  if (booking.status === "PENDING" && booking.matchingStatus === "FAILED") {
    return "Pesanan tersimpan, tetapi pencarian Mitra mengalami kendala. Admin telah diberi tahu; jangan buat pesanan ulang.";
  }
  if (booking.status === "PENDING" && booking.matchingStatus === "NO_MATCH") {
    return "Belum ada Mitra yang cocok. Admin akan membantu mencarikan Mitra untuk pesanan ini.";
  }
  return nextStepByStatus[booking.status];
}

export default function CustomerBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [actionToConfirm, setActionToConfirm] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 0, tags: [], comment: "", photos: [] });
  const [paymentFile, setPaymentFile] = useState({});
  const [claiming, setClaiming] = useState(null);
  const [claimForm, setClaimForm] = useState({ type: "KEBERSIHAN", description: "" });
  const { feedback, success, error, clearFeedback } = useFeedback();
  const load = async () => {
    try {
      const result = await api("/bookings");
      setBookings(result.bookings);
      setLoadError(false);
    } catch (err) {
      setLoadError(true);
      throw err;
    }
  };
  const reload = async () => {
    setLoading(true);
    clearFeedback();
    try { await load(); }
    catch (err) { error(err.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { reload(); }, []);
  const act = async (booking, endpoint, body = {}) => {
    setBusyId(booking.id); clearFeedback();
    try { const result = await api(`/bookings/${booking.id}/${endpoint}`, { method: "PATCH", body }); success(result.message); setActionToConfirm(null); await load(); }
    catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const uploadPaymentProof = async (booking) => {
    const file = paymentFile[booking.id];
    if (!file) { error("Pilih satu bukti pembayaran."); return; }
    setBusyId(booking.id); clearFeedback();
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await api(`/bookings/${booking.id}/payment-proof`, { method: "POST", body });
      success(result.message);
      setPaymentFile((current) => ({ ...current, [booking.id]: null }));
      await load();
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const submitClaim = async (event) => {
    event.preventDefault();
    if (!claiming) return;
    setBusyId(claiming.id); clearFeedback();
    try {
      const result = await api(`/bookings/${claiming.id}/claim`, { method: "POST", body: claimForm });
      success(result.message);
      setClaiming(null);
      setClaimForm({ type: "KEBERSIHAN", description: "" });
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const submitReview = async (event) => {
    event.preventDefault(); if (!reviewing) return; setBusyId(reviewing.id);
    try {
      const body = new FormData();
      body.append("rating", String(reviewForm.rating));
      body.append("tags", JSON.stringify(reviewForm.tags));
      body.append("comment", reviewForm.comment);
      reviewForm.photos.forEach((photo) => body.append("files", photo));
      const result = await api(`/bookings/${reviewing.id}/review`, { method: "POST", body });
      success(result.message); setReviewing(null); setReviewForm({ rating: 0, tags: [], comment: "", photos: [] }); await load();
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };
  const filtered = filter ? bookings.filter((booking) => booking.status === filter) : bookings;

  return <>
    <PageHeading eyebrow="RIWAYAT CUSTOMER" title="Pesanan saya" description="Pantau status layanan, konfirmasi pekerjaan selesai, dan beri ulasan kepada mitra." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs compact customer-booking-filters" aria-label="Filter status pesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setFilter(status)}>{label}</button>)}</div>
    {loading ? <Loading /> : loadError ? <div className="panel"><EmptyState title="Pesanan tidak dapat dimuat" description="Periksa koneksi Anda, lalu coba muat ulang." action={<Button variant="secondary" onClick={reload}>Coba lagi</Button>} /></div> : filtered.length === 0 ? <div className="panel"><EmptyState title={filter ? "Tidak ada pesanan pada status ini" : "Belum ada pemesanan"} description={filter ? "Pilih status lain untuk melihat pesanan Anda." : "Pilih layanan dari Beranda untuk mulai memesan."} action={!filter && <Link className="button button-primary" to="/customer">Pilih Layanan</Link>} /></div> : <div className="booking-list">
      {filtered.map((booking) => <article className="panel booking-card customer-booking-card" key={booking.id}>
        <div className="booking-main">
          <div className="booking-card-heading"><div><h2>{booking.service?.title}</h2></div><StatusBadge status={booking.status} /></div>
          {getNextStep(booking) && (booking.status !== "COMPLETED" || !booking.review) && <p className={`booking-next-step ${booking.status === "AWAITING_CONFIRMATION" ? "action-needed" : ""}`} role="status">{getNextStep(booking)}</p>}
          <div className="booking-detail-grid"><div><small>Mitra</small><strong>{booking.mitra?.mitraProfile?.businessName || booking.mitra?.name || "Menunggu Mitra menerima"}</strong><span>{booking.mitra?.email || "Penawaran dikirim kepada Mitra yang cocok."}</span></div><div><small>Jadwal</small><strong>{formatDate(booking.scheduledAt, true)}</strong></div><div><small>Lokasi layanan</small><strong>{booking.serviceAddress}</strong><span>{booking.serviceCity}</span></div><div><small>Nilai pesanan</small><strong>{formatCurrency(booking.totalPrice)}</strong></div></div>
          {booking.notes && <div className="booking-note"><small>Catatan</small><p>{booking.notes}</p></div>}
          {["AWAITING_CONFIRMATION", "COMPLETED"].includes(booking.status) && booking.photos?.some((photo) => photo.photoType === "COMPLETION") && <section className="booking-evidence">
            <h3>Bukti pekerjaan dari Mitra</h3>
            <div className="booking-evidence-grid">{booking.photos.filter((photo) => photo.photoType === "COMPLETION").map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Bukti pekerjaan: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>
          </section>}
          {["PENDING", "ACCEPTED"].includes(booking.status) && <section className="completion-evidence-form">
            <div className="inline-note"><span>ⓘ</span>{booking.payment?.status === "VERIFIED" ? "Pembayaran sudah diverifikasi Admin." : booking.payment?.status === "REJECTED" ? "Bukti pembayaran ditolak. Unggah bukti baru." : booking.payment ? "Bukti pembayaran menunggu verifikasi Admin." : "Unggah bukti pembayaran QRIS atau transfer untuk diproses Admin."}</div>
            {booking.payment && <div className="booking-payment-proof">
              <a href={booking.payment.url} target="_blank" rel="noreferrer">Lihat bukti pembayaran tersimpan</a>
              {booking.payment.status === "REJECTED" && booking.payment.rejectionReason && <p>Alasan penolakan: {booking.payment.rejectionReason}</p>}
            </div>}
            {(!booking.payment || booking.payment.status === "REJECTED") && <><label className="field-label">Bukti pembayaran <span className="required-indicator">*</span><input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" aria-required="true" onChange={(event) => setPaymentFile((current) => ({ ...current, [booking.id]: event.target.files?.[0] || null }))} /></label><div className="booking-actions"><Button variant="secondary" onClick={() => uploadPaymentProof(booking)} loading={busyId === booking.id} loadingLabel="Mengunggah bukti...">Unggah Bukti Pembayaran</Button></div></>}
            <div className="booking-actions"><Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setActionToConfirm({ booking, endpoint: "cancel" })}>Batalkan Pesanan</Button></div>
          </section>}
          {booking.status === "AWAITING_CONFIRMATION" && <div className="booking-actions"><Button disabled={busyId === booking.id} onClick={() => setActionToConfirm({ booking, endpoint: "confirm" })}>Konfirmasi Selesai</Button></div>}
          {booking.status === "COMPLETED" && !booking.review && <div className="booking-actions"><Button variant="secondary" onClick={() => { clearFeedback(); setReviewing(booking); setReviewForm({ rating: 0, tags: [], comment: "", photos: [] }); }}>Berikan Ulasan</Button><Button variant="danger-outline" onClick={() => { clearFeedback(); setClaiming(booking); setClaimForm({ type: "KEBERSIHAN", description: "" }); }}>Ajukan Klaim</Button></div>}
          {booking.review && <div className="review-preview-card"><div className="review-preview"><strong>{"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}</strong><span>{booking.review.comment || "Anda telah memberikan rating untuk layanan ini."}</span></div>{booking.review.tags?.length > 0 && <div className="review-tag-list">{booking.review.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}{booking.review.photos?.length > 0 && <div className="booking-evidence-grid">{booking.review.photos.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Foto ulasan: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>}</div>}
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
    {claiming && <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="claim-dialog-title">
      <div className="modal-header"><div><div className="eyebrow">KLAIM JAMINAN</div><h2 id="claim-dialog-title">Ajukan klaim pesanan</h2></div><button type="button" className="close-button" aria-label="Tutup formulir klaim" onClick={() => setClaiming(null)} disabled={busyId === claiming.id}>×</button></div>
      {feedback?.type === "error" && <Alert type="error">{feedback.message}</Alert>}
      <form className="form-stack" onSubmit={submitClaim}>
        <label className="field-label">Jenis klaim<select value={claimForm.type} onChange={(event) => setClaimForm({ ...claimForm, type: event.target.value })}><option value="KEBERSIHAN">Kebersihan</option><option value="KERUSAKAN">Kerusakan</option><option value="KEHILANGAN">Kehilangan</option></select></label>
        <label className="field-label">Penjelasan<textarea rows={4} value={claimForm.description} onChange={(event) => setClaimForm({ ...claimForm, description: event.target.value })} placeholder="Jelaskan permasalahan dengan jelas." required minLength={10} /></label>
        <div className="inline-note"><span>ⓘ</span>Klaim kebersihan maksimal 1 jam setelah selesai. Klaim kerusakan atau kehilangan maksimal 24 jam.</div>
        <div className="form-actions"><Button variant="secondary" onClick={() => setClaiming(null)} disabled={busyId === claiming.id}>Batal</Button><Button type="submit" loading={busyId === claiming.id} loadingLabel="Mengirim klaim...">Ajukan Klaim</Button></div>
      </form>
    </section></div>}
    {reviewing && <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title">
      <div className="modal-header"><div><div className="eyebrow">PENILAIAN LAYANAN</div><h2 id="review-dialog-title">{reviewing.service?.title}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir ulasan" onClick={() => setReviewing(null)} disabled={busyId === reviewing.id}>×</button></div>
      {feedback?.type === "error" && <Alert type="error">{feedback.message}</Alert>}
      <form className="form-stack" onSubmit={submitReview}>
        <fieldset className="rating-fieldset"><legend>Rating wajib dipilih</legend><div className="rating-stars" role="group" aria-label="Pilih rating bintang">{[1, 2, 3, 4, 5].map((rating) => <button type="button" key={rating} aria-label={`${rating} bintang`} aria-pressed={reviewForm.rating === rating} className={rating <= reviewForm.rating ? "selected" : ""} onClick={() => setReviewForm({ ...reviewForm, rating, tags: [] })}>★</button>)}</div><span className="rating-label">{reviewForm.rating ? `${reviewForm.rating} dari 5 bintang` : "Pilih 1 sampai 5 bintang"}</span></fieldset>
        <fieldset className="review-tag-fieldset"><legend>Pilih hal yang menggambarkan pengalaman Anda <span className="field-optional">(opsional, dapat memilih beberapa)</span></legend><div className="review-tag-options">{(reviewTagsByRating[reviewForm.rating] || []).map((tag) => <button type="button" className={reviewForm.tags.includes(tag) ? "selected" : ""} aria-pressed={reviewForm.tags.includes(tag)} key={tag} onClick={() => setReviewForm({ ...reviewForm, tags: reviewForm.tags.includes(tag) ? reviewForm.tags.filter((item) => item !== tag) : [...reviewForm.tags, tag] })}>{tag}</button>)}</div></fieldset>
        <label className="field-label">Komentar <span className="field-optional">(opsional)</span><textarea rows={4} value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} placeholder="Bagaimana pengalaman Anda menggunakan layanan ini?" /></label>
        <PhotoPicker id="review-photos" label="Foto pengalaman (opsional)" files={reviewForm.photos} onChange={(photos) => setReviewForm({ ...reviewForm, photos })} onError={(message) => message ? error(message) : clearFeedback()} disabled={busyId === reviewing.id} />
        <div className="review-submit-preview"><strong>Pratinjau ulasan</strong><span>{reviewForm.rating ? `${"★".repeat(reviewForm.rating)}${"☆".repeat(5 - reviewForm.rating)}` : "Pilih rating bintang"}</span>{reviewForm.tags.length > 0 && <div className="review-tag-list">{reviewForm.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}<p>{reviewForm.comment || "Komentar tidak ditambahkan."}</p><small>{reviewForm.photos.length} foto dipilih</small></div>
        <div className="form-actions"><Button variant="secondary" onClick={() => setReviewing(null)} disabled={busyId === reviewing.id}>Batal</Button><Button type="submit" loading={busyId === reviewing.id} loadingLabel="Mengirim ulasan..." disabled={reviewForm.rating < 1}>Kirim Ulasan</Button></div>
      </form>
    </section></div>}
  </>;
}
