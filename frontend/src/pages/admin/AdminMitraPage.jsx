import { useEffect, useState } from "react";
import { api, formatDate } from "../../services/api";
import { Alert, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";
import {
  MITRA_BUSINESS_TYPE_LABELS,
  REQUIRED_VERIFICATION_DOCUMENTS,
  currentVerificationDocuments
} from "../../utils/mitraRequirements";

export default function AdminMitraPage() {
  const [mitras, setMitras] = useState([]);
  const [filter, setFilter] = useState("PENDING");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [decisionDialog, setDecisionDialog] = useState(null);
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    setLoading(true);
    try { const result = await api(`/admin/mitras${filter ? `?status=${filter}` : ""}`); setMitras(result.mitras); }
    catch (err) { error(err.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(); }, [filter]);

  const decide = async () => {
    if (!decisionDialog) return;
    const { mitra, decision, reason } = decisionDialog;
    const missingRequirements = decisionDialog.missingRequirementsText
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    if (decision === "REJECT" && reason.trim().length < 5) {
      error("Tuliskan alasan penolakan minimal 5 karakter.");
      return;
    }
    if (decision === "REJECT" && missingRequirements.length === 0) {
      error("Tambahkan minimal satu informasi atau dokumen yang perlu diperbaiki.");
      return;
    }
    clearFeedback();
    setBusyId(mitra.userId);
    try {
      const result = await api(`/admin/mitras/${mitra.userId}/decision`, { method: "PATCH", body: { decision, reason, missingRequirements } });
      success(result.message);
      setDecisionDialog(null);
      await load();
    } catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };

  return <>
    <PageHeading eyebrow="MANAJEMEN MITRA" title="Verifikasi mitra" description="Periksa profil usaha sebelum mitra dapat mempublikasikan layanan." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <div className="filter-tabs">
      {[{ key: "PENDING", label: "Menunggu" }, { key: "APPROVED", label: "Disetujui" }, { key: "REJECTED", label: "Ditolak" }, { key: "", label: "Semua" }].map((tab) => <button type="button" key={tab.key} aria-pressed={filter === tab.key} className={filter === tab.key ? "active" : ""} onClick={() => setFilter(tab.key)}>{tab.label}</button>)}
    </div>
    {loading ? <Loading /> : mitras.length === 0 ? <div className="panel"><div className="empty-state"><div className="empty-icon">◇</div><h3>Tidak ada pendaftaran</h3><p>Belum ada mitra pada kategori status ini.</p></div></div> : <div className="mitra-review-grid">
      {mitras.map((mitra) => {
        const documentsByType = currentVerificationDocuments(mitra.documents);
        const missingDocuments = REQUIRED_VERIFICATION_DOCUMENTS.filter(({ type }) => !documentsByType.has(type));
        const legacyDocuments = (mitra.documents || []).filter(({ documentType }) => !REQUIRED_VERIFICATION_DOCUMENTS.some(({ type }) => type === documentType));
        return <article className="panel mitra-review-card" key={mitra.id}>
          <div className="mitra-card-top"><div className="avatar avatar-large">{mitra.businessName?.charAt(0)?.toUpperCase() || "M"}</div><StatusBadge status={mitra.verificationStatus} context="verification" /></div>
          <h2>{mitra.businessName}</h2><p className="mitra-owner">Pemilik: {mitra.user?.name}</p>
          <div className="mitra-meta"><span>Email: {mitra.user?.email}</span><span>Area: {mitra.areaLabel || mitra.city || "Lokasi belum diisi"}</span><span>Telepon: {mitra.phone || "Nomor belum diisi"}</span><span>Jenis usaha: {MITRA_BUSINESS_TYPE_LABELS[mitra.businessType] || "Belum ditentukan"}</span><span>Daftar {formatDate(mitra.createdAt)}</span></div>
          {mitra.description && <p className="mitra-description">{mitra.description}</p>}
          {mitra.rejectionReason && <div className="rejection-reason">Keputusan sebelumnya: {mitra.rejectionReason}{mitra.missingRequirements?.length > 0 && <ul>{mitra.missingRequirements.map((item) => <li key={item}>{item}</li>)}</ul>}</div>}
          <section className="verification-documents admin-required-documents">
            <div className="admin-document-heading"><h3>Dokumen wajib</h3><span>{REQUIRED_VERIFICATION_DOCUMENTS.length - missingDocuments.length}/{REQUIRED_VERIFICATION_DOCUMENTS.length} lengkap</span></div>
            <ul>{REQUIRED_VERIFICATION_DOCUMENTS.map((required) => {
              const document = documentsByType.get(required.type);
              return <li className={document ? "uploaded" : "missing"} key={required.type}>
                <span className="admin-document-status">{document ? "Terunggah" : "Belum diunggah"}</span>
                <strong>{required.label}</strong>
                {document ? <>
                  <small>{document.originalName} · {(document.size / 1024 / 1024).toFixed(2)} MB</small>
                  <span className="admin-document-actions">
                    <a href={document.url} target="_blank" rel="noreferrer">Pratinjau</a>
                    <a href={`${document.url}?download=1`}>Unduh</a>
                  </span>
                </> : <small>Dokumen wajib belum tersedia.</small>}
              </li>;
            })}</ul>
            {mitra.verificationStatus === "PENDING" && missingDocuments.length > 0 && <p className="admin-missing-documents" role="status">Belum dapat disetujui. Lengkapi: {missingDocuments.map(({ label }) => label).join(", ")}.</p>}
          </section>
          {legacyDocuments.length > 0 && <section className="verification-documents admin-legacy-documents">
            <h3>Dokumen lama ({legacyDocuments.length})</h3>
            <ul>{legacyDocuments.map((document) => <li key={document.id}>
              <span>{document.documentType} · {document.originalName} · {(document.size / 1024 / 1024).toFixed(2)} MB</span>
              <a href={document.url} target="_blank" rel="noreferrer">Pratinjau</a>
              <a href={`${document.url}?download=1`}>Unduh</a>
            </li>)}</ul>
          </section>}
          {mitra.verificationStatus === "PENDING" && <div className="card-actions">
            <Button onClick={() => setDecisionDialog({ mitra, decision: "APPROVE", reason: "", missingRequirementsText: "" })} disabled={busyId === mitra.userId || missingDocuments.length > 0} title={missingDocuments.length ? "Semua dokumen wajib harus lengkap sebelum menyetujui." : undefined}>Terima Pendaftaran</Button>
            <Button variant="danger-outline" onClick={() => setDecisionDialog({ mitra, decision: "REJECT", reason: "", missingRequirementsText: "" })} disabled={busyId === mitra.userId}>Tolak Pendaftaran</Button>
          </div>}
        </article>;
      })}
    </div>}
    {decisionDialog && <ConfirmDialog
      title={decisionDialog.decision === "APPROVE" ? "Setujui pendaftaran mitra?" : "Tolak pendaftaran mitra?"}
      description={decisionDialog.decision === "APPROVE"
        ? `${decisionDialog.mitra.businessName} akan dapat menerima penugasan pekerjaan kebersihan.`
        : `Alasan penolakan akan dikirim kepada ${decisionDialog.mitra.businessName}.`}
      confirmLabel={decisionDialog.decision === "APPROVE" ? "Setujui mitra" : "Tolak pendaftaran"}
      danger={decisionDialog.decision === "REJECT"}
      busy={busyId === decisionDialog.mitra.userId}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => { setDecisionDialog(null); clearFeedback(); }}
      onConfirm={decide}
    >
      {decisionDialog.decision === "REJECT" && <label className="field-label">Alasan penolakan<textarea rows={3} value={decisionDialog.reason} onChange={(event) => setDecisionDialog({ ...decisionDialog, reason: event.target.value })} placeholder="Jelaskan informasi yang perlu dilengkapi." required minLength={5} /></label>}
      {decisionDialog.decision === "REJECT" && <label className="field-label">Informasi atau dokumen yang perlu diperbaiki <span className="field-optional">(satu item per baris)</span><textarea rows={4} value={decisionDialog.missingRequirementsText} onChange={(event) => setDecisionDialog({ ...decisionDialog, missingRequirementsText: event.target.value })} placeholder={"Satu persyaratan per baris, contoh:\nDokumen identitas belum jelas\nInformasi profil usaha belum lengkap"} required /></label>}
    </ConfirmDialog>}
  </>;
}
