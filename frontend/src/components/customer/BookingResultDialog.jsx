import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { formatCurrency, formatDate } from "../../services/api";
import { useModalBehavior } from "../../hooks/useModalBehavior";
import { Icon } from "../Icons";
import { Button } from "../UI";

import { formatDistanceKm } from "../../utils/geography";

/** Pop up pemberitahuan setelah customer menekan tombol pesan. */
export default function BookingResultDialog({ result, onClose }) {
  const navigate = useNavigate();
  const primaryRef = useRef(null);
  useModalBehavior(onClose);
  useEffect(() => { primaryRef.current?.focus(); }, []);

  const { booking, message, matchingStatus } = result;
  const warning = matchingStatus === "FAILED" || matchingStatus === "NO_MATCH";
  const title = warning ? "Pesanan tersimpan" : "Pesanan berhasil dibuat!";

  const goToBookings = () => {
    onClose();
    navigate("/customer/bookings?filter=PAYMENT");
  };

  return (
    <div className="modal-backdrop customer-sheet-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card customer-sheet booking-result" role="dialog" aria-modal="true" aria-labelledby="booking-result-title" aria-describedby="booking-result-message">
        <div className={`booking-result-icon ${warning ? "warning" : "success"}`} aria-hidden="true">
          <Icon name={warning ? "clock" : "check"} size={30} strokeWidth={2.4} />
        </div>
        <h2 id="booking-result-title">{title}</h2>
        <p id="booking-result-message">{message}</p>

        {booking && <dl className="booking-result-summary">
          <div><dt>Kode Pesanan</dt><dd>{booking.code || `#${String(booking.id || "").slice(0, 8).toUpperCase()}`}</dd></div>
          <div><dt>Layanan</dt><dd>{booking.service?.title || "-"}</dd></div>
          <div><dt>Jadwal</dt><dd>{formatDate(booking.scheduledAt, true)}</dd></div>
          <div><dt>Estimasi jarak</dt><dd>{formatDistanceKm(booking.estimatedDistanceKm ?? booking.transportationDistance)}</dd></div>
          <div><dt>Total</dt><dd className="booking-result-total">{formatCurrency(booking.totalPrice)}</dd></div>
        </dl>}

        <div className="booking-result-next">
          <strong>Langkah selanjutnya</strong>
          <ol>
            <li>Bayar sesuai total pesanan melalui QRIS atau transfer.</li>
            <li>Unggah foto bukti pembayaran di menu <b>Pesanan Saya</b>.</li>
            <li>Tunggu notifikasi saat Mitra menerima pesanan Anda.</li>
          </ol>
        </div>

        <div className="booking-result-actions">
          <Button ref={primaryRef} onClick={goToBookings}>Unggah Bukti Pembayaran</Button>
          <Button variant="secondary" onClick={onClose}>Kembali ke Beranda</Button>
        </div>
      </section>
    </div>
  );
}
