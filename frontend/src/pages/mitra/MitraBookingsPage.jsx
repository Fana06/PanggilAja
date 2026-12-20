import { useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, bookingStatusFilters, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import PhotoPicker from "../../components/PhotoPicker";

const DAY_OPTIONS = [
  { value: 1, label: "Sen" },
  { value: 2, label: "Sel" },
  { value: 3, label: "Rab" },
  { value: 4, label: "Kam" },
  { value: 5, label: "Jum" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Min" }
];
const HOUR_OPTIONS = Array.from({ length: 12 }, (_, idx) => 7 + idx);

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
  const [beforeFiles, setBeforeFiles] = useState({});
  const [afterFiles, setAfterFiles] = useState({});
  const [inspectionNotes, setInspectionNotes] = useState({});

  const [schedule, setSchedule] = useState({
    isAvailable: true,
    workDays: [0, 1, 2, 3, 4, 5, 6],
    workStartHour: 7,
    workEndHour: 18
  });
  const [savingSchedule, setSavingSchedule] = useState(false);

  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    const [bookingResult, profileResult] = await Promise.all([
      api("/bookings"),
      isSchedule ? api("/profile") : Promise.resolve(null)
    ]);
    setBookings(bookingResult.bookings || []);
    if (profileResult?.profile) {
      setSchedule({
        isAvailable: profileResult.profile.isAvailable ?? true,
        workDays: Array.isArray(profileResult.profile.workDays) && profileResult.profile.workDays.length
          ? profileResult.profile.workDays
          : [0, 1, 2, 3, 4, 5, 6],
        workStartHour: profileResult.profile.workStartHour ?? 7,
        workEndHour: profileResult.profile.workEndHour ?? 18
      });
    }
  };
  useEffect(() => {
    setLoading(true);
    load().catch((err) => error(err.message)).finally(() => setLoading(false));
  }, [isSchedule]);

  const saveSchedule = async (event) => {
    event.preventDefault();
    if (!schedule.workDays.length) {
      error("Pilih minimal satu hari kerja.");
      return;
    }
    if (schedule.workStartHour > schedule.workEndHour) {
      error("Jam mulai kerja tidak boleh melebihi jam selesai.");
      return;
    }
    setSavingSchedule(true);
    clearFeedback();
    try {
      const result = await api("/profile/schedule", { method: "PATCH", body: schedule });
      success(result.message);
    } catch (err) {
      error(err.message);
    } finally {
      setSavingSchedule(false);
    }
  };

  const toggleWorkDay = (day) => {
    setSchedule((current) => {
      const exists = current.workDays.includes(day);
      const nextDays = exists ? current.workDays.filter((d) => d !== day) : [...current.workDays, day];
      return { ...current, workDays: nextDays };
    });
  };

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

  const toggleChecklistItem = async (booking, itemName, completed) => {
    const items = (booking.checklistProgress || []).map((entry) =>
      entry.item === itemName ? { item: entry.item, completed } : { item: entry.item, completed: Boolean(entry.completed) }
    );
    setBusyId(booking.id); clearFeedback();
    try {
      const result = await api(`/bookings/${booking.id}/checklist`, { method: "PATCH", body: { items } });
      setBookings((current) => current.map((row) => row.id === booking.id ? result.booking : row));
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
    setBusyId(booking.id); clearFeedback();
    const body = new FormData();
    files.forEach((file) => body.append("files", file));
    try {
      const result = await api(`/bookings/${booking.id}/photos/${kind}`, { method: "POST", body });
      if (kind === "before") setBeforeFiles((current) => ({ ...current, [booking.id]: [] }));
      else setAfterFiles((current) => ({ ...current, [booking.id]: [] }));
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
    <PageHeading
      eyebrow={isSchedule ? "JADWAL KERJA & KETERSEDIAAN" : "PENGELOLAAN PESANAN"}
      title={isSchedule ? "Jadwal kerja & ketersediaan" : "Pesanan masuk"}
      description={isSchedule ? "Atur hari kerja, jam operasional, dan status ketersediaan Anda untuk sistem matching otomatis." : "Tanggapi penawaran, isi checklist, unggah foto sebelum & sesudah pengerjaan, dan ajukan penyelesaian."}
    />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

    {isSchedule && !loading && (
      <section className="panel" style={{ marginBottom: 16 }}>
        <div className="panel-heading">
          <div>
            <h2>Pengaturan Jadwal Kerja & Ketersediaan</h2>
            <p>Matching otomatis hanya mengirimkan penawaran pada hari dan jam operasional Anda saat status tersedia aktif.</p>
          </div>
          <StatusBadge status={schedule.isAvailable ? "ACTIVE" : "SUSPENDED"} label={schedule.isAvailable ? "Tersedia" : "Tidak Tersedia"} />
        </div>
        <form className="form-stack" onSubmit={saveSchedule}>
          <label className="check-label">
            <input
              type="checkbox"
              checked={schedule.isAvailable}
              onChange={(event) => setSchedule((current) => ({ ...current, isAvailable: event.target.checked }))}
              disabled={savingSchedule}
            />
            <span>Aktif menerima penawaran pekerjaan baru</span>
          </label>
          <div className="schedule-days-group">
            <span className="field-label">Hari kerja operasional</span>
            <div className="filter-tabs compact" role="group" aria-label="Pilih hari kerja">
              {DAY_OPTIONS.map((day) => {
                const selected = schedule.workDays.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={selected}
                    className={selected ? "active" : ""}
                    onClick={() => toggleWorkDay(day.value)}
                    disabled={savingSchedule}
                  >
                    {day.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="form-grid-two">
            <label className="field-label">
              <span>Jam mulai (WIB)</span>
              <select
                value={schedule.workStartHour}
                onChange={(event) => setSchedule((current) => ({ ...current, workStartHour: Number(event.target.value) }))}
                disabled={savingSchedule}
              >
                {HOUR_OPTIONS.map((hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, "0")}.00 WIB</option>
                ))}
              </select>
            </label>
            <label className="field-label">
              <span>Jam selesai (WIB)</span>
              <select
                value={schedule.workEndHour}
                onChange={(event) => setSchedule((current) => ({ ...current, workEndHour: Number(event.target.value) }))}
                disabled={savingSchedule}
              >
                {HOUR_OPTIONS.map((hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, "0")}.00 WIB</option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-actions">
            <Button type="submit" loading={savingSchedule} loadingLabel="Menyimpan...">Simpan Jadwal & Ketersediaan</Button>
          </div>
        </form>
      </section>
    )}

    {!isSchedule && <div className="filter-tabs compact" aria-label="Filter status pesanan">{bookingStatusFilters.map(({ status, label }) => <button type="button" aria-pressed={filter === status} className={filter === status ? "active" : ""} key={status || "ALL"} onClick={() => setSearchParams(status ? { status } : {})}>{label}</button>)}</div>}
    {loading ? <Loading /> : filtered.length === 0 ? <div className="panel"><div className="empty-state"><div className="empty-icon">▤</div><h3>Tidak ada pesanan</h3><p>{isSchedule ? "Pesanan yang diterima atau sedang dikerjakan akan tampil di sini." : "Pesanan dari customer akan tampil pada halaman ini."}</p></div></div> : <div className="booking-list">
      {filtered.map((booking) => {
        const beforePhotos = (booking.photos || []).filter((photo) => photo.photoType === "BEFORE");
        const afterPhotos = (booking.photos || []).filter((photo) => ["AFTER", "COMPLETION"].includes(photo.photoType));
        const activeOffer = booking.offers?.[0];
        const checklist = Array.isArray(booking.checklistProgress) && booking.checklistProgress.length
          ? booking.checklistProgress
          : (booking.service?.checklist || []).map((item) => ({ item, completed: false }));

        return <article className="panel booking-card" key={booking.id}>
          <div className="booking-main">
            <div className="booking-card-heading"><div><h2>{booking.service?.title}</h2></div><StatusBadge status={booking.status} /></div>
            <div className="booking-detail-grid"><div><small>Customer</small><strong>{booking.customer?.name}</strong>{booking.customer?.phone && <span>{booking.customer.phone}</span>}</div><div><small>Jadwal</small><strong>{formatDate(booking.scheduledAt, true)}</strong></div><div><small>Alamat layanan</small><strong>{booking.addressHidden ? booking.serviceCity : booking.serviceAddress}</strong><span>{booking.addressHidden ? "Alamat lengkap & kontak tampil setelah pesanan diterima" : booking.serviceCity}</span></div><div><small>Nilai pesanan</small><strong>{formatCurrency(booking.totalPrice)}</strong></div></div>
            {booking.status === "PENDING" && activeOffer?.expiresAt && (
              <div className="inline-note"><span>◷</span> Penawaran berurutan berlaku hingga <strong>{formatDate(activeOffer.expiresAt, true)}</strong>.</div>
            )}
            {(booking.roomArea || booking.selectedAddons?.length > 0) && <div className="booking-note"><small>Rincian kebutuhan</small><p>{booking.roomArea ? `Luas ruangan ${booking.roomArea} m².` : ""}{booking.selectedAddons?.length > 0 ? ` Add-on: ${booking.selectedAddons.map((addon) => `${addon.name} (${addon.quantity})`).join(", ")}.` : ""}</p></div>}
            {booking.notes && <div className="booking-note"><small>Catatan customer</small><p>{booking.notes}</p></div>}

            {checklist.length > 0 && ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION", "COMPLETED"].includes(booking.status) && (
              <section className="booking-checklist" aria-label="Checklist pekerjaan">
                <h3>Checklist pekerjaan ({checklist.filter((c) => c.completed).length}/{checklist.length})</h3>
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
              </section>
            )}

            {beforePhotos.length > 0 && <section className="booking-evidence">
              <h3>Foto sebelum pengerjaan</h3>
              <div className="booking-evidence-grid">{beforePhotos.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Foto sebelum: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>
            </section>}

            {afterPhotos.length > 0 && <section className="booking-evidence">
              <h3>Foto sesudah pengerjaan</h3>
              <div className="booking-evidence-grid">{afterPhotos.map((photo) => <a href={photo.url} target="_blank" rel="noreferrer" key={photo.id}><img src={photo.url} alt={`Foto sesudah: ${photo.originalName}`} /><span>{photo.originalName}</span></a>)}</div>
            </section>}

            {booking.status === "PENDING" && <div className="booking-actions"><Button onClick={() => act(booking, "mitra-action", { action: "ACCEPT" })} loading={busyId === booking.id} loadingLabel="Memproses pesanan...">Terima Pesanan</Button><Button variant="danger-outline" disabled={busyId === booking.id} onClick={() => setRejectingBooking(booking)}>Tolak Pesanan</Button></div>}

            {booking.status === "ACCEPTED" && <>
              {booking.photoPermission && <section className="completion-evidence-form">
                <PhotoPicker
                  id={`before-photos-${booking.id}`}
                  label="Foto sebelum pengerjaan (opsional sebelum mulai)"
                  files={beforeFiles[booking.id] || []}
                  onChange={(files) => setBeforeFiles((current) => ({ ...current, [booking.id]: files }))}
                  onError={(message) => message ? error(message) : clearFeedback()}
                  maxFiles={Math.max(0, 5 - beforePhotos.length)}
                  disabled={busyId === booking.id}
                />
                <div className="booking-actions">
                  <Button variant="secondary" onClick={() => uploadEvidence(booking, "before")} loading={busyId === booking.id} loadingLabel="Mengunggah...">Unggah Foto Sebelum</Button>
                </div>
              </section>}
              {booking.payment?.status === "VERIFIED"
                ? <div className="booking-actions"><Button onClick={() => act(booking, "mitra-status", { status: "IN_PROGRESS" })} loading={busyId === booking.id} loadingLabel="Memulai pekerjaan...">Mulai Pekerjaan</Button></div>
                : <div className="inline-note"><span>ⓘ</span>Menunggu Customer mengunggah bukti dan Admin memverifikasi pembayaran sebelum pekerjaan dimulai.</div>}
            </>}

            {booking.status === "IN_PROGRESS" && <section className="completion-evidence-form">
              {booking.photoPermission ? <>
                {beforePhotos.length < 5 && <PhotoPicker
                  id={`before-photos-progress-${booking.id}`}
                  label="Foto sebelum pengerjaan"
                  files={beforeFiles[booking.id] || []}
                  onChange={(files) => setBeforeFiles((current) => ({ ...current, [booking.id]: files }))}
                  onError={(message) => message ? error(message) : clearFeedback()}
                  maxFiles={Math.max(0, 5 - beforePhotos.length)}
                  disabled={busyId === booking.id}
                />}
                {beforePhotos.length < 5 && (beforeFiles[booking.id]?.length > 0) && (
                  <div className="booking-actions"><Button variant="secondary" onClick={() => uploadEvidence(booking, "before")} loading={busyId === booking.id} loadingLabel="Mengunggah...">Unggah Foto Sebelum</Button></div>
                )}
                <PhotoPicker
                  id={`after-photos-${booking.id}`}
                  label="Foto sesudah pengerjaan (wajib sebelum selesai)"
                  files={afterFiles[booking.id] || []}
                  onChange={(files) => setAfterFiles((current) => ({ ...current, [booking.id]: files }))}
                  onError={(message) => message ? error(message) : clearFeedback()}
                  maxFiles={Math.max(0, 5 - afterPhotos.length)}
                  disabled={busyId === booking.id}
                />
              </> : <div className="inline-note"><span>ⓘ</span> Customer tidak memberikan izin foto. Pekerjaan dapat diajukan selesai tanpa foto bukti.</div>}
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
                {booking.photoPermission && <Button variant="secondary" onClick={() => uploadEvidence(booking, "after")} loading={busyId === booking.id} loadingLabel="Mengunggah foto...">Unggah Foto Sesudah</Button>}
                <Button onClick={() => act(booking, "mitra-status", { status: "AWAITING_CONFIRMATION", ...(inspectionNotes[booking.id]?.trim() ? { inspectionNote: inspectionNotes[booking.id].trim() } : {}) })} disabled={busyId === booking.id || (booking.photoPermission && afterPhotos.length < 1)} loading={busyId === booking.id} loadingLabel="Mengirim penyelesaian...">Ajukan Penyelesaian ke Customer</Button>
              </div>
            </section>}

            {booking.status === "AWAITING_CONFIRMATION" && <div className="inline-note"><span>◷</span> Menunggu customer memeriksa hasil & mengonfirmasi pekerjaan selesai.</div>}
            {booking.status === "COMPLETED" && booking.review && <div className="review-preview"><strong>{"★".repeat(booking.review.rating)}{"☆".repeat(5 - booking.review.rating)}</strong><span>{booking.review.comment || "Customer memberikan rating."}</span></div>}
          </div>
          <div className="booking-date"><small>ID PESANAN</small><strong>#{booking.id.slice(0, 8).toUpperCase()}</strong><span>Dibuat {formatDate(booking.createdAt)}</span></div>
        </article>;
      })}
    </div>}
    {rejectingBooking && <ConfirmDialog
      title="Tolak pesanan?"
      description={`Pesanan “${rejectingBooking.service?.title}” dari ${rejectingBooking.customer?.name} akan ditolak dan diteruskan ke Mitra berikutnya.`}
      confirmLabel="Tolak pesanan"
      danger
      busy={busyId === rejectingBooking.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setRejectingBooking(null); clearFeedback(); }}
      onConfirm={() => act(rejectingBooking, "mitra-action", { action: "REJECT" })}
    />}
  </>;
}
