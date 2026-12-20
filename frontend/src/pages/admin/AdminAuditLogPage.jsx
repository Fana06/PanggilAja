import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../services/api";
import { Alert, Button, Loading, PageHeading, useFeedback } from "../../components/UI";

const actionLabels = {
  BOOKING_CREATED: "Pesanan dibuat",
  BOOKING_ACCEPTED: "Pesanan diterima Mitra",
  BOOKING_OFFERED: "Penawaran dikirim Admin",
  BOOKING_IN_PROGRESS: "Pekerjaan dimulai",
  BOOKING_CHECKLIST_UPDATED: "Checklist pekerjaan diperbarui",
  BOOKING_ONSITE_VERIFIED: "Ukuran & add-on dicek di lokasi",
  BOOKING_AWAITING_CONFIRMATION: "Penyelesaian diajukan",
  BOOKING_COMPLETED: "Pesanan selesai",
  PAYMENT_PROOF_UPLOADED: "Bukti bayar diunggah",
  PAYMENT_VERIFIED: "Pembayaran diverifikasi",
  PAYMENT_REJECTED: "Pembayaran ditolak",
  CLAIM_CREATED: "Klaim diajukan",
  CLAIM_RESOLVED: "Klaim diselesaikan",
  CLAIM_APPEAL: "Klaim banding",
  CLAIM_CANCELLED: "Klaim dibatalkan",
  REVIEW_CREATED: "Ulasan Customer → Mitra",
  CUSTOMER_REVIEW_CREATED: "Penilaian Mitra → Customer",
  WITHDRAWAL_REQUESTED: "Pencairan diajukan",
  WITHDRAWAL_PAID: "Pencairan dibayar",
  WITHDRAWAL_REJECTED: "Pencairan ditolak",
  PAYOUT_ACCOUNT_UPDATED: "Rekening pencairan diubah",
  MITRA_APPROVED: "Mitra disetujui",
  MITRA_REJECTED: "Mitra ditolak",
  MITRA_SCHEDULE_UPDATED: "Jadwal kerja Mitra diubah",
  USER_ACTIVE: "Akun diaktifkan",
  USER_SUSPENDED: "Akun ditangguhkan",
  SERVICE_CREATED: "Layanan dibuat",
  SERVICE_UPDATED: "Layanan diubah",
  SERVICE_ARCHIVED: "Layanan diarsipkan",
  SERVICE_DELETED: "Layanan dihapus",
  CATEGORY_CREATED: "Kategori dibuat",
  CATEGORY_UPDATED: "Kategori diubah",
  CATEGORY_DELETED: "Kategori dihapus",
  ADDON_CREATED: "Add-on dibuat",
  ADDON_UPDATED: "Add-on diubah",
  ADDON_DELETED: "Add-on dihapus",
  PROTECTION_POLICY_UPDATED: "Kebijakan Dana Proteksi diubah",
  PROTECTION_ADJUSTMENT: "Penyesuaian Dana Proteksi",
  PROTECTION_COMPENSATION: "Kompensasi Dana Proteksi"
};

const entityLabels = {
  Booking: "Pesanan",
  PaymentProof: "Pembayaran",
  Claim: "Klaim",
  Review: "Ulasan",
  CustomerReview: "Penilaian Customer",
  MitraWithdrawal: "Pencairan",
  MitraPayoutAccount: "Rekening Mitra",
  MitraProfile: "Profil Mitra",
  User: "Pengguna",
  Service: "Layanan",
  ServiceCategory: "Kategori Layanan",
  ServiceAddon: "Add-on",
  ProtectionFundPolicy: "Kebijakan Proteksi",
  ProtectionFundLedger: "Ledger Dana Proteksi"
};

const actionLabel = (action) => actionLabels[action] || action;
const entityLabel = (type) => entityLabels[type] || type;
const formatTimestamp = (value) => new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Jakarta"
}).format(new Date(value));

const filterKeys = ["q", "action", "entityType", "from", "to"];

export default function AdminAuditLogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const applied = Object.fromEntries(filterKeys.map((key) => [key, searchParams.get(key) || ""]));
  const page = Math.max(1, Number(searchParams.get("page")) || 1);
  const [draft, setDraft] = useState(applied);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const { feedback, error, clearFeedback } = useFeedback();
  const queryString = searchParams.toString();

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    api(`/admin/audit-logs?${queryString}`)
      .then((result) => { if (!cancelled) { setData(result); clearFeedback(); } })
      .catch((err) => { if (!cancelled) { setLoadError(true); error(err.message); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [queryString, reloadKey]);

  useEffect(() => { setDraft(applied); }, [queryString]);

  const applyFilters = (next) => {
    const params = new URLSearchParams();
    for (const key of filterKeys) if (next[key]) params.set(key, next[key]);
    setSearchParams(params);
  };
  const goToPage = (nextPage) => {
    const params = new URLSearchParams(searchParams);
    if (nextPage > 1) params.set("page", String(nextPage)); else params.delete("page");
    setSearchParams(params);
  };
  const hasFilters = filterKeys.some((key) => applied[key]);
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return <>
    <PageHeading eyebrow="KEAMANAN" title="Log audit" description="Jejak aktivitas penting di platform: siapa melakukan apa, terhadap data apa, dan kapan. Log hanya dapat dibaca dan tidak dapat diubah." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <section className="panel">
      <form className="audit-filters" onSubmit={(event) => { event.preventDefault(); applyFilters(draft); }}>
        <label className="field-label audit-filter-search">Cari
          <input type="search" placeholder="Nama/email pelaku, ID data, atau detail..." value={draft.q} maxLength={100} onChange={(e) => setDraft({ ...draft, q: e.target.value })} />
        </label>
        <label className="field-label">Aksi
          <select value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })}>
            <option value="">Semua aksi</option>
            {(data?.filters.actions || []).map((action) => <option key={action} value={action}>{actionLabel(action)}</option>)}
          </select>
        </label>
        <label className="field-label">Jenis data
          <select value={draft.entityType} onChange={(e) => setDraft({ ...draft, entityType: e.target.value })}>
            <option value="">Semua jenis</option>
            {(data?.filters.entityTypes || []).map((type) => <option key={type} value={type}>{entityLabel(type)}</option>)}
          </select>
        </label>
        <label className="field-label">Dari tanggal
          <input type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
        </label>
        <label className="field-label">Sampai tanggal
          <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
        </label>
        <div className="audit-filter-actions">
          <Button type="submit" disabled={loading}>Terapkan</Button>
          {hasFilters && <Button type="button" variant="secondary" onClick={() => applyFilters({})}>Reset</Button>}
        </div>
      </form>

      {loading && !data ? <Loading /> : loadError && !data ? <div className="empty-state"><h3>Log audit tidak dapat dimuat</h3><p>Periksa koneksi atau filter, lalu coba lagi.</p><Button onClick={() => setReloadKey((key) => key + 1)}>Coba Lagi</Button></div>
        : data.logs.length === 0 ? <div className="empty-state"><div className="empty-icon">▤</div><h3>Tidak ada aktivitas</h3><p>{hasFilters ? "Tidak ada log yang cocok dengan filter ini." : "Aktivitas akan tercatat di sini."}</p></div>
          : <>
            <div className="table-wrap" aria-busy={loading}>
              <table className="audit-table">
                <thead><tr><th>Waktu (WIB)</th><th>Pelaku</th><th>Aksi</th><th>Data</th><th>Detail</th></tr></thead>
                <tbody>{data.logs.map((log) => <tr key={log.id}>
                  <td data-label="Waktu"><span className="audit-time">{formatTimestamp(log.createdAt)}</span></td>
                  <td data-label="Pelaku">{log.actor
                    ? <div className="table-primary"><strong>{log.actor.name}</strong><small>{log.actor.email} · {log.actor.role}</small></div>
                    : <span className="muted">Sistem / akun dihapus</span>}</td>
                  <td data-label="Aksi"><span className="role-pill" title={log.action}>{actionLabel(log.action)}</span></td>
                  <td data-label="Data"><div className="table-primary"><strong>{entityLabel(log.entityType)}</strong>{log.entityId && <small className="audit-id" title={log.entityId}>{log.entityId}</small>}</div></td>
                  <td data-label="Detail">{log.details || <span className="muted">—</span>}</td>
                </tr>)}</tbody>
              </table>
            </div>
            <div className="wallet-pagination">
              <span>Menampilkan {(page - 1) * data.pageSize + 1}–{Math.min(page * data.pageSize, data.total)} dari {data.total}</span>
              <div>
                <button type="button" className="button button-secondary button-small" disabled={loading || page <= 1} onClick={() => goToPage(page - 1)}>Sebelumnya</button>
                <span>Halaman {page} dari {totalPages}</span>
                <button type="button" className="button button-secondary button-small" disabled={loading || page >= totalPages} onClick={() => goToPage(page + 1)}>Berikutnya</button>
              </div>
            </div>
          </>}
    </section>
  </>;
}
