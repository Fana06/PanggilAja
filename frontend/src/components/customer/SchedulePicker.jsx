import { useEffect, useMemo, useState } from "react";
import {
  addDays,
  BOOKING_MIN_LEAD_MINUTES,
  BOOKING_TIMEZONE,
  BOOKING_TIMEZONE_LABEL,
  dayHasAvailableSlot,
  dayOfMonth,
  formatScheduleLabel,
  isSlotAvailable,
  latestBookingDate,
  QUICK_DATE_COUNT,
  startOfDay,
  TIME_SLOT_GROUPS,
  toDateKey
} from "../../utils/bookingSchedule";

const weekdayFormat = new Intl.DateTimeFormat("id-ID", { weekday: "short", timeZone: BOOKING_TIMEZONE });
const monthFormat = new Intl.DateTimeFormat("id-ID", { month: "short", timeZone: BOOKING_TIMEZONE });

/**
 * Pemilih jadwal: pilih tanggal (chip 14 hari ke depan atau kalender) lalu pilih jam.
 * Tanggal kemarin dan jam yang kurang dari 1 jam dari sekarang tidak bisa dipilih.
 */
export default function SchedulePicker({ date, time, onChange, error, disabled = false }) {
  const [now, setNow] = useState(() => new Date());

  // Perbarui setiap menit agar jam yang sudah lewat langsung nonaktif.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  const today = startOfDay(now);
  const todayKey = toDateKey(today);
  const days = useMemo(() => Array.from({ length: QUICK_DATE_COUNT }, (_, index) => {
    const value = addDays(today, index);
    const key = toDateKey(value);
    return {
      key,
      top: index === 0 ? "Hari ini" : index === 1 ? "Besok" : weekdayFormat.format(value),
      day: dayOfMonth(value),
      month: monthFormat.format(value),
      available: dayHasAvailableSlot(key, now)
    };
  }), [todayKey, now]);

  const minDateKey = dayHasAvailableSlot(todayKey, now) ? todayKey : toDateKey(addDays(today, 1));
  const maxDateKey = toDateKey(latestBookingDate(now));
  const pickedOutsideChips = date && !days.some((day) => day.key === date);

  const selectDate = (key) => {
    // Pertahankan jam yang dipilih bila masih tersedia di tanggal baru.
    onChange({ date: key, time: time && isSlotAvailable(key, time, now) ? time : "" });
  };

  return (
    <div className={`schedule-picker ${error ? "has-error" : ""}`}>
      <div className="schedule-step">
        <div className="schedule-step-title"><span>1</span>Pilih tanggal</div>
        <div className="schedule-date-scroller" role="radiogroup" aria-label="Pilih tanggal layanan">
          {days.map((day) => <button
            type="button"
            role="radio"
            aria-checked={date === day.key}
            key={day.key}
            className={`schedule-date ${date === day.key ? "selected" : ""}`}
            onClick={() => selectDate(day.key)}
            disabled={disabled || !day.available}
            title={day.available ? undefined : "Tidak ada jam tersedia di tanggal ini"}
          >
            <small>{day.top}</small>
            <strong>{day.day}</strong>
            <small>{day.available ? day.month : "Penuh"}</small>
          </button>)}
        </div>
        <label className="schedule-other-date">
          <span>Tanggal lain (maks. 30 hari):</span>
          <input
            type="date"
            value={pickedOutsideChips ? date : ""}
            min={minDateKey}
            max={maxDateKey}
            disabled={disabled}
            onChange={(event) => event.target.value && selectDate(event.target.value)}
            aria-label="Pilih tanggal lain dari kalender"
          />
        </label>
      </div>

      <div className="schedule-step">
        <div className="schedule-step-title"><span>2</span>Pilih jam kedatangan Mitra</div>
        {!date ? <p className="schedule-placeholder">Pilih tanggal terlebih dahulu untuk melihat jam yang tersedia.</p> : <div className="schedule-slot-groups">
          {TIME_SLOT_GROUPS.map((group) => <div className="schedule-slot-group" key={group.label}>
            <small>{group.label}</small>
            <div className="schedule-slots" role="radiogroup" aria-label={`Jam ${group.label.toLowerCase()}`}>
              {group.slots.map((slot) => {
                const available = isSlotAvailable(date, slot, now);
                return <button
                  type="button"
                  role="radio"
                  aria-checked={time === slot}
                  key={slot}
                  className={`schedule-slot ${time === slot ? "selected" : ""}`}
                  disabled={disabled || !available}
                  onClick={() => onChange({ date, time: slot })}
                >{slot.replace(":", ".")}</button>;
              })}
            </div>
          </div>)}
        </div>}
        <small className="schedule-hint">Semua jam dalam {BOOKING_TIMEZONE_LABEL}. Jadwal paling cepat {BOOKING_MIN_LEAD_MINUTES} menit dari sekarang. Jam yang abu-abu sudah tidak bisa dipilih.</small>
      </div>

      {date && time && !error && <div className="schedule-summary" role="status">
        <strong>Jadwal dipilih</strong>
        <span>{formatScheduleLabel(date, time)}</span>
      </div>}
    </div>
  );
}
