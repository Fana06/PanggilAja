import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import {
  Alert,
  bookingStatusFilters,
  Button,
  ConfirmDialog,
  EmptyState,
  Loading,
  PageHeading,
  StatusBadge,
  useFeedback
} from "../../components/UI";
import { Icon } from "../../components/Icons";
import PhotoPicker from "../../components/PhotoPicker";
import { formatDistanceKm, googleMapsUrl } from "../../utils/geography";

function resolveBookingChecklist(booking) {
  if (Array.isArray(booking.checklistProgress) && booking.checklistProgress.length) {
    return booking.checklistProgress.map((entry) => ({
      item: String(entry.item || "").trim(),
      completed: Boolean(entry.completed)
    }));
  }
  return (booking.service?.checklist || []).map((item) => ({
    item: String(item || "").trim(),
    completed: false
  }));
}

function formatOfferCountdown(expiresAt, nowMs) {
  if (!expiresAt) return "";
  const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  if (diffSec <= 0) return "Batas waktu tawaran berakhir";
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")} tersisa`;
}

export default function MitraBookingsPage() {
  const [bookings, setBookings] = useState([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedFilter = searchParams.get("status") || "";
  const filter = bookingStatusFilters.some(({ status }) => status === requestedFilter) ? requestedFilter : "";
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [rejectingBooking, setRejectingBooking] = useState(null);
  const [beforeFiles, setBeforeFiles] = useState({});
  const [afterFiles, setAfterFiles] = useState({});
  const [inspectionNotes, setInspectionNotes] = useState({});
  const [onsiteOpenId, setOnsiteOpenId] = useState(null);
  const [onsiteForm, setOnsiteForm] = useState({ roomLength: "", roomWidth: "", note: "" });
  const [ratingBooking, setRatingBooking] = useState(null);
  const [customerRating, setCustomerRating] = useState({ rating: 5, comment: "" });
  const [nowMs, setNowMs] = useState(() => Date.now());

  const { feedback, success, error, clearFeedback } = useFeedback();

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const load = async () => {
    const bookingResult = await api("/bookings");
    setBookings(bookingResult.bookings || []);
  };

  useEffect(() => {
    setLoading(true);
    load().catch((err) => error(err.message)).finally(() => setLoading(false));
  }, []);

  const act = async (booking, action, payload) => {
    setBusyId(booking.id);
    clearFeedback();
    try {
      const result = await api(`/bookings/${booking.id}/${action}`, { method: "PATCH", body: payload });
      success(result.message);
      if (payload.action === "REJECT") setRejectingBooking(null);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const toggleChecklistItem = async (booking, itemName, completed) => {
    const baseChecklist = resolveBookingChecklist(booking);
    if (!baseChecklist.length) {
      error("Checklist layanan tidak tersedia.");
      return;
    }
    const normalizedTarget = String(itemName || "").trim();
    const items = baseChecklist.map((entry) =>
      entry.item === normalizedTarget
        ? { item: entry.item, completed: Boolean(completed) }
        : { item: entry.item, completed: Boolean(entry.completed) }
    );
    setBusyId(booking.id);
    clearFeedback();
    try {
      const result = await api(`/bookings/${booking.id}/checklist`, { method: "PATCH", body: { items } });
      setBookings((current) => current.map((row) => (row.id === booking.id ? result.booking : row)));
    } catch (err) {
      error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const openOnsiteCheck = (booking) => {
    setOnsiteOpenId(onsiteOpenId === booking.id ? null : booking.id);
    setOnsiteForm({
      roomLength: String(booking.roomLength || ""),
      roomWidth: String(booking.roomWidth || ""),
      note: booking.onSiteAdjustmentNote || ""
    });
  };

  const saveOnsiteCheck = async (event, booking) => {
    event.preventDefault();
    const roomLength = Number(onsiteForm.roomLength);
    const roomWidth = Number(onsiteForm.roomWidth);
    if (!Number.isFinite(roomLength) || roomLength < 1 || !Number.isFinite(roomWidth) || roomWidth < 1) {
      error("Panjang dan lebar kamar aktual minimal 1 meter.");
      return;
    }
    setBusyId(booking.id);
    clearFeedback();
    try {
      const result = await api(`/bookings/${booking.id}/onsite-check`, {
        method: "PATCH",
        body: {
          roomLength,
          roomWidth,
          ...(onsiteForm.note.trim() ? { note: onsiteForm.note.trim() } : {})
        }
      });
      setOnsiteOpenId(null);
      success(result.message);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const submitCustomerReview = async (event) => {
    event.preventDefault();
    if (!ratingBooking) return;
    if (customerRating.rating < 3 && customerRating.comment.trim().length < 5) {
      error("Rating di bawah 3 bintang wajib menyertakan komentar minimal 5 karakter.");
      return;
    }
    setBusyId(ratingBooking.id);
    clearFeedback();
    try {
      const result = await api(`/bookings/${ratingBooking.id}/customer-review`, {
        method: "POST",
        body: {
          rating: customerRating.rating,
          ...(customerRating.comment.trim() ? { comment: customerRating.comment.trim() } : {})
        }
      });
      setRatingBooking(null);
      setCustomerRating({ rating: 5, comment: "" });
      success(result.message);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const uploadEvidence = async (booking, kind) => {
    const files = (kind === "before" ? beforeFiles[booking.id] : afterFiles[booking.id]) || [];
    if (!files.length) {
      error(`Pilih minimal satu foto ${kind === "before" ? "sebelum" : "sesudah"} pengerjaan.`);
      return;
    }
    setBusyId(booking.id);
    clearFeedback();
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    try {
      const result = await api(`/bookings/${booking.id}/photos/${kind}`, { method: "POST", body });
      if (kind === "before") setBeforeFiles((current) => ({ ...current, [booking.id]: [] }));
      else setAfterFiles((current) => ({ ...current, [booking.id]: [] }));
      success(result.message);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const filtered = filter ? bookings.filter((booking) => booking.status === filter) : bookings;

  return (
    <>
      <PageHeading
        eyebrow="PENGELOLAAN PESANAN"
        title="Pesanan masuk"
        description="Tanggapi penawaran, cek jarak ke Customer, isi checklist layanan, unggah foto sebelum & sesudah pengerjaan, dan ajukan penyelesaian."
      />
      <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

      <div className="filter-tabs compact" aria-label="Filter status pesanan">
        {bookingStatusFilters.map(({ status, label }) => (
          <button
            type="button"
            aria-pressed={filter === status}
            className={filter === status ? "active" : ""}
            key={status || "ALL"}
            onClick={() => setSearchParams(status ? { status } : {})}
          >
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <Loading />
      ) : filtered.length === 0 ? (
        <div className="panel">
          <EmptyState
            icon="calendar"
            title="Tidak ada pesanan"
            description="Pesanan dan penawaran yang masuk untuk Anda akan tampil pada halaman ini."
          />
        </div>
      ) : (
        <div className="booking-list">
          {filtered.map((booking) => {
            const beforePhotos = (booking.photos || []).filter((photo) => photo.photoType === "BEFORE");
            const afterPhotos = (booking.photos || []).filter((photo) => ["AFTER", "COMPLETION"].includes(photo.photoType));
            const activeOffer = booking.offers?.[0];
            const checklist = resolveBookingChecklist(booking);
            const completedChecklistCount = checklist.filter((c) => c.completed).length;
            const distanceKm = booking.estimatedDistanceKm ?? booking.transportationDistance;

            return (
              <article className="panel booking-card" key={booking.id}>
                <div className="booking-main">
                  <div className="booking-card-heading">
                    <div>
                      <small className="booking-code-pill">{booking.code || `#${booking.id.slice(0, 8).toUpperCase()}`}</small>
                      <h2>{booking.service?.title}</h2>
                    </div>
                    <StatusBadge status={booking.status} context="booking" />
                  </div>

                  <div className="booking-detail-grid">
                    <div>
                      <small>Customer</small>
                      <strong>{booking.customer?.name}</strong>
                      {booking.customer?.phone && <span>{booking.customer.phone}</span>}
                    </div>
                    <div>
                      <small>Jadwal</small>
                      <strong>{formatDate(booking.scheduledAt, true)}</strong>
                    </div>
                    <div>
                      <small>Lokasi &amp; Jarak</small>
                      <strong>{booking.addressHidden ? (booking.customerArea || booking.serviceCity) : booking.serviceAddress}</strong>
                      <span>
                        {booking.serviceCity}
                        {booking.customerArea && !booking.addressHidden ? ` · Zona: ${booking.customerArea}` : ""}
                        {` · Jarak: ${formatDistanceKm(distanceKm)}`}
                      </span>
                      {booking.addressHidden && <small>Alamat lengkap &amp; pin GPS tampil setelah pesanan diterima.</small>}
                    </div>
                    <div>
                      <small>Nilai &amp; Ongkos</small>
                      <strong>{formatCurrency(booking.totalPrice)}</strong>
                      <span>Ongkos: {formatCurrency(booking.distanceFee || 0)} (100% Mitra)</span>
                    </div>
                  </div>

                  {!booking.addressHidden && (
                    <div className="mitra-map-bar">
                      <a
                        className="button button-secondary button-small"
                        href={googleMapsUrl({
                          latitude: booking.customerLat,
                          longitude: booking.customerLng,
                          address: `${booking.serviceAddress}, ${booking.serviceCity}`
                        })}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Navigasi ke Lokasi Customer (Maps) <Icon name="arrowRight" size={14} />
                      </a>
                    </div>
                  )}

                  {booking.status === "PENDING" && activeOffer?.expiresAt && (
                    <div className="inline-note">
                      <span>◷</span>
                      <span>
                        Penawaran berurutan berlaku hingga <strong>{formatDate(activeOffer.expiresAt, true)}</strong> ({formatOfferCountdown(activeOffer.expiresAt, nowMs)}).
                      </span>
                    </div>
                  )}

                  {(booking.roomArea || booking.selectedAddons?.length > 0) && (
                    <div className="booking-note">
                      <small>Rincian kebutuhan &amp; item</small>
                      <p>
                        {booking.roomArea ? `Ukuran dipesan ${booking.roomLength || "?"}×${booking.roomWidth || "?"} m (${booking.roomArea} m²).` : ""}
                        {booking.selectedAddons?.length > 0
                          ? ` Add-on: ${booking.selectedAddons.map((addon) => `${addon.itemCode ? `[${addon.itemCode}] ` : ""}${addon.name} ×${addon.quantity}`).join(", ")}.`
                          : ""}
                      </p>
                    </div>
                  )}

                  {booking.onSiteVerified && (
                    <div className="inline-note">
                      <span>✓</span>
                      <div>
                        <strong>Ukuran di lokasi terverifikasi</strong>
                        {booking.onSiteAdjusted && booking.additionalPaymentDue > 0
                          ? ` · Penyesuaian tambahan ${formatCurrency(booking.additionalPaymentDue)}.`
                          : " · Sesuai pesanan."}
                        {booking.onSiteAdjustmentNote ? ` (${booking.onSiteAdjustmentNote})` : ""}
                      </div>
                    </div>
                  )}

                  {booking.notes && <div className="booking-note"><small>Catatan customer</small><p>{booking.notes}</p></div>}

                  {["ACCEPTED", "IN_PROGRESS"].includes(booking.status) && (
                    <div className="onsite-check-wrapper">
                      <Button variant="secondary" size="small" type="button" onClick={() => openOnsiteCheck(booking)} disabled={busyId === booking.id}>
                        {onsiteOpenId === booking.id ? "Tutup Cek Ukuran" : booking.onSiteVerified ? "Ubah Cek Ukuran Lokasi" : "Cek Ukuran Kamar di Lokasi"}
                      </Button>
                      {onsiteOpenId === booking.id && (
                        <form className="panel onsite-check-form" onSubmit={(e) => saveOnsiteCheck(e, booking)}>
                          <h4>Verifikasi ukuran aktual di lokasi</h4>
                          <p className="field-help">Jika selisih luas &gt; 1 m², sistem mencatat biaya tambahan sesuai tarif proposal.</p>
                          <div className="form-grid-two">
                            <label className="field-label">
                              <span>Panjang aktual (m)</span>
                              <input
                                type="number"
                                step="0.1"
                                min="1"
                                max="100"
                                value={onsiteForm.roomLength}
                                onChange={(e) => setOnsiteForm((c) => ({ ...c, roomLength: e.target.value }))}
                                required
                              />
                            </label>
                            <label className="field-label">
                              <span>Lebar aktual (m)</span>
                              <input
                                type="number"
                                step="0.1"
                                min="1"
                                max="100"
                                value={onsiteForm.roomWidth}
                                onChange={(e) => setOnsiteForm((c) => ({ ...c, roomWidth: e.target.value }))}
                                required
                              />
                            </label>
                          </div>
                          <label className="field-label">
                            <span>Catatan selisih / pengecekan <span className="field-optional">(opsional)</span></span>
                            <input
                              type="text"
                              maxLength={300}
                              value={onsiteForm.note}
                              onChange={(e) => setOnsiteForm((c) => ({ ...c, note: e.target.value }))}
                              placeholder="Contoh: luas kamar aktual 4×4 m atau sudah sesuai."
                            />
                          </label>
                          <div className="booking-actions">
                            <Button type="submit" size="small" loading={busyId === booking.id}>Simpan Verifikasi Ukuran</Button>
                          </div>
                        </form>
                      )}
                    </div>
                  )}

                  {checklist.length > 0 && ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION", "COMPLETED"].includes(booking.status) && (
                    <section className="booking-checklist" aria-label="Checklist pekerjaan">
                      <div className="checklist-header-row">
                        <h3>Checklist pekerjaan ({completedChecklistCount}/{checklist.length})</h3>
                        <progress max={checklist.length} value={completedChecklistCount} aria-label={`${completedChecklistCount} dari ${checklist.length} item selesai`} />
                      </div>
                      <div className="checklist-items">
                        {checklist.map((entry) => (
                          <label key={entry.item} className="check-label">
                            <input
                              type="checkbox"
                              checked={Boolean(entry.completed)}
                              disabled={booking.status !== "IN_PROGRESS" || busyId === booking.id}
                              onChange={(event) => toggleChecklistItem(booking, entry.item, event.target.checked)}
                            />
                            <span>{entry.item}</span>
                          </label>
                        ))}
                      </div>
                      {booking.status === "ACCEPTED" && (
                        <small className="booking-field-hint">Checklist dapat dicentang setelah Anda menekan &ldquo;Mulai Pekerjaan&rdquo;.</small>
                      )}
                    </section>
                  )}

                  {beforePhotos.length > 0 && (
                    <section className="booking-evidence">
                      <h3>Foto sebelum pengerjaan ({beforePhotos.length}/5)</h3>
                      <div className="booking-evidence-grid">
                        {beforePhotos.map((photo) => (
                          <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>
                            <img src={photo.url} alt={`Foto sebelum: ${photo.originalName}`} />
                            <span>{photo.originalName}</span>
                          </a>
                        ))}
                      </div>
                    </section>
                  )}

                  {afterPhotos.length > 0 && (
                    <section className="booking-evidence">
                      <h3>Foto sesudah pengerjaan ({afterPhotos.length}/5)</h3>
                      <div className="booking-evidence-grid">
                        {afterPhotos.map((photo) => (
                          <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}>
                            <img src={photo.url} alt={`Foto sesudah: ${photo.originalName}`} />
                            <span>{photo.originalName}</span>
                          </a>
                        ))}
                      </div>
                    </section>
                  )}

                  {booking.status === "PENDING" && (
                    <div className="booking-actions">
                      <Button onClick={() => act(booking, "mitra-action", { action: "ACCEPT" })} loading={busyId === booking.id} loadingLabel="Memproses pesanan...">Terima Pesanan</Button>
                      <Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setRejectingBooking(booking)}>Tolak Pesanan</Button>
                    </div>
                  )}

                  {booking.status === "ACCEPTED" && (
                    <>
                      {booking.photoPermission && beforePhotos.length < 5 && (
                        <section className="completion-evidence-form">
                          <PhotoPicker
                            id={`before-photos-${booking.id}`}
                            label="Foto sebelum pengerjaan (opsional sebelum mulai)"
                            files={beforeFiles[booking.id] || []}
                            onChange={(files) => setBeforeFiles((current) => ({ ...current, [booking.id]: files }))}
                            onError={(message) => (message ? error(message) : clearFeedback())}
                            maxFiles={Math.max(1, 5 - beforePhotos.length)}
                            disabled={busyId === booking.id}
                          />
                          {beforeFiles[booking.id]?.length > 0 && (
                            <div className="booking-actions">
                              <Button variant="secondary" onClick={() => uploadEvidence(booking, "before")} loading={busyId === booking.id} loadingLabel="Mengunggah...">Unggah Foto Sebelum</Button>
                            </div>
                          )}
                        </section>
                      )}
                      {booking.payment?.status === "VERIFIED" ? (
                        <div className="booking-actions">
                          <Button onClick={() => act(booking, "mitra-status", { status: "IN_PROGRESS" })} loading={busyId === booking.id} loadingLabel="Memulai pekerjaan...">Mulai Pekerjaan</Button>
                        </div>
                      ) : (
                        <div className="inline-note"><span>ⓘ</span>Menunggu Customer mengunggah bukti dan Admin memverifikasi pembayaran sebelum pekerjaan dimulai.</div>
                      )}
                    </>
                  )}

                  {booking.status === "IN_PROGRESS" && (
                    <section className="completion-evidence-form">
                      {booking.photoPermission ? (
                        <>
                          {beforePhotos.length < 5 && (
                            <>
                              <PhotoPicker
                                id={`before-photos-progress-${booking.id}`}
                                label="Foto sebelum pengerjaan"
                                files={beforeFiles[booking.id] || []}
                                onChange={(files) => setBeforeFiles((current) => ({ ...current, [booking.id]: files }))}
                                onError={(message) => (message ? error(message) : clearFeedback())}
                                maxFiles={Math.max(1, 5 - beforePhotos.length)}
                                disabled={busyId === booking.id}
                              />
                              {beforeFiles[booking.id]?.length > 0 && (
                                <div className="booking-actions">
                                  <Button variant="secondary" onClick={() => uploadEvidence(booking, "before")} loading={busyId === booking.id} loadingLabel="Mengunggah...">Unggah Foto Sebelum</Button>
                                </div>
                              )}
                            </>
                          )}
                          {afterPhotos.length < 5 ? (
                            <PhotoPicker
                              id={`after-photos-${booking.id}`}
                              label="Foto sesudah pengerjaan (wajib sebelum selesai)"
                              files={afterFiles[booking.id] || []}
                              onChange={(files) => setAfterFiles((current) => ({ ...current, [booking.id]: files }))}
                              onError={(message) => (message ? error(message) : clearFeedback())}
                              maxFiles={Math.max(1, 5 - afterPhotos.length)}
                              disabled={busyId === booking.id}
                            />
                          ) : (
                            <div className="inline-note"><span>✓</span>Maksimal 5 foto sesudah pengerjaan sudah terunggah.</div>
                          )}
                        </>
                      ) : (
                        <div className="inline-note"><span>ⓘ</span> Customer tidak memberikan izin foto. Pekerjaan dapat diajukan selesai tanpa foto bukti.</div>
                      )}
                      <label className="field-label">
                        <span>Catatan inspeksi / penyelesaian <span className="field-optional">(opsional)</span></span>
                        <textarea
                          rows={2}
                          maxLength={500}
                          value={inspectionNotes[booking.id] || ""}
                          onChange={(event) => setInspectionNotes((current) => ({ ...current, [booking.id]: event.target.value }))}
                          placeholder="Contoh: semua area kamar sudah dibersihkan dan dicek bersama."
                        />
                      </label>
                      <div className="booking-actions">
                        {booking.photoPermission && afterPhotos.length < 5 && (
                          <Button variant="secondary" onClick={() => uploadEvidence(booking, "after")} loading={busyId === booking.id} loadingLabel="Mengunggah foto...">Unggah Foto Sesudah</Button>
                        )}
                        <Button
                          onClick={() => act(booking, "mitra-status", { status: "AWAITING_CONFIRMATION", ...(inspectionNotes[booking.id]?.trim() ? { inspectionNote: inspectionNotes[booking.id].trim() } : {}) })}
                          disabled={busyId === booking.id || (booking.photoPermission && afterPhotos.length < 1)}
                          loading={busyId === booking.id}
                          loadingLabel="Mengirim penyelesaian..."
                        >
                          Ajukan Penyelesaian ke Customer
                        </Button>
                      </div>
                    </section>
                  )}

                  {booking.status === "AWAITING_CONFIRMATION" && (
                    <div className="inline-note"><span>◷</span> Menunggu customer memeriksa hasil &amp; mengonfirmasi pekerjaan selesai.</div>
                  )}

                  {booking.status === "COMPLETED" && (
                    <div className="mitra-completed-reviews">
                      {booking.review && (
                        <div className="review-preview">
                          <strong>{"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}</strong>
                          <span>Ulasan Customer: {booking.review.comment || "Customer memberikan rating."}</span>
                        </div>
                      )}
                      {booking.customerReview ? (
                        <div className="review-preview">
                          <strong>{"★".repeat(booking.customerReview.rating)}{"☆".repeat(5 - booking.customerReview.rating)}</strong>
                          <span>Penilaian Anda ke Customer: {booking.customerReview.comment || "Tersimpan."}</span>
                        </div>
                      ) : (
                        <div className="booking-actions">
                          <Button
                            variant="secondary"
                            size="small"
                            onClick={() => {
                              clearFeedback();
                              setRatingBooking(booking);
                              setCustomerRating({ rating: 5, comment: "" });
                            }}
                          >
                            Beri Rating Customer
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
                <div className="booking-date">
                  <small>KODE PESANAN</small>
                  <strong>{booking.code || `#${booking.id.slice(0, 8).toUpperCase()}`}</strong>
                  <span>Dibuat {formatDate(booking.createdAt)}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {rejectingBooking && (
        <ConfirmDialog
          title="Tolak pesanan?"
          description={`Pesanan “${rejectingBooking.service?.title}” dari ${rejectingBooking.customer?.name} akan ditolak dan diteruskan ke Mitra berikutnya.`}
          confirmLabel="Tolak pesanan"
          danger
          busy={busyId === rejectingBooking.id}
          errorMessage={feedback?.type === "error" ? feedback.message : null}
          onCancel={() => { setRejectingBooking(null); clearFeedback(); }}
          onConfirm={() => act(rejectingBooking, "mitra-action", { action: "REJECT" })}
        />
      )}

      {ratingBooking && (
        <div className="modal-backdrop customer-sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && busyId !== ratingBooking.id) setRatingBooking(null); }}>
          <section className="modal-card customer-sheet" role="dialog" aria-modal="true" aria-labelledby="mitra-rate-customer-title">
            <div className="modal-header">
              <div>
                <div className="eyebrow">PENILAIAN CUSTOMER</div>
                <h2 id="mitra-rate-customer-title">Nilai {ratingBooking.customer?.name}</h2>
              </div>
              <button type="button" className="close-button" aria-label="Tutup dialog rating" onClick={() => setRatingBooking(null)} disabled={busyId === ratingBooking.id}>×</button>
            </div>
            <form className="customer-sheet-form" onSubmit={submitCustomerReview}>
              <div className="customer-sheet-body form-stack">
                <div className="rating-stars" role="radiogroup" aria-label="Pilih rating Customer">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      type="button"
                      key={score}
                      className={score <= customerRating.rating ? "selected" : ""}
                      onClick={() => setCustomerRating((c) => ({ ...c, rating: score }))}
                    >
                      ★
                    </button>
                  ))}
                </div>
                <label className="field-label">
                  <span>Catatan untuk pengalaman kerja {customerRating.rating < 3 ? "(wajib min. 5 karakter)" : "(opsional)"}</span>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={customerRating.comment}
                    onChange={(e) => setCustomerRating((c) => ({ ...c, comment: e.target.value }))}
                    placeholder="Contoh: lokasi mudah diakses dan informasi kamar sesuai."
                    required={customerRating.rating < 3}
                  />
                </label>
              </div>
              <div className="customer-sheet-footer">
                <Button variant="secondary" type="button" onClick={() => setRatingBooking(null)} disabled={busyId === ratingBooking.id}>Batal</Button>
                <Button type="submit" loading={busyId === ratingBooking.id}>Kirim Penilaian</Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
