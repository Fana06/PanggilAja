// Aturan jadwal pemesanan customer. HARUS sama dengan backend/src/utils/bookingValidation.js;
// kesamaannya diperiksa oleh backend/test/bookingScheduleParity.test.js.
//
// Semua tanggal dan jam dihitung dalam WIB (Asia/Jakarta, UTC+7, tanpa daylight saving),
// bukan zona waktu perangkat, agar jadwal yang dipilih customer di WITA/WIT atau di luar
// negeri tetap sama dengan yang divalidasi server.
export const BOOKING_MIN_LEAD_MINUTES = 60;
export const BOOKING_MAX_DAYS_AHEAD = 30;
export const BOOKING_TIMEZONE = "Asia/Jakarta";
export const BOOKING_TIMEZONE_LABEL = "WIB";
export const QUICK_DATE_COUNT = 14;

const WIB_OFFSET_MS = 7 * 60 * 60000;
const DAY_MS = 24 * 60 * 60000;

export const TIME_SLOT_GROUPS = [
  { label: "Pagi", slots: ["07:00", "08:00", "09:00", "10:00"] },
  { label: "Siang", slots: ["11:00", "12:00", "13:00", "14:00"] },
  { label: "Sore", slots: ["15:00", "16:00", "17:00", "18:00"] }
];

const pad = (value) => String(value).padStart(2, "0");

/** Kunci tanggal "YYYY-MM-DD" menurut kalender WIB. */
export function toDateKey(date) {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${wib.getUTCFullYear()}-${pad(wib.getUTCMonth() + 1)}-${pad(wib.getUTCDate())}`;
}

/** Pukul 00:00 WIB pada hari kalender WIB yang sama. */
export function startOfDay(date) {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return new Date(Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate()) - WIB_OFFSET_MS);
}

/** WIB tidak memakai daylight saving, sehingga satu hari selalu 24 jam. */
export function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Tanggal (1-31) menurut kalender WIB. */
export function dayOfMonth(date) {
  return new Date(date.getTime() + WIB_OFFSET_MS).getUTCDate();
}

/** Mengubah "YYYY-MM-DD" + "HH:MM" (WIB) menjadi Date. */
export function combineSchedule(dateKey, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || "") || !/^\d{2}:\d{2}$/.test(time || "")) return null;
  const date = new Date(`${dateKey}T${time}:00+07:00`);
  if (Number.isNaN(date.getTime()) || toDateKey(date) !== dateKey) return null;
  return date;
}

export function earliestBookingTime(now = new Date()) {
  return new Date(now.getTime() + BOOKING_MIN_LEAD_MINUTES * 60000);
}

export function latestBookingDate(now = new Date()) {
  return startOfDay(addDays(now, BOOKING_MAX_DAYS_AHEAD));
}

export function isSlotAvailable(dateKey, time, now = new Date()) {
  if (!TIME_SLOT_GROUPS.some((group) => group.slots.includes(time))) return false;
  const date = combineSchedule(dateKey, time);
  if (!date) return false;
  return date.getTime() >= earliestBookingTime(now).getTime()
    && date.getTime() <= now.getTime() + BOOKING_MAX_DAYS_AHEAD * DAY_MS;
}

export function dayHasAvailableSlot(dateKey, now = new Date()) {
  return TIME_SLOT_GROUPS.some((group) => group.slots.some((slot) => isSlotAvailable(dateKey, slot, now)));
}

/** Pesan error jadwal, atau "" bila jadwal valid. */
export function scheduleError(dateKey, time, now = new Date()) {
  if (!dateKey) return "Pilih tanggal layanan.";
  const day = combineSchedule(dateKey, "00:00");
  if (!day) return "Tanggal tidak valid.";
  if (day.getTime() < startOfDay(now).getTime()) return "Tanggal sudah lewat. Pilih hari ini atau tanggal berikutnya.";
  if (day.getTime() > latestBookingDate(now).getTime()) return `Tanggal paling lambat ${BOOKING_MAX_DAYS_AHEAD} hari dari sekarang.`;
  if (!time) return "Pilih jam kedatangan Mitra.";
  if (!isSlotAvailable(dateKey, time, now)) {
    return `Jam tersebut sudah tidak tersedia. Pilih jam paling cepat ${BOOKING_MIN_LEAD_MINUTES} menit dari sekarang.`;
  }
  return "";
}

export function formatScheduleLabel(dateKey, time) {
  const date = combineSchedule(dateKey, time || "00:00");
  if (!date) return "";
  const day = new Intl.DateTimeFormat("id-ID", {
    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: BOOKING_TIMEZONE
  }).format(date);
  if (!time) return day;
  return `${day}, pukul ${time.replace(":", ".")} ${BOOKING_TIMEZONE_LABEL}`;
}
