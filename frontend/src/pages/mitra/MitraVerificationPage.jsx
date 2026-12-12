import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, ConfirmDialog, Loading, StatusBadge, useFeedback } from "../../components/UI";
import { api, formatDate } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Icon } from "../../components/Icons";

const documentTypeLabels = {
  IDENTITY: "Dokumen identitas",
  BUSINESS: "Bukti usaha",
  CERTIFICATE: "Sertifikat atau kompetensi",
  PORTFOLIO: "Portofolio",
  OTHER: "Dokumen pendukung lainnya"
};
const statusMessages = {
  PENDING: "Dokumen dan informasi pendaftaran Anda sedang diperiksa oleh Admin.",
  APPROVED: "Selamat! Pendaftaran Anda telah disetujui. Dashboard Mitra sekarang dapat digunakan.",
  REJECTED: "Pendaftaran belum dapat disetujui."
};
const verificationStatusLabels = { PENDING: "Menunggu pemeriksaan", APPROVED: "Disetujui", REJECTED: "Perlu perbaikan" };

export default function MitraVerificationPage() {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [resubmitting, setResubmitting] = useState(false);
  const [documentType, setDocumentType] = useState("IDENTITY");
  const [selectedFile, setSelectedFile] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async () => {
    const result = await api("/mitra/verification");
    setVerification(result.verification);
  };
  useEffect(() => {
    load().catch((err) => error(err.message)).finally(() => setLoading(false));
  }, []);

  const profileFields = useMemo(() => verification ? [
    ["Nama pemilik", verification.user.name],
    ["Nama usaha", verification.businessName],
    ["Deskripsi usaha", verification.description],
    ["Nomor telepon", verification.phone],
    ["Kota / domisili", verification.city],
    ["Area layanan", verification.serviceArea]
  ] : [], [verification]);
  const completeCount = profileFields.filter(([, value]) => Boolean(value?.trim?.() || value)).length;
  const canEditDocuments = verification && ["PENDING", "REJECTED"].includes(verification.status);

  const upload = async (event) => {
    event.preventDefault();
    if (!selectedFile) return;
    const formElement = event.currentTarget;
    if (selectedFile.size > 10 * 1024 * 1024) {
      error("Ukuran dokumen maksimal 10 MB.");
      return;
    }
    setUploading(true);
    clearFeedback();
    const body = new FormData();
    body.append("documentType", documentType);
    body.append("file", selectedFile);
    try {
      const result = await api("/mitra/verification/documents", { method: "POST", body });
      setSelectedFile(null);
      formElement.reset();
      success(result.message);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setUploading(false);
    }
  };

  const removeDocument = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    clearFeedback();
    try {
      const result = await api(`/mitra/verification/documents/${deleteTarget.id}`, { method: "DELETE" });
      setDeleteTarget(null);
      success(result.message);
      await load();
    } catch (err) {
      error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const resubmit = async () => {
    setResubmitting(true);
    clearFeedback();
    try {
      const result = await api("/mitra/verification/resubmit", { method: "POST", body: {} });
      await refreshUser();
      await load();
      success(result.message);
    } catch (err) {
      error(err.message);
    } finally {
      setResubmitting(false);
    }
  };

  const continueToDashboard = async () => {
    try {
      const user = await refreshUser();
      if (user.status === "ACTIVE" && user.mitraProfile?.verificationStatus === "APPROVED") {
        navigate("/mitra", { replace: true });
      } else {
        error("Status verifikasi belum aktif. Muat ulang halaman beberapa saat lagi.");
      }
    } catch (err) {
      error(err.message);
    }
  };

  if (loading) return <div className="verification-page"><Loading label="Memuat status verifikasi..." /></div>;
  if (!verification) return <main className="verification-page"><Alert type={feedback?.type}>{feedback?.message || "Data verifikasi tidak tersedia."}</Alert><Link to="/profile">Buka profil saya</Link></main>;

  return (
    <main className="verification-page">
      <header className="verification-heading">
        <div><div className="eyebrow">VERIFIKASI MITRA</div><h1>Status pendaftaran</h1><p>Periksa kelengkapan profil dan dokumen usaha Anda.</p></div>
        <StatusBadge status={verification.status} label={verificationStatusLabels[verification.status]} />
      </header>
      <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
      <section className={`verification-status-panel ${verification.status.toLowerCase()}`} aria-live="polite">
        <h2>{verification.status === "APPROVED" ? "Pendaftaran disetujui" : verification.status === "REJECTED" ? "Pendaftaran perlu diperbaiki" : "Pendaftaran sedang ditinjau"}</h2>
        <p>{statusMessages[verification.status]}</p>
        {verification.status === "APPROVED" && <Button onClick={continueToDashboard}>Buka Dashboard Mitra</Button>}
      </section>

      <div className="verification-grid">
        <section className="panel verification-panel">
          <div className="verification-section-heading"><div><h2>Informasi Mitra</h2><p>{verification.businessName}</p></div><Link className="button button-secondary button-small" to="/profile">Perbaiki Profil</Link></div>
          <div className="verification-profile-progress"><strong>{completeCount}/{profileFields.length} informasi terisi</strong><span>Informasi profil membantu Admin meninjau pendaftaran.</span></div>
          <dl className="verification-profile-list">{profileFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Belum diisi"}</dd></div>)}</dl>
          <p className="verification-date">Terdaftar {formatDate(verification.submittedAt, true)}</p>
        </section>

        <section className="panel verification-panel">
          <div className="verification-section-heading"><div><h2>Dokumen pendaftaran</h2><p>Hingga 10 file · PDF, JPG, PNG, atau WEBP · Maks. 10 MB/file</p></div><strong>{verification.documents.length}/10</strong></div>
          {verification.documents.length ? <ul className="verification-document-list">
            {verification.documents.map((document) => <li key={document.id}>
              <span className="verification-document-icon"><Icon name="file" size={18} /></span>
              <span className="verification-document-copy"><strong>{documentTypeLabels[document.documentType] || document.documentType}</strong><small>{document.originalName} · {(document.size / 1024 / 1024).toFixed(2)} MB · {formatDate(document.createdAt)}</small></span>
              <a className="button button-secondary button-small" href={document.url} target="_blank" rel="noreferrer">Buka</a>
              {canEditDocuments && <Button variant="danger-outline" size="small" onClick={() => setDeleteTarget(document)} disabled={uploading || deleting}>Hapus</Button>}
            </li>)}
          </ul> : <p className="verification-empty-documents">Belum ada dokumen. Dokumen pendukung bersifat opsional sampai Admin meminta kelengkapan tertentu.</p>}
          {canEditDocuments && <form className="verification-upload-form" onSubmit={upload}>
            <label className="field-label">Jenis dokumen<select value={documentType} onChange={(event) => setDocumentType(event.target.value)}>{Object.entries(documentTypeLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label>
            <label className="field-label">Pilih file<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp" onChange={(event) => setSelectedFile(event.target.files?.[0] || null)} disabled={uploading || verification.documents.length >= 10} /></label>
            {selectedFile && <p className="selected-file-name">{selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(2)} MB</p>}
            <Button type="submit" disabled={!selectedFile || uploading || verification.documents.length >= 10} loading={uploading} loadingLabel="Mengunggah dokumen...">Unggah Dokumen</Button>
          </form>}
        </section>
      </div>

      {verification.rejectionReason && <section className="panel verification-rejection">
        <h2>Keputusan Admin sebelumnya</h2>
        {verification.rejectionReason && <p className="rejection-reason">{verification.rejectionReason}</p>}
        {verification.missingRequirements?.length > 0 && <><h3>Informasi atau dokumen yang perlu diperbaiki</h3><ul>{verification.missingRequirements.map((item) => <li key={item}>{item}</li>)}</ul></>}
        {verification.status === "REJECTED" && <div className="verification-rejection-actions"><Link className="button button-secondary" to="/profile">Perbaiki Pendaftaran</Link><Button onClick={resubmit} disabled={resubmitting || uploading} loading={resubmitting} loadingLabel="Mengajukan ulang...">Ajukan Ulang Verifikasi</Button></div>}
      </section>}

      {verification.history.length > 0 && <section className="panel verification-history">
        <h2>Riwayat verifikasi</h2>
        <ol>{verification.history.map((item, index) => <li key={`${item.createdAt}-${index}`}><StatusBadge status={item.status} label={verificationStatusLabels[item.status]} /><time>{formatDate(item.createdAt, true)}</time>{item.rejectionReason && <p>{item.rejectionReason}</p>}</li>)}</ol>
      </section>}
      <footer className="verification-footer">{verification.status === "APPROVED" && <Link to="/help">Pusat Bantuan</Link>}<Link to="/profile">Profil Saya</Link></footer>
      {deleteTarget && <ConfirmDialog
        title="Hapus dokumen?"
        description={`File “${deleteTarget.originalName}” akan dihapus dari pendaftaran.`}
        confirmLabel="Hapus Dokumen"
        danger
        busy={deleting}
        errorMessage={feedback?.type === "error" ? feedback.message : null}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={removeDocument}
      />}
    </main>
  );
}
