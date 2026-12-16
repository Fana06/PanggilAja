// Aturan jadwal pemesanan customer. Harus sama dengan backend/src/utils/bookingValidation.js.
export const BOOKING_MIN_LEAD_MINUTES = 60;
export const BOOKING_MAX_DAYS_AHEAD = 30;
export const QUICK_DATE_COUNT = 14;

export const TIME_SLOT_GROUPS = [
  { label: "Pagi", slots: ["07:00", "08:00", "09:00", "10:00"] },
  { label: "Siang", slots: ["11:00", "12:00", "13:00", "14:00"] },
  { label: "Sore", slots: ["15:00", "16:00", "17:00", "18:00"] }
];

const pad = (value) => String(value).padStart(2, "0");

export function toDateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function startOfDay(date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

export function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

/** Mengubah "YYYY-MM-DD" + "HH:MM" menjadi Date berdasarkan zona waktu perangkat. */
export function combineSchedule(dateKey, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey || "") || !/^\d{2}:\d{2}$/.test(time || "")) return null;
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function earliestBookingTime(now = new Date()) {
  return new Date(now.getTime() + BOOKING_MIN_LEAD_MINUTES * 60000);
}

export function latestBookingDate(now = new Date()) {
  return startOfDay(addDays(now, BOOKING_MAX_DAYS_AHEAD));
}

export function isSlotAvailable(dateKey, time, now = new Date()) {
  const date = combineSchedule(dateKey, time);
  if (!date) return false;
  return date.getTime() >= earliestBookingTime(now).getTime()
    && date.getTime() <= now.getTime() + BOOKING_MAX_DAYS_AHEAD * 24 * 60 * 60000;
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
  const day = new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date);
  if (!time) return day;
  const zone = new Intl.DateTimeFormat("id-ID", { timeZoneName: "short" })
    .formatToParts(date).find((part) => part.type === "timeZoneName")?.value || "";
  return `${day}, pukul ${time.replace(":", ".")}${zone ? ` ${zone}` : ""}`;
}
