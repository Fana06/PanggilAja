import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatCurrency, formatDate } from "../../services/api";
import { Alert, Button, EmptyState, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import { Icon } from "../../components/Icons";
import { formatDistanceKm, googleMapsUrl } from "../../utils/geography";

const DAY_OPTIONS = [
  { value: 1, label: "Sen" },
  { value: 2, label: "Sel" },
  { value: 3, label: "Rab" },
  { value: 4, label: "Kam" },
  { value: 5, label: "Jum" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Min" }
];
const HOUR_OPTIONS = Array.from({ length: 15 }, (_, idx) => 7 + idx); // 07.00 .. 21.00 WIB

export default function MitraSchedulePage() {
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schedule, setSchedule] = useState({
    isAvailable: true,
    workDays: [0, 1, 2, 3, 4, 5, 6],
    workStartHour: 7,
    workEndHour: 18
  });
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    const [profileResult, bookingResult] = await Promise.all([
      api("/profile"),
      api("/bookings")
    ]);
    const p = profileResult?.profile;
    if (p) {
      setProfile(p);
      setSchedule({
        isAvailable: p.isAvailable ?? true,
        workDays: Array.isArray(p.workDays) && p.workDays.length ? p.workDays : [0, 1, 2, 3, 4, 5, 6],
        workStartHour: p.workStartHour ?? 7,
        workEndHour: p.workEndHour ?? 18
      });
    }
    setBookings(bookingResult?.bookings || []);
  };

  useEffect(() => {
    setLoading(true);
    load().catch((err) => error(err.message)).finally(() => setLoading(false));
  }, []);

  const toggleWorkDay = (day) => {
    setSchedule((current) => {
      const exists = current.workDays.includes(day);
      const nextDays = exists ? current.workDays.filter((d) => d !== day) : [...current.workDays, day];
      return { ...current, workDays: nextDays };
    });
  };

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
    setSaving(true);
    clearFeedback();
    try {
      const result = await api("/profile/schedule", { method: "PATCH", body: schedule });
      success(result.message);
    } catch (err) {
      error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const upcomingJobs = bookings
    .filter((booking) => ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION"].includes(booking.status))
    .sort((a, b) => new Date(a.scheduledAt || 8640000000000000) - new Date(b.scheduledAt || 8640000000000000));

  if (loading) return <Loading />;

  return (
    <div className="mitra-schedule-page">
      <PageHeading
        eyebrow="JADWAL KERJA & KETERSEDIAAN"
        title="Jadwal kerja & agenda"
        description="Atur hari kerja, jam operasional, dan status ketersediaan Anda untuk sistem matching otomatis berbasis jarak terdekat."
        action={<Link className="button button-secondary" to="/mitra/bookings">Semua Pesanan</Link>}
      />
      <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>

      <div className="mitra-schedule-layout">
        <section className="panel schedule-settings-card" aria-labelledby="schedule-settings-heading">
          <div className="panel-heading">
            <div>
              <h2 id="schedule-settings-heading">Ketersediaan &amp; Jam Operasional</h2>
              <p>Matching hanya mengirim penawaran pada hari dan jam kerja saat status Anda tersedia.</p>
            </div>
            <StatusBadge status={schedule.isAvailable ? "ACTIVE" : "SUSPENDED"} label={schedule.isAvailable ? "Tersedia" : "Tidak Tersedia"} />
          </div>

          <div className="schedule-origin-banner">
            <div>
              <small>Basis zona lokasi Anda untuk hitung jarak otomatis</small>
              <strong>{profile?.areaLabel || profile?.city || "Belum ditentukan di Profil"}</strong>
            </div>
            <Link className="button button-secondary button-small" to="/profile">Atur Lokasi Profil</Link>
          </div>

          <form className="form-stack" onSubmit={saveSchedule}>
            <label className="check-label schedule-availability-toggle">
              <input
                type="checkbox"
                checked={schedule.isAvailable}
                onChange={(event) => setSchedule((current) => ({ ...current, isAvailable: event.target.checked }))}
                disabled={saving}
              />
              <span>Aktif menerima penawaran pekerjaan baru</span>
            </label>

            <div className="schedule-days-group">
              <span className="field-label">Hari kerja operasional</span>
              <div className="mitra-schedule-days" role="group" aria-label="Pilih hari kerja">
                {DAY_OPTIONS.map((day) => {
                  const selected = schedule.workDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      aria-pressed={selected}
                      className={`schedule-day-chip ${selected ? "active" : ""}`}
                      onClick={() => toggleWorkDay(day.value)}
                      disabled={saving}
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
                  disabled={saving}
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
                  disabled={saving}
                >
                  {HOUR_OPTIONS.map((hour) => (
                    <option key={hour} value={hour}>{String(hour).padStart(2, "0")}.00 WIB</option>
                  ))}
                </select>
              </label>
            </div>

            <div className="form-actions schedule-submit-row">
              <Button type="submit" loading={saving} loadingLabel="Menyimpan...">Simpan Jadwal &amp; Ketersediaan</Button>
            </div>
          </form>
        </section>

        <section className="panel schedule-agenda-card" aria-labelledby="schedule-agenda-heading">
          <div className="panel-heading">
            <div>
              <h2 id="schedule-agenda-heading">Agenda Pekerjaan Terjadwal</h2>
              <p>{upcomingJobs.length} pesanan aktif menunggu dikerjakan atau diselesaikan.</p>
            </div>
          </div>

          {upcomingJobs.length === 0 ? (
            <EmptyState
              icon="calendar"
              title="Belum ada jadwal aktif"
              description="Pesanan yang Anda terima dari tawaran akan tersusun rapi di agenda ini."
              action={<Link className="button button-secondary button-small" to="/mitra/bookings">Buka Pesanan Masuk</Link>}
            />
          ) : (
            <div className="schedule-agenda-list">
              {upcomingJobs.map((booking) => (
                <article className="schedule-agenda-item" key={booking.id}>
                  <div className="schedule-agenda-top">
                    <div>
                      <small>{booking.code || `#${booking.id.slice(0, 8).toUpperCase()}`} · {formatDate(booking.scheduledAt, true)}</small>
                      <h3>{booking.service?.title}</h3>
                    </div>
                    <StatusBadge status={booking.status} context="booking" />
                  </div>
                  <div className="schedule-agenda-meta">
                    <span><strong>Customer:</strong> {booking.customer?.name}</span>
                    <span><strong>Area &amp; jarak:</strong> {booking.customerArea || booking.serviceCity} · {formatDistanceKm(booking.estimatedDistanceKm ?? booking.transportationDistance)}</span>
                    <span><strong>Alamat:</strong> {booking.addressHidden ? booking.serviceCity : `${booking.serviceAddress}, ${booking.serviceCity}`}</span>
                    <span><strong>Total / Ongkos:</strong> {formatCurrency(booking.totalPrice)} (ongkos {formatCurrency(booking.distanceFee || 0)})</span>
                  </div>
                  <div className="schedule-agenda-actions">
                    {!booking.addressHidden && (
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
                        Navigasi Maps <Icon name="arrowRight" size={14} />
                      </a>
                    )}
                    <Link className="button button-primary button-small" to={`/mitra/bookings?status=${booking.status}`}>
                      Kelola Pekerjaan
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
