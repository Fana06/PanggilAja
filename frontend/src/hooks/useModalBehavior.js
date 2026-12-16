import { useEffect, useRef } from "react";

/**
 * Perilaku standar modal customer: kunci scroll halaman dan tutup dengan tombol Escape.
 * `canClose` = false (mis. saat menyimpan) mencegah Escape menutup modal.
 */
export function useModalBehavior(onClose, { canClose = true, lockScroll = true } = {}) {
  const closeRef = useRef(onClose);
  const canCloseRef = useRef(canClose);
  closeRef.current = onClose;
  canCloseRef.current = canClose;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    if (lockScroll) document.body.style.overflow = "hidden";
    const onKeyDown = (event) => {
      if (event.key === "Escape" && canCloseRef.current) {
        event.stopPropagation();
        closeRef.current?.();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (lockScroll) document.body.style.overflow = previousOverflow;
    };
  }, [lockScroll]);
}

export const CUSTOMER_SUMMARY_EVENT = "panggilaja:customer-summary-changed";

export function notifyCustomerSummaryChanged() {
  window.dispatchEvent(new Event(CUSTOMER_SUMMARY_EVENT));
}
