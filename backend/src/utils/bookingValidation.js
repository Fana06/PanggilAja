import { z } from "zod";

// Aturan jadwal pemesanan customer. HARUS sama dengan frontend/src/utils/bookingSchedule.js;
// kesamaannya diperiksa oleh test/bookingScheduleParity.test.js.
// Semua jadwal dihitung dalam WIB (Asia/Jakarta, UTC+7, tanpa daylight saving).
export const BOOKING_MIN_LEAD_MINUTES = 60;
export const BOOKING_MAX_DAYS_AHEAD = 30;
export const BOOKING_TIMEZONE_OFFSET_MINUTES = 7 * 60;
// Jam kedatangan Mitra: tepat setiap jam, 07:00 sampai 18:00 WIB.
export const BOOKING_FIRST_SLOT_HOUR = 7;
export const BOOKING_LAST_SLOT_HOUR = 18;
// Toleransi kecil untuk perbedaan jam perangkat customer dan server.
const CLOCK_TOLERANCE_MINUTES = 5;

export const bookingInput = z.object({
  serviceId: z.uuid({ message: "Layanan tidak valid." }),
  serviceAddress: z.string().trim()
    .min(10, "Alamat layanan minimal 10 karakter agar Mitra mudah menemukan lokasi.")
    .max(300, "Alamat layanan maksimal 300 karakter."),
  serviceCity: z.string().trim()
    .min(2, "Kota / kabupaten minimal 2 karakter.")
    .max(80, "Kota / kabupaten maksimal 80 karakter.")
    .regex(/^[\p{L}\s.'-]+$/u, "Kota / kabupaten hanya boleh berisi huruf, spasi, titik, atau tanda hubung."),
  notes: z.string().trim().max(1000, "Catatan maksimal 1000 karakter.").optional().nullable(),
  scheduledAt: z.string().datetime({ offset: true, message: "Tanggal dan jam pemesanan tidak valid." }),
  roomLength: z.number({ message: "Panjang kamar wajib diisi." }).min(1, "Panjang kamar minimal 1 meter.").max(100, "Panjang kamar maksimal 100 meter."),
  roomWidth: z.number({ message: "Lebar kamar wajib diisi." }).min(1, "Lebar kamar minimal 1 meter.").max(100, "Lebar kamar maksimal 100 meter."),
  transportationDistance: z.number({ message: "Jarak transportasi wajib berupa angka." }).min(0, "Jarak transportasi tidak boleh negatif.").max(1000, "Jarak transportasi maksimal 1000 km.").optional(),
  customerLat: z.number().min(-90).max(90).optional().nullable(),
  customerLng: z.number().min(-180).max(180).optional().nullable(),
  customerArea: z.string().trim().max(80).optional().nullable(),
  genderPreference: z.enum(["ANY", "MALE", "FEMALE"], { message: "Pilih preferensi gender Mitra." }),
  photoPermission: z.boolean({ message: "Pilih izin pengambilan foto." }),
  approved: z.literal(true, { message: "Setujui rincian biaya sebelum membuat pesanan." }),
  addons: z.array(z.object({
    key: z.string().trim().min(2).max(80),
    quantity: z.coerce.number().int("Jumlah add-on harus bilangan bulat.").min(1, "Jumlah add-on minimal 1.").max(100, "Jumlah add-on maksimal 100.")
  })).max(30).refine(
    (addons) => new Set(addons.map((addon) => addon.key)).size === addons.length,
    "Add-on tidak boleh dipilih lebih dari satu kali."
  )
}).strict().superRefine((data, context) => {
  const hasCoords = Number.isFinite(data.customerLat) && Number.isFinite(data.customerLng)
    && (data.customerLat !== 0 || data.customerLng !== 0);
  const hasLocationFallback = Boolean(data.customerArea) || Boolean(data.serviceCity?.trim());
  if (data.transportationDistance === undefined && !hasCoords && !hasLocationFallback) {
    context.addIssue({
      code: "custom",
      path: ["transportationDistance"],
      message: "Isi alamat & kota layanan atau gunakan lokasi saat ini untuk menghitung jarak."
    });
  }
});

/**
 * Mengembalikan pesan error bila jadwal tidak boleh dipesan, atau null bila valid.
 * - Tidak boleh di masa lalu (termasuk hari kemarin).
 * - Paling cepat BOOKING_MIN_LEAD_MINUTES dari sekarang.
 * - Paling lambat BOOKING_MAX_DAYS_AHEAD hari ke depan.
 * - Jam kedatangan tepat setiap jam, 07:00-18:00 WIB.
 */
export function validateBookingSchedule(scheduledAt, now = new Date()) {
  if (!(scheduledAt instanceof Date) || Number.isNaN(scheduledAt.getTime())) {
    return "Tanggal dan jam pemesanan tidak valid.";
  }
  const diffMinutes = (scheduledAt.getTime() - now.getTime()) / 60000;
  if (diffMinutes <= 0) {
    return "Jadwal pemesanan sudah lewat. Pilih tanggal dan jam di masa mendatang.";
  }
  const wib = new Date(scheduledAt.getTime() + BOOKING_TIMEZONE_OFFSET_MINUTES * 60000);
  const wibHour = wib.getUTCHours();
  if (wib.getUTCMinutes() !== 0 || wib.getUTCSeconds() !== 0 || wib.getUTCMilliseconds() !== 0
    || wibHour < BOOKING_FIRST_SLOT_HOUR || wibHour > BOOKING_LAST_SLOT_HOUR) {
    return `Pilih jam kedatangan tepat setiap jam antara ${String(BOOKING_FIRST_SLOT_HOUR).padStart(2, "0")}.00 dan ${BOOKING_LAST_SLOT_HOUR}.00 WIB.`;
  }
  if (diffMinutes < BOOKING_MIN_LEAD_MINUTES - CLOCK_TOLERANCE_MINUTES) {
    return `Jadwal paling cepat ${BOOKING_MIN_LEAD_MINUTES} menit dari sekarang agar Mitra sempat bersiap.`;
  }
  if (diffMinutes > BOOKING_MAX_DAYS_AHEAD * 24 * 60) {
    return `Jadwal paling lambat ${BOOKING_MAX_DAYS_AHEAD} hari dari sekarang.`;
  }
  return null;
}
