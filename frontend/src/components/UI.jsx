import { useState } from "react";
import { Icon } from "./Icons";

export function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action && <div className="page-heading-action">{action}</div>}
    </div>
  );
}

export function MetricCard({ label, value, note, icon = "activity", accent = "mint" }) {
  return (
    <div className="metric-card">
      <div className={`metric-icon ${accent}`}><Icon name={icon} size={20} /></div>
      <div className="metric-copy">
        <span>{label}</span>
        <strong>{value ?? "—"}</strong>
        {note && <small>{note}</small>}
      </div>
    </div>
  );
}

const statusLabels = {
  ACTIVE: "Aktif", PENDING: "Menunggu mitra", REJECTED: "Ditolak", EXPIRED: "Kedaluwarsa", SUSPENDED: "Ditangguhkan",
  APPROVED: "Disetujui", ACCEPTED: "Diterima", IN_PROGRESS: "Dikerjakan",
  AWAITING_CONFIRMATION: "Menunggu konfirmasi", COMPLETED: "Selesai", CANCELLED: "Dibatalkan",
  VERIFIED: "Terverifikasi", OPEN: "Terbuka", RESOLVED: "Diselesaikan", APPEAL: "Banding",
  PAID: "Dibayar"
};

const contextStatusLabels = {
  account: { PENDING: "Menunggu verifikasi", ACTIVE: "Aktif", REJECTED: "Ditolak", SUSPENDED: "Ditangguhkan" },
  verification: { PENDING: "Menunggu verifikasi", APPROVED: "Disetujui", REJECTED: "Ditolak" },
  payment: { PENDING: "Menunggu verifikasi", VERIFIED: "Terverifikasi", REJECTED: "Ditolak" },
  withdrawal: { PENDING: "Menunggu diproses", PAID: "Dibayar", REJECTED: "Ditolak", CANCELLED: "Dibatalkan" },
  claim: { OPEN: "Menunggu tinjauan", APPEAL: "Banding", RESOLVED: "Diselesaikan", CANCELLED: "Dibatalkan" }
};

export const bookingStatusFilters = [
  { status: "", label: "Semua" },
  { status: "PENDING", label: "Menunggu mitra" },
  { status: "ACCEPTED", label: "Diterima" },
  { status: "IN_PROGRESS", label: "Dikerjakan" },
  { status: "AWAITING_CONFIRMATION", label: "Menunggu konfirmasi" },
  { status: "COMPLETED", label: "Selesai" },
  { status: "REJECTED", label: "Ditolak" },
  { status: "EXPIRED", label: "Kedaluwarsa" },
  { status: "CANCELLED", label: "Dibatalkan" }
];

export function StatusBadge({ status, label, context = "booking" }) {
  const variant = ["ACTIVE", "APPROVED", "ACCEPTED", "COMPLETED", "PAID", "VERIFIED", "RESOLVED"].includes(status)
    ? "success"
    : ["PENDING", "IN_PROGRESS", "AWAITING_CONFIRMATION", "OPEN", "APPEAL"].includes(status)
      ? "warning"
      : ["REJECTED", "SUSPENDED", "CANCELLED"].includes(status) ? "danger" : "neutral";
  const resolvedLabel = label || contextStatusLabels[context]?.[status] || statusLabels[status] || status;
  return (
    <span className={`status-badge ${variant}`}>
      <span className="status-dot" aria-hidden="true" />
      {resolvedLabel}
    </span>
  );
}

export function Button({
  variant = "primary",
  size,
  loading = false,
  loadingLabel = "Memproses...",
  className = "",
  disabled = false,
  type = "button",
  children,
  ...props
}) {
  const variantClass = {
    primary: "button-primary",
    secondary: "button-secondary",
    danger: "button-danger",
    "danger-outline": "button-danger-outline",
    ghost: "button-ghost"
  }[variant];
  const sizeClass = size ? `button-${size}` : "";
  return (
    <button
      {...props}
      type={type}
      className={`button ${variantClass} ${sizeClass} ${className}`.trim()}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
    >
      {loading ? loadingLabel : children}
    </button>
  );
}

export function LogOutIcon() {
  return <Icon name="logout" size={18} />;
}

export function ConfirmDialog({
  title,
  description,
  confirmLabel,
  busyLabel = "Memproses...",
  cancelLabel = "Batal",
  danger = false,
  busy = false,
  errorMessage,
  onConfirm,
  onCancel,
  children
}) {
  return (
    <div className="modal-backdrop">
      <section className="modal-card confirm-dialog" role={danger ? "alertdialog" : "dialog"} aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-description">
        <div className="modal-header">
          <div><h2 id="confirm-dialog-title">{title}</h2><p id="confirm-dialog-description">{description}</p></div>
          <button type="button" className="close-button" aria-label="Tutup dialog" onClick={onCancel} disabled={busy}>×</button>
        </div>
        {errorMessage && <Alert type="error">{errorMessage}</Alert>}
        {children}
        <div className="form-actions">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={busy} loadingLabel={busyLabel}>{confirmLabel}</Button>
        </div>
      </section>
    </div>
  );
}

export function EmptyState({ icon = "store", title, description, action }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={icon} size={21} /></div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Alert({ type = "info", children, onClose }) {
  if (!children) return null;
  return (
    <div className={`alert ${type}`} role={type === "error" ? "alert" : "status"}>
      <span>{children}</span>
      {onClose && <button className="alert-close" onClick={onClose} aria-label="Tutup">×</button>}
    </div>
  );
}

export function useFeedback() {
  const [feedback, setFeedback] = useState(null);
  return {
    feedback,
    clearFeedback: () => setFeedback(null),
    success: (message) => setFeedback({ type: "success", message }),
    error: (message) => setFeedback({ type: "error", message })
  };
}

export function Loading({ label = "Memuat data..." }) {
  return <div className="loading-state"><span className="spinner" />{label}</div>;
}

export function Table({ columns, rows, empty = "Belum ada data." }) {
  if (!rows?.length) return <EmptyState icon="calendar" title="Belum ada data" description={empty} />;
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={row.id || index}>
              {columns.map((column) => <td key={column.key}>{column.render ? column.render(row) : row[column.key]}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
