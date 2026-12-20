// Memastikan aturan jadwal frontend (pemilih jadwal) dan backend (validasi server) tetap sama.
// Jika test ini gagal, ubah KEDUA file agar aturannya kembali sama:
//   frontend/src/utils/bookingSchedule.js dan backend/src/utils/bookingValidation.js
import test from "node:test";
import assert from "node:assert/strict";
import * as backend from "../src/utils/bookingValidation.js";
import * as frontend from "../../frontend/src/utils/bookingSchedule.js";

const frontendSlots = frontend.TIME_SLOT_GROUPS.flatMap((group) => group.slots);

test("konstanta jadwal frontend dan backend sama", () => {
  assert.equal(frontend.BOOKING_MIN_LEAD_MINUTES, backend.BOOKING_MIN_LEAD_MINUTES);
  assert.equal(frontend.BOOKING_MAX_DAYS_AHEAD, backend.BOOKING_MAX_DAYS_AHEAD);
  assert.equal(frontend.BOOKING_TIMEZONE, "Asia/Jakarta");
  assert.equal(backend.BOOKING_TIMEZONE_OFFSET_MINUTES, 7 * 60);
});

test("slot jam frontend sama dengan rentang jam backend", () => {
  const expected = [];
  for (let hour = backend.BOOKING_FIRST_SLOT_HOUR; hour <= backend.BOOKING_LAST_SLOT_HOUR; hour += 1) {
    expected.push(`${String(hour).padStart(2, "0")}:00`);
  }
  assert.deepEqual(frontendSlots, expected);
});

// Satu-satunya perbedaan yang disengaja: backend memberi toleransi 5 menit untuk selisih jam
// perangkat customer dan server, jadi jadwal 55-59 menit dari "sekarang" masih diterima server
// walaupun tidak dapat dipilih di frontend.
const CLOCK_TOLERANCE_MINUTES = 5;

test("setiap jadwal yang bisa dipilih di frontend diterima backend, dan sebaliknya", () => {
  const nows = [
    "2026-12-16T00:00:00.000Z", // 07:00 WIB
    "2026-12-16T08:30:00.000Z", // 15:30 WIB
    "2026-12-16T01:03:00.000Z", // 08:03 WIB (09:00 berada di jendela toleransi)
    "2026-12-16T10:59:00.000Z", // 17:59 WIB
    "2026-12-16T16:59:00.000Z", // 23:59 WIB
    "2026-12-16T17:00:00.000Z"  // 00:00 WIB hari berikutnya
  ].map((iso) => new Date(iso));
  const candidateTimes = ["06:00", ...frontendSlots, "09:30", "19:00"];
  let toleranceCases = 0;
  for (const now of nows) {
    for (let offset = -1; offset <= backend.BOOKING_MAX_DAYS_AHEAD + 1; offset += 1) {
      const dateKey = frontend.toDateKey(frontend.addDays(frontend.startOfDay(now), offset));
      for (const time of candidateTimes) {
        const scheduledAt = new Date(`${dateKey}T${time}:00+07:00`);
        const frontendOk = frontend.isSlotAvailable(dateKey, time, now);
        const backendOk = backend.validateBookingSchedule(scheduledAt, now) === null;
        const label = `now=${now.toISOString()} jadwal=${dateKey} ${time} WIB`;
        if (frontendOk) assert.equal(backendOk, true, `frontend menawarkan jadwal yang ditolak backend: ${label}`);
        if (backendOk && !frontendOk) {
          const minutesAhead = (scheduledAt.getTime() - now.getTime()) / 60000;
          assert.ok(
            minutesAhead >= backend.BOOKING_MIN_LEAD_MINUTES - CLOCK_TOLERANCE_MINUTES && minutesAhead < backend.BOOKING_MIN_LEAD_MINUTES,
            `backend menerima jadwal di luar toleransi jam: ${label}`
          );
          toleranceCases += 1;
        }
      }
    }
  }
  assert.ok(toleranceCases > 0, "kasus toleransi jam harus ikut teruji");
});

test("frontend membentuk jadwal dalam WIB, bukan zona waktu perangkat", () => {
  assert.equal(frontend.combineSchedule("2026-12-17", "07:00").toISOString(), "2026-12-17T00:00:00.000Z");
  assert.equal(frontend.toDateKey(new Date("2026-12-16T17:00:00.000Z")), "2026-12-17");
  assert.equal(frontend.combineSchedule("2026-02-30", "07:00"), null);
});
