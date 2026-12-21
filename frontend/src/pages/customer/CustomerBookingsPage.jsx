import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, ConfirmDialog, EmptyState, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import ImageUploadField from "../../components/customer/ImageUploadField";
import { notifyCustomerSummaryChanged, useModalBehavior } from "../../hooks/useModalBehavior";
import { formatDistanceKm } from "../../utils/geography";

const reviewTagsByRating = {
  5: ["Pelayanan sangat ramah", "Tepat waktu", "Pekerjaan rapi", "Hasil memuaskan", "Profesional", "Harga sesuai", "Komunikasi sangat baik"],
  4: ["Pelayanan baik", "Hasil pekerjaan bagus", "Respons cepat", "Tepat waktu", "Komunikasi baik", "Harga sesuai"],
  3: ["Pelayanan cukup baik", "Hasil sesuai harapan", "Perlu lebih teliti", "Sedikit terlambat", "Komunikasi cukup baik", "Masih bisa ditingkatkan"],
  2: ["Pelayanan kurang memuaskan", "Terlambat", "Hasil kurang rapi", "Komunikasi kurang", "Perlu banyak perbaikan"],
  1: ["Tidak responsif", "Sangat terlambat", "Hasil tidak sesuai", "Pelayanan mengecewakan", "Tidak memenuhi kesepakatan"]
};
const ratingWords = { 1: "Sangat buruk", 2: "Kurang", 3: "Cukup", 4: "Baik", 5: "Sangat baik" };
const nextStepByStatus = {
  PENDING: "Menunggu Mitra menanggapi penawaran. Unggah bukti pembayaran untuk diproses Admin.",
  EXPIRED: "Jadwal pesanan telah lewat sebelum Mitra menerima pekerjaan.",
  ACCEPTED: "Mitra menerima pesanan. Anda akan mendapat kabar saat pekerjaan dimulai.",
  IN_PROGRESS: "Mitra sedang mengerjakan pesanan Anda.",
  AWAITING_CONFIRMATION: "Periksa bukti pekerjaan sebelum mengonfirmasi pesanan selesai.",
  COMPLETED: "Pesanan selesai. Bagikan pengalaman Anda dengan memberi ulasan."
};
const claimTypes = [
  { value: "KEBERSIHAN", label: "Kebersihan kurang", limitHours: 1 },
  { value: "KERUSAKAN", label: "Kerusakan barang", limitHours: 24 },
  { value: "KEHILANGAN", label: "Kehilangan barang", limitHours: 24 }
];
const CLAIM_MIN = 10;
const CLAIM_MAX = 1000;
const COMMENT_MAX = 1000;

const needsPayment = (booking) => ["PENDING", "ACCEPTED"].includes(booking.status) && (!booking.payment || booking.payment.status === "REJECTED");
const needsReview = (booking) => booking.status === "COMPLETED" && !booking.review;

const filters = [
  { key: "", label: "Semua", match: () => true },
  { key: "PAYMENT", label: "Perlu bayar", match: needsPayment },
  ...bookingStatusFilters.filter(({ status }) => status && status !== "COMPLETED").slice(0, 4).map(({ status, label }) => ({ key: status, label, match: (booking) => booking.status === status })),
  { key: "REVIEW", label: "Perlu ulasan", match: needsReview },
  ...bookingStatusFilters.filter(({ status }) => ["COMPLETED", "CANCELLED", "EXPIRED", "REJECTED"].includes(status)).map(({ status, label }) => ({ key: status, label, match: (booking) => booking.status === status }))
];

function getNextStep(booking) {
  if (booking.status === "PENDING" && booking.matchingStatus === "FAILED") {
    return "Pesanan tersimpan, tetapi pencarian Mitra mengalami kendala. Admin telah diberi tahu; jangan buat pesanan ulang.";
  }
  if (booking.status === "PENDING" && booking.matchingStatus === "NO_MATCH") {
    return "Belum ada Mitra yang cocok. Admin akan membantu mencarikan Mitra untuk pesanan ini.";
  }
  return nextStepByStatus[booking.status];
}

function hoursSinceCompleted(booking, now = Date.now()) {
  const completedAt = new Date(booking.updatedAt || booking.createdAt).getTime();
  return (now - completedAt) / 3600000;
}

function claimDeadlineLabel(booking, limitHours) {
  const deadline = new Date(new Date(booking.updatedAt || booking.createdAt).getTime() + limitHours * 3600000);
  return formatDate(deadline, true);
}

function ReviewDialog({ booking, onClose, onSubmitted }) {
  const [form, setForm] = useState({ rating: 0, tags: [], comment: "", photos: [] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  useModalBehavior(onClose, { canClose: !busy });
  const ratingError = submitted && form.rating < 1 ? "Pilih rating 1 sampai 5 bintang." : "";

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (form.rating < 1) return;
    if (form.comment.trim().length > COMMENT_MAX) { setError(`Komentar maksimal ${COMMENT_MAX} karakter.`); return; }
    setBusy(true);
    try {
      const body = new FormData();
      body.append("rating", String(form.rating));
      body.append("tags", JSON.stringify(form.tags));
      body.append("comment", form.comment.trim());
      form.photos.forEach((photo) => body.append("files", photo));
      const result = await api(`/bookings/${booking.id}/review`, { method: "POST", body });
      onSubmitted(result.message);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return <div className="modal-backdrop customer-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="modal-card customer-sheet" role="dialog" aria-modal="true" aria-labelledby="review-dialog-title">
      <div className="modal-header"><div><div className="eyebrow">PENILAIAN LAYANAN</div><h2 id="review-dialog-title">{booking.service?.title}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir ulasan" onClick={onClose} disabled={busy}>×</button></div>
      <form className="customer-sheet-form" onSubmit={submit} noValidate>
        <div className="customer-sheet-body form-stack">
          <Alert type="error">{error}</Alert>
          <fieldset className="rating-fieldset"><legend>Beri rating <span className="required-indicator">*</span></legend>
            <div className="rating-stars" role="radiogroup" aria-label="Pilih rating bintang">{[1, 2, 3, 4, 5].map((rating) => <button type="button" role="radio" key={rating} aria-label={`${rating} bintang`} aria-checked={form.rating === rating} className={rating <= form.rating ? "selected" : ""} onClick={() => setForm({ ...form, rating, tags: [] })} disabled={busy}>★</button>)}</div>
            <span className={`rating-label ${ratingError ? "error" : ""}`} role={ratingError ? "alert" : undefined}>{ratingError || (form.rating ? `${form.rating} dari 5 bintang · ${ratingWords[form.rating]}` : "Ketuk bintang untuk memberi nilai")}</span>
          </fieldset>
          {form.rating > 0 && <fieldset className="review-tag-fieldset"><legend>Apa yang paling menggambarkan pengalaman Anda? <span className="field-optional">(opsional)</span></legend><div className="review-tag-options">{reviewTagsByRating[form.rating].map((tag) => <button type="button" className={form.tags.includes(tag) ? "selected" : ""} aria-pressed={form.tags.includes(tag)} key={tag} onClick={() => setForm({ ...form, tags: form.tags.includes(tag) ? form.tags.filter((item) => item !== tag) : [...form.tags, tag] })} disabled={busy}>{tag}</button>)}</div></fieldset>}
          <label className="field-label">Komentar <span className="field-optional">(opsional)</span>
            <textarea rows={4} maxLength={COMMENT_MAX} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder="Ceritakan pengalaman Anda menggunakan layanan ini" disabled={busy} />
            <small className="booking-char-count">{form.comment.length}/{COMMENT_MAX}</small>
          </label>
          <ImageUploadField id="review-photos" label="Foto hasil layanan" optional files={form.photos} onChange={(photos) => setForm({ ...form, photos })} disabled={busy} />
        </div>
        <div className="customer-sheet-footer"><Button variant="secondary" onClick={onClose} disabled={busy}>Batal</Button><Button type="submit" loading={busy} loadingLabel="Mengirim...">Kirim Ulasan</Button></div>
      </form>
    </section>
  </div>;
}

function ClaimDialog({ booking, onClose, onSubmitted }) {
  const hours = hoursSinceCompleted(booking);
  const availableTypes = claimTypes.filter((type) => hours <= type.limitHours);
  const [form, setForm] = useState({ type: availableTypes[0]?.value || "", description: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  useModalBehavior(onClose, { canClose: !busy });
  const length = form.description.trim().length;
  const descriptionError = !submitted ? "" : length === 0 ? "Penjelasan klaim wajib diisi." : length < CLAIM_MIN ? `Penjelasan minimal ${CLAIM_MIN} karakter (sekarang ${length}).` : "";
  const typeError = submitted && !form.type ? "Pilih jenis klaim." : "";

  const submit = async (event) => {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (!form.type || length < CLAIM_MIN || length > CLAIM_MAX) return;
    setBusy(true);
    try {
      const result = await api(`/bookings/${booking.id}/claim`, { method: "POST", body: { type: form.type, description: form.description.trim() } });
      onSubmitted(result.message);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return <div className="modal-backdrop customer-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="modal-card customer-sheet" role="dialog" aria-modal="true" aria-labelledby="claim-dialog-title">
      <div className="modal-header"><div><div className="eyebrow">KLAIM JAMINAN</div><h2 id="claim-dialog-title">Ajukan klaim pesanan</h2></div><button type="button" className="close-button" aria-label="Tutup formulir klaim" onClick={onClose} disabled={busy}>×</button></div>
      <form className="customer-sheet-form" onSubmit={submit} noValidate>
        <div className="customer-sheet-body form-stack">
          <Alert type="error">{error}</Alert>
          <fieldset className="booking-choice-group">
            <legend className="field-label"><span>Jenis klaim <span className="required-indicator">*</span></span></legend>
            <div className="claim-type-list">
              {claimTypes.map((type) => {
                const expired = hours > type.limitHours;
                return <label key={type.value} className={`booking-choice ${form.type === type.value ? "selected" : ""} ${expired ? "disabled" : ""}`}>
                  <input type="radio" name="claimType" value={type.value} checked={form.type === type.value} disabled={expired || busy} onChange={() => setForm({ ...form, type: type.value })} />
                  <span><strong>{type.label}</strong><small>{expired ? "Batas waktu klaim sudah habis" : `Batas: ${claimDeadlineLabel(booking, type.limitHours)}`}</small></span>
                </label>;
              })}
            </div>
            {typeError && <span className="customer-field-error" role="alert">{typeError}</span>}
          </fieldset>
          <label className="field-label"><span>Penjelasan <span className="required-indicator">*</span></span>
            <textarea rows={4} maxLength={CLAIM_MAX} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Jelaskan masalahnya, contoh: lantai kamar mandi masih licin dan berkerak." disabled={busy} aria-invalid={descriptionError ? true : undefined} />
            <small className="booking-char-count">{form.description.length}/{CLAIM_MAX}</small>
            {descriptionError && <span className="customer-field-error" role="alert">{descriptionError}</span>}
          </label>
          <div className="inline-note"><span>ⓘ</span>Klaim kebersihan maksimal 1 jam setelah pesanan selesai; klaim kerusakan/kehilangan maksimal 24 jam. Demi keamanan privasi, bukti dan detail klaim hanya ditinjau oleh Admin / CS PanggilAja untuk proses verifikasi.</div>
        </div>
        <div className="customer-sheet-footer"><Button variant="secondary" onClick={onClose} disabled={busy}>Batal</Button><Button type="submit" loading={busy} loadingLabel="Mengirim...">Ajukan Klaim</Button></div>
      </form>
    </section>
  </div>;
}

export default function CustomerBookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFilter = searchParams.get("filter") || "";
  const filter = filters.some((item) => item.key === requestedFilter) ? requestedFilter : "";
  const [bookings, setBookings] = useState([]);
  const [paymentInstructions, setPaymentInstructions] = useState(null);
  const [copiedKey, setCopiedKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [reviewing, setReviewing] = useState(null);
  const [claiming, setClaiming] = useState(null);
  const [appealingClaim, setAppealingClaim] = useState(null);
  const [appealReason, setAppealReason] = useState("");
  const [inspectionNote, setInspectionNote] = useState("");
  const [actionToConfirm, setActionToConfirm] = useState(null);
  const [paymentFiles, setPaymentFiles] = useState({});
  const [paymentErrors, setPaymentErrors] = useState({});
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    try {
      const result = await api("/bookings");
      setBookings(result.bookings);
      if (result.paymentInstructions) setPaymentInstructions(result.paymentInstructions);
      setLoadError(false);
    } catch (err) {
      setLoadError(true);
      throw err;
    }
  };

  const copyValue = async (key, value) => {
    const text = String(value ?? "").trim();
    if (!text) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const el = document.createElement("textarea");
        el.value = text;
        el.setAttribute("readonly", "");
        el.style.position = "absolute";
        el.style.left = "-9999px";
        document.body.appendChild(el);
        el.select();
        document.execCommand("copy");
        document.body.removeChild(el);
      }
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? "" : current)), 2000);
    } catch {
      error("Tidak dapat menyalin otomatis. Salin secara manual.");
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

  const afterChange = async (message) => {
    success(message);
    notifyCustomerSummaryChanged();
    try { await load(); } catch (err) { error(`Daftar pesanan belum diperbarui. ${err.message}`); }
  };

  const act = async (booking, endpoint, extraBody = {}) => {
    setBusyId(booking.id); clearFeedback();
    try {
      const result = await api(`/bookings/${booking.id}/${endpoint}`, { method: "PATCH", body: extraBody });
      setActionToConfirm(null);
      setInspectionNote("");
      await afterChange(result.message);
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };

  const submitAppeal = async (event) => {
    event.preventDefault();
    if (!appealingClaim) return;
    if (appealReason.trim().length < 10) {
      error("Alasan banding minimal 10 karakter.");
      return;
    }
    setBusyId(appealingClaim.bookingId); clearFeedback();
    try {
      const result = await api(`/bookings/${appealingClaim.bookingId}/claims/${appealingClaim.claim.id}/appeal`, {
        method: "POST",
        body: { reason: appealReason.trim() }
      });
      setAppealingClaim(null);
      setAppealReason("");
      await afterChange(result.message);
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };

  const uploadPaymentProof = async (booking) => {
    const file = paymentFiles[booking.id]?.[0];
    if (!file) { setPaymentErrors((current) => ({ ...current, [booking.id]: "Pilih satu foto bukti pembayaran terlebih dahulu." })); return; }
    setPaymentErrors((current) => ({ ...current, [booking.id]: "" }));
    setBusyId(booking.id); clearFeedback();
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await api(`/bookings/${booking.id}/payment-proof`, { method: "POST", body });
      setPaymentFiles((current) => ({ ...current, [booking.id]: [] }));
      await afterChange(result.message);
    } catch (err) { setPaymentErrors((current) => ({ ...current, [booking.id]: err.message })); }
    finally { setBusyId(null); }
  };

  const selectFilter = (key) => {
    const next = new URLSearchParams(searchParams);
    if (key) next.set("filter", key); else next.delete("filter");
    setSearchParams(next, { replace: true });
  };

  const counts = Object.fromEntries(filters.map((item) => [item.key, bookings.filter(item.match).length]));
  const visibleFilters = filters.filter((item) => !item.key || item.key === filter || counts[item.key] > 0);
  const activeFilter = filters.find((item) => item.key === filter) || filters[0];
  const filtered = bookings.filter(activeFilter.match);

  return <>
    <PageHeading eyebrow="RIWAYAT CUSTOMER" title="Pesanan saya" description="Pantau status layanan, unggah bukti pembayaran, konfirmasi pekerjaan, dan beri ulasan." action={<Link className="button button-primary" to="/customer#katalog-layanan">+ Pesan Layanan</Link>} />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    {!loading && !loadError && bookings.length > 0 && <div className="customer-filter-bar" role="toolbar" aria-label="Filter status pesanan">
      {visibleFilters.map((item) => <button type="button" aria-pressed={filter === item.key} className={`${filter === item.key ? "active" : ""} ${["PAYMENT", "REVIEW", "AWAITING_CONFIRMATION"].includes(item.key) ? "attention" : ""}`} key={item.key || "ALL"} onClick={() => selectFilter(item.key)}>
        {item.label}<span className="customer-filter-count">{counts[item.key]}</span>
      </button>)}
    </div>}
    {loading ? <Loading /> : loadError ? <div className="panel"><EmptyState title="Pesanan tidak dapat dimuat" description="Periksa koneksi Anda, lalu coba muat ulang." action={<Button variant="secondary" onClick={reload}>Coba lagi</Button>} /></div> : filtered.length === 0 ? <div className="panel"><EmptyState icon="calendar" title={filter ? "Tidak ada pesanan pada kategori ini" : "Belum ada pemesanan"} description={filter ? "Pilih kategori lain untuk melihat pesanan Anda." : "Pilih layanan dari Beranda untuk mulai memesan."} action={filter ? <Button variant="secondary" onClick={() => selectFilter("")}>Lihat semua pesanan</Button> : <Link className="button button-primary" to="/customer#katalog-layanan">Pilih Layanan</Link>} /></div> : <div className="booking-list">
      {filtered.map((booking) => {
        const busy = busyId === booking.id;
        const nextStep = getNextStep(booking);
        const canClaim = booking.status === "COMPLETED" && hoursSinceCompleted(booking) <= 24;
        return <article className="panel customer-booking-card" key={booking.id}>
          <header className="customer-booking-header">
            <div>
              <h2>{booking.service?.title}</h2>
              <small>{booking.code || `#${booking.id.slice(0, 8).toUpperCase()}`} · Dibuat {formatDate(booking.createdAt)}</small>
            </div>
            <StatusBadge status={booking.status} context="booking" />
          </header>
          {nextStep && (booking.status !== "COMPLETED" || !booking.review) && <p className={`booking-next-step ${booking.status === "AWAITING_CONFIRMATION" || needsPayment(booking) ? "action-needed" : ""}`}>{nextStep}</p>}
          <dl className="customer-booking-details">
            <div><dt>Jadwal</dt><dd>{formatDate(booking.scheduledAt, true)}</dd></div>
            <div><dt>Total</dt><dd className="customer-booking-price">{formatCurrency(booking.totalPrice)}</dd></div>
            <div className="wide"><dt>Lokasi &amp; jarak</dt><dd>{booking.serviceAddress}<span>{booking.serviceCity}{booking.customerArea ? ` · Zona: ${booking.customerArea}` : ""} · Jarak Mitra: {formatDistanceKm(booking.estimatedDistanceKm ?? booking.transportationDistance)} (ongkos {formatCurrency(booking.distanceFee || 0)})</span></dd></div>
            <div className="wide"><dt>Mitra</dt><dd>{booking.mitra?.mitraProfile?.businessName || booking.mitra?.name || (booking.status === "CANCELLED" ? "Tidak ada Mitra (pesanan dibatalkan)" : booking.status === "EXPIRED" ? "Tidak ada Mitra (pesanan kedaluwarsa)" : "Menunggu Mitra menerima")}<span>{booking.status === "CANCELLED"
              ? "Pesanan dibatalkan sebelum layanan dijalankan."
              : booking.status === "EXPIRED"
                ? "Jadwal pesanan telah lewat sebelum Mitra menerima penawaran."
                : !booking.mitra
                  ? "Penawaran dikirim bergiliran setiap 10 menit kepada Mitra terdekat yang cocok."
                  : `${booking.mitra.mitraProfile?.areaLabel ? `Basis ${booking.mitra.mitraProfile.areaLabel} · ` : ""}${booking.mitra.phone || (booking.contactVisible ? "Mitra belum mencantumkan nomor telepon." : "Kontak tampil setelah Mitra menerima pesanan.")}`}</span></dd></div>
          </dl>
          {Array.isArray(booking.addons) && booking.addons.length > 0 && (
            <div className="booking-addons-summary">
              <small>Layanan tambahan</small>
              <div className="booking-addon-chips">
                {booking.addons.map((addon, idx) => (
                  <span key={`${addon.key || idx}`} className="addon-chip">
                    {addon.itemCode ? <b>{addon.itemCode}</b> : null} {addon.name} ×{addon.quantity} ({formatCurrency(addon.fee)})
                  </span>
                ))}
              </div>
            </div>
          )}
          {booking.onSiteAdjusted && (
            <div className="inline-note">
              <span>ⓘ</span>
              <div>
                <strong>Penyesuaian ukuran / add-on di lokasi oleh Mitra</strong>
                {booking.additionalPaymentDue > 0 ? ` · Tambahan biaya ${formatCurrency(booking.additionalPaymentDue)}.` : "."}
                {booking.onSiteAdjustmentNote ? ` ${booking.onSiteAdjustmentNote}` : ""}
              </div>
            </div>
          )}
          {booking.notes && <div className="booking-note"><small>Catatan</small><p>{booking.notes}</p></div>}

          {Array.isArray(booking.checklistProgress) && booking.checklistProgress.length > 0 && ["IN_PROGRESS", "AWAITING_CONFIRMATION", "COMPLETED"].includes(booking.status) && (
            <section className="booking-checklist" aria-label="Progres checklist pekerjaan">
              <h3>Checklist layanan ({booking.checklistProgress.filter((c) => c.completed).length}/{booking.checklistProgress.length} selesai)</h3>
              <ul className="checklist-readonly-list">
                {booking.checklistProgress.map((entry) => (
                  <li key={entry.item} className={entry.completed ? "done" : ""}>
                    <span>{entry.completed ? "✓" : "○"}</span> {entry.item}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION", "COMPLETED"].includes(booking.status) && booking.photos?.some((photo) => photo.photoType === "BEFORE") && <section className="booking-evidence">
            <h3>Foto sebelum pengerjaan</h3>
            <div className="booking-evidence-grid">{booking.photos.filter((photo) => photo.photoType === "BEFORE").map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Foto sebelum: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>
          </section>}

          {["AWAITING_CONFIRMATION", "COMPLETED"].includes(booking.status) && booking.photos?.some((photo) => ["AFTER", "COMPLETION"].includes(photo.photoType)) && <section className="booking-evidence">
            <h3>Foto hasil / sesudah pengerjaan</h3>
            <div className="booking-evidence-grid">{booking.photos.filter((photo) => ["AFTER", "COMPLETION"].includes(photo.photoType)).map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Bukti pekerjaan: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>
          </section>}

          {booking.inspectionNote && <div className="booking-note"><small>Catatan inspeksi</small><p>{booking.inspectionNote}</p></div>}

          {booking.claims?.length > 0 && <section className="booking-claims-list" aria-label="Daftar klaim pesanan">
            {booking.claims.map((claim) => (
              <div key={claim.id} className="booking-note">
                <div className="booking-card-heading">
                  <small>Klaim {claim.code} · {claim.type}</small>
                  <StatusBadge status={claim.status} context="claim" />
                </div>
                <p>{claim.description}</p>
                {claim.resolution && <p><small>Keputusan Admin: </small>{claim.resolution}</p>}
                {["RESOLVED", "CANCELLED"].includes(claim.status) && (
                  <div style={{ marginTop: 8 }}>
                    <Button variant="secondary" size="small" onClick={() => { clearFeedback(); setAppealingClaim({ bookingId: booking.id, claim }); setAppealReason(""); }}>Ajukan Banding</Button>
                  </div>
                )}
              </div>
            ))}
          </section>}

          {["PENDING", "ACCEPTED"].includes(booking.status) && <section className="customer-payment-box">
            <div className={`customer-payment-status ${booking.payment?.status?.toLowerCase() || "missing"}`}>
              <strong>{booking.payment?.status === "VERIFIED" ? "Pembayaran terverifikasi" : booking.payment?.status === "REJECTED" ? "Bukti pembayaran ditolak" : booking.payment ? "Menunggu verifikasi Admin" : "Belum ada bukti pembayaran"}</strong>
              <span>{booking.payment?.status === "VERIFIED" ? "Admin telah memverifikasi pembayaran Anda." : booking.payment?.status === "REJECTED" ? (booking.payment.rejectionReason ? `Alasan: ${booking.payment.rejectionReason}. Unggah foto bukti yang baru.` : "Unggah foto bukti yang baru.") : booking.payment ? "Bukti sudah diterima dan sedang diperiksa." : `Bayar ${formatCurrency(booking.totalPrice)} via QRIS/transfer, lalu unggah fotonya.`}</span>
              {booking.payment && <a href={booking.payment.url} target="_blank" rel="noreferrer">Lihat bukti tersimpan</a>}
            </div>
            {needsPayment(booking) && paymentInstructions && (
              <div className="payment-instructions-card">
                <div className="payment-instructions-head">
                  <div>
                    <strong>Tujuan Pembayaran</strong>
                    <small>Transfer sesuai tagihan atau scan QRIS, lalu unggah bukti di bawah.</small>
                  </div>
                  <span className={`payment-mode-pill ${paymentInstructions.isDemo ? "demo" : "live"}`}>
                    {paymentInstructions.isDemo ? "Simulasi Presentasi" : "Rekening Resmi"}
                  </span>
                </div>
                <div className="payment-copy-grid">
                  <div className="payment-copy-item">
                    <div>
                      <small>Total yang harus dibayar</small>
                      <strong className="customer-booking-price">{formatCurrency(booking.totalPrice)}</strong>
                    </div>
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => copyValue(`amt-${booking.id}`, Math.round(Number(booking.totalPrice || 0)))}
                    >
                      {copiedKey === `amt-${booking.id}` ? "Tersalin ✓" : "Salin Nominal"}
                    </Button>
                  </div>
                  <div className="payment-copy-item">
                    <div>
                      <small>Berita transfer (Kode Pesanan)</small>
                      <strong><code>{booking.code || booking.id.slice(0, 8).toUpperCase()}</code></strong>
                    </div>
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => copyValue(`code-${booking.id}`, booking.code || booking.id.slice(0, 8).toUpperCase())}
                    >
                      {copiedKey === `code-${booking.id}` ? "Tersalin ✓" : "Salin Kode"}
                    </Button>
                  </div>
                </div>
                <div className="payment-channel-grid">
                  {paymentInstructions.channels?.map((channel) => {
                    const cKey = `ch-${booking.id}-${channel.label}-${channel.accountNumber}`;
                    return (
                      <div className="payment-channel-card" key={`${channel.label}-${channel.accountNumber}`}>
                        <div>
                          <small>{channel.label}</small>
                          <strong><code>{channel.accountNumber}</code></strong>
                          <span>a.n. {channel.accountHolder}</span>
                        </div>
                        <Button
                          size="small"
                          variant="secondary"
                          onClick={() => copyValue(cKey, channel.accountNumber)}
                        >
                          {copiedKey === cKey ? "Tersalin ✓" : "Salin"}
                        </Button>
                      </div>
                    );
                  })}
                </div>
                {paymentInstructions.qrisImageUrl && (
                  <div className="payment-qris-box">
                    <img src={paymentInstructions.qrisImageUrl} alt={`QRIS ${paymentInstructions.qrisMerchant || "PanggilAja"}`} />
                    <div>
                      <strong>QRIS {paymentInstructions.qrisMerchant || "PanggilAja"}</strong>
                      <span>Scan dari aplikasi m-banking atau e-wallet sesuai total tagihan.</span>
                    </div>
                  </div>
                )}
                <p className="payment-steps-note">{paymentInstructions.note}</p>
              </div>
            )}
            {needsPayment(booking) && <div className="customer-payment-upload">
              <ImageUploadField
                id={`payment-${booking.id}`}
                label="Foto bukti pembayaran"
                required
                maxFiles={1}
                files={paymentFiles[booking.id] || []}
                onChange={(files) => { setPaymentFiles((current) => ({ ...current, [booking.id]: files })); setPaymentErrors((current) => ({ ...current, [booking.id]: "" })); }}
                disabled={busy}
                hint="Screenshot atau foto struk · JPG, JPEG, PNG · Maks. 5 MB"
                error={paymentErrors[booking.id]}
              />
              <Button onClick={() => uploadPaymentProof(booking)} loading={busy} loadingLabel="Mengunggah..." disabled={!paymentFiles[booking.id]?.length}>Kirim Bukti Pembayaran</Button>
            </div>}
          </section>}

          {!["PENDING", "ACCEPTED"].includes(booking.status) && booking.payment && (
            <section className="customer-payment-box readonly">
              <div className={`customer-payment-status ${booking.payment.status?.toLowerCase() || "missing"}`}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <strong>Status pembayaran terakhir</strong>
                  <StatusBadge status={booking.payment.status} context="payment" />
                </div>
                {booking.payment.rejectionReason && <span>Catatan: {booking.payment.rejectionReason}</span>}
                {booking.payment.url && <a href={booking.payment.url} target="_blank" rel="noreferrer">Lihat bukti pembayaran tersimpan</a>}
              </div>
            </section>
          )}

          {booking.review && <div className="review-preview-card"><div className="review-preview"><strong>{"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}</strong><span>{booking.review.comment || "Anda telah memberikan rating untuk layanan ini."}</span></div>{booking.review.tags?.length > 0 && <div className="review-tag-list">{booking.review.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}{booking.review.photos?.length > 0 && <div className="booking-evidence-grid">{booking.review.photos.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Foto ulasan: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>}</div>}

          {(["PENDING", "ACCEPTED", "AWAITING_CONFIRMATION"].includes(booking.status) || needsReview(booking) || canClaim) && <div className="customer-booking-actions">
            {booking.status === "AWAITING_CONFIRMATION" && <Button disabled={busy} onClick={() => setActionToConfirm({ booking, endpoint: "confirm" })}>Konfirmasi Selesai</Button>}
            {needsReview(booking) && <Button onClick={() => { clearFeedback(); setReviewing(booking); }}>Berikan Ulasan</Button>}
            {canClaim && <Button variant="danger-outline" onClick={() => { clearFeedback(); setClaiming(booking); }}>Ajukan Klaim</Button>}
            {["PENDING", "ACCEPTED"].includes(booking.status) && <Button variant="danger-outline" disabled={busy} onClick={() => setActionToConfirm({ booking, endpoint: "cancel" })}>Batalkan Pesanan</Button>}
          </div>}
        </article>;
      })}
    </div>}
    {actionToConfirm && <ConfirmDialog
      title={actionToConfirm.endpoint === "cancel" ? "Batalkan pesanan?" : "Konfirmasi pekerjaan selesai?"}
      description={actionToConfirm.endpoint === "cancel"
        ? `Pesanan “${actionToConfirm.booking.service?.title}” akan dibatalkan dan tidak dapat dikembalikan.`
        : "Konfirmasi hanya setelah layanan selesai sesuai kesepakatan. Setelah dikonfirmasi, pembayaran diteruskan ke Mitra."}
      confirmLabel={actionToConfirm.endpoint === "cancel" ? "Ya, batalkan" : "Ya, sudah selesai"}
      cancelLabel="Kembali"
      danger={actionToConfirm.endpoint === "cancel"}
      busy={busyId === actionToConfirm.booking.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setActionToConfirm(null); setInspectionNote(""); clearFeedback(); }}
      onConfirm={() => act(
        actionToConfirm.booking,
        actionToConfirm.endpoint,
        actionToConfirm.endpoint === "confirm"
          ? { inspectionConfirmed: true, ...(inspectionNote.trim() ? { inspectionNote: inspectionNote.trim() } : {}) }
          : {}
      )}
    >
      {actionToConfirm.endpoint === "confirm" && (
        <label className="field-label" style={{ marginTop: 12 }}>
          <span>Catatan inspeksi bersama <span className="field-optional">(opsional)</span></span>
          <textarea
            rows={2}
            maxLength={500}
            value={inspectionNote}
            onChange={(event) => setInspectionNote(event.target.value)}
            placeholder="Contoh: kondisi kamar sudah dicek dan sesuai checklist."
          />
        </label>
      )}
    </ConfirmDialog>}
    {reviewing && <ReviewDialog booking={reviewing} onClose={() => setReviewing(null)} onSubmitted={(message) => { setReviewing(null); afterChange(message); }} />}
    {claiming && <ClaimDialog booking={claiming} onClose={() => setClaiming(null)} onSubmitted={(message) => { setClaiming(null); afterChange(message); }} />}
    {appealingClaim && <div className="modal-backdrop customer-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && busyId !== appealingClaim.bookingId) setAppealingClaim(null); }}>
      <section className="modal-card customer-sheet" role="dialog" aria-modal="true" aria-labelledby="appeal-dialog-title">
        <div className="modal-header"><div><div className="eyebrow">BANDING KLAIM</div><h2 id="appeal-dialog-title">Banding Klaim {appealingClaim.claim.code}</h2></div><button type="button" className="close-button" aria-label="Tutup formulir banding" onClick={() => setAppealingClaim(null)} disabled={busyId === appealingClaim.bookingId}>×</button></div>
        <form className="customer-sheet-form" onSubmit={submitAppeal}>
          <div className="customer-sheet-body form-stack">
            <label className="field-label">
              <span>Alasan banding <span className="required-indicator">*</span></span>
              <textarea rows={4} maxLength={1000} value={appealReason} onChange={(e) => setAppealReason(e.target.value)} placeholder="Jelaskan alasan pengajuan banding (minimal 10 karakter)..." required />
            </label>
          </div>
          <div className="customer-sheet-footer">
            <Button variant="secondary" onClick={() => setAppealingClaim(null)} disabled={busyId === appealingClaim.bookingId}>Batal</Button>
            <Button type="submit" loading={busyId === appealingClaim.bookingId}>Kirim Banding</Button>
          </div>
        </form>
      </section>
    </div>}
  </>;
}
