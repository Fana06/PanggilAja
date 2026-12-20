import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, ConfirmDialog, Loading, StatusBadge, useFeedback } from "../../components/UI";
import { api, formatDate } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { Icon } from "../../components/Icons";
import {
  MAX_VERIFICATION_DOCUMENT_SIZE,
  MITRA_BUSINESS_TYPE_LABELS,
  REQUIRED_VERIFICATION_DOCUMENTS,
  VERIFICATION_DOCUMENT_ACCEPT,
  currentVerificationDocuments
} from "../../utils/mitraRequirements";

const documentTypeLabels = {
  IDENTITY: "Dokumen identitas",
  BUSINESS: "Bukti usaha",
  CERTIFICATE: "Sertifikat atau kompetensi",
  PORTFOLIO: "Portofolio",
  OTHER: "Dokumen pendukung lainnya"
};
const acceptedExtensions = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp"]);
const statusMessages = {
  PENDING: "Admin hanya dapat menyelesaikan verifikasi setelah kelima dokumen wajib diunggah.",
  APPROVED: "Selamat! Pendaftaran Anda telah disetujui. Dashboard Mitra sekarang dapat digunakan.",
  REJECTED: "Pendaftaran belum dapat disetujui. Periksa catatan Admin, lengkapi dokumen wajib, lalu ajukan ulang."
};
const verificationStatusLabels = { PENDING: "Menunggu pemeriksaan", APPROVED: "Disetujui", REJECTED: "Perlu perbaikan" };

export default function MitraVerificationPage() {
  const { refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [verification, setVerification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploadingType, setUploadingType] = useState(null);
  const [resubmitting, setResubmitting] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const { feedback, success, error, clearFeedback } = useFeedback();
  const fileInputRefs = useRef({});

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
    ["Jenis usaha", MITRA_BUSINESS_TYPE_LABELS[verification.businessType] || "Belum ditentukan"],
    ["Deskripsi usaha", verification.description],
    ["Nomor telepon", verification.phone],
    ["Kota / domisili", verification.city],
    ["Area layanan", verification.serviceArea]
  ] : [], [verification]);
  const completeCount = profileFields.filter(([, value]) => Boolean(value?.trim?.() || value)).length;
  const documentsByType = useMemo(() => currentVerificationDocuments(verification?.documents), [verification?.documents]);
  const completeDocumentCount = REQUIRED_VERIFICATION_DOCUMENTS.filter(({ type }) => documentsByType.has(type)).length;
  const missingDocuments = REQUIRED_VERIFICATION_DOCUMENTS.filter(({ type }) => !documentsByType.has(type));
  const legacyDocuments = (verification?.documents || []).filter(({ documentType }) => !REQUIRED_VERIFICATION_DOCUMENTS.some((required) => required.type === documentType));
  const canEditDocuments = verification
    && ["PENDING", "REJECTED"].includes(verification.status)
    && ["PENDING", "REJECTED"].includes(verification.userStatus);
  const uploading = uploadingType !== null;

  const selectFile = (type, event) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
    if (!acceptedExtensions.has(extension)) {
      setSelectedFiles((current) => ({ ...current, [type]: null }));
      error("Format tidak didukung. Pilih PDF, JPG, JPEG, PNG, atau WEBP.");
      return;
    }
    if (file.size > MAX_VERIFICATION_DOCUMENT_SIZE) {
      setSelectedFiles((current) => ({ ...current, [type]: null }));
      error("Ukuran file maksimal 5 MB per dokumen.");
      return;
    }
    clearFeedback();
    setSelectedFiles((current) => ({ ...current, [type]: file }));
  };

  const uploadDocument = async (type) => {
    const selectedFile = selectedFiles[type];
    if (!selectedFile) {
      error("Pilih file dokumen sebelum mengunggah.");
      return;
    }
    setUploadingType(type);
    clearFeedback();
    const body = new FormData();
    body.append("documentType", type);
    body.append("file", selectedFile);
    try {
      const result = await api("/mitra/verification/documents", { method: "POST", body });
      setSelectedFiles((current) => ({ ...current, [type]: null }));
      try {
        await load();
        success(result.message);
      } catch (refreshError) {
        error(`Dokumen berhasil diunggah, tetapi daftar belum dapat diperbarui. ${refreshError.message}`);
      }
    } catch (err) {
      error(err.message);
    } finally {
      setUploadingType(null);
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
        <div><div className="eyebrow">VERIFIKASI MITRA</div><h1>Status pendaftaran</h1><p>Jenis usaha: <strong>{MITRA_BUSINESS_TYPE_LABELS[verification.businessType] || "Belum ditentukan"}</strong>. Lengkapi informasi usaha dan lima dokumen wajib agar Admin dapat menyetujui pendaftaran Anda.</p></div>
        <div className="form-actions" style={{ alignItems: "center" }}>
          <StatusBadge status={verification.status} context="verification" label={verificationStatusLabels[verification.status]} />
          <Button variant="danger-outline" size="small" onClick={() => setLogoutConfirmOpen(true)} disabled={loggingOut}>Keluar</Button>
        </div>
      </header>
      <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
      <section className={`verification-status-panel ${verification.status.toLowerCase()}`} aria-live="polite">
        <h2>{verification.status === "APPROVED" ? "Pendaftaran disetujui" : verification.status === "REJECTED" ? "Pendaftaran perlu diperbaiki" : "Pendaftaran sedang ditinjau"}</h2>
        <p>{verification.status === "APPROVED" && completeDocumentCount < REQUIRED_VERIFICATION_DOCUMENTS.length
          ? "Pendaftaran ini telah disetujui sebelum persyaratan dokumen wajib terbaru diterapkan. Dokumen lama tetap dapat diakses di bawah."
          : statusMessages[verification.status]}</p>
        {verification.status === "APPROVED" && <Button onClick={continueToDashboard}>Buka Dashboard Mitra</Button>}
      </section>

      <section className="panel verification-panel verification-full-card">
        <div className="verification-section-heading"><div><h2>Informasi Mitra</h2><p>{verification.businessName}</p></div><Link className="button button-secondary button-small" to="/profile">Perbaiki Profil</Link></div>
        <div className="verification-profile-progress"><strong>{completeCount}/{profileFields.length} informasi terisi</strong><span>Informasi profil membantu Admin meninjau pendaftaran.</span></div>
        <dl className="verification-profile-list">{profileFields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Belum diisi"}</dd></div>)}</dl>
        <p className="verification-date">Terdaftar {formatDate(verification.submittedAt, true)}</p>
      </section>

      <section className="panel verification-required-documents" aria-labelledby="required-documents-heading">
        <div className="verification-section-heading">
          <div><h2 id="required-documents-heading">Dokumen wajib pendaftaran</h2><p>Lima dokumen ini harus lengkap sebelum Admin dapat menyetujui pendaftaran.</p></div>
          <strong>{completeDocumentCount}/{REQUIRED_VERIFICATION_DOCUMENTS.length}</strong>
        </div>
        <div className="required-document-progress">
          <progress max={REQUIRED_VERIFICATION_DOCUMENTS.length} value={completeDocumentCount} aria-label={`${completeDocumentCount} dari ${REQUIRED_VERIFICATION_DOCUMENTS.length} dokumen wajib diunggah`} />
          <strong>{completeDocumentCount}/{REQUIRED_VERIFICATION_DOCUMENTS.length} dokumen wajib lengkap</strong>
          {verification.status !== "APPROVED" && <span>{missingDocuments.length ? `Masih perlu diunggah: ${missingDocuments.map(({ label }) => label).join(", ")}.` : "Semua dokumen wajib sudah tersedia dan berkas dapat ditinjau Admin."}</span>}
        </div>
        <div className="required-document-grid">
          {REQUIRED_VERIFICATION_DOCUMENTS.map((required) => {
            const document = documentsByType.get(required.type);
            const selectedFile = selectedFiles[required.type];
            const isUploading = uploadingType === required.type;
            return <article className={`required-document-card ${document ? "uploaded" : "missing"}`} key={required.type}>
              <div className="required-document-heading">
                <div><h3>{required.label} <span aria-label="Wajib diunggah">*</span></h3><span className={`document-upload-status ${document ? "complete" : "incomplete"}`}>{document ? "Sudah diunggah" : "Belum diunggah"}</span></div>
                <Icon name={document ? "check" : "file"} size={20} />
              </div>
              {document ? <div className="required-document-file">
                <strong>{document.originalName}</strong>
                <small>{(document.size / 1024 / 1024).toFixed(2)} MB · Diunggah {formatDate(document.createdAt)}</small>
                <a href={document.url} target="_blank" rel="noreferrer">Pratinjau dokumen</a>
              </div> : <p className="required-document-file missing-copy">Pilih file untuk melengkapi persyaratan ini.</p>}
              <p className="required-document-format">PDF, JPG/JPEG, PNG, atau WEBP · Maks. 5 MB</p>
              {canEditDocuments && <form className="required-document-form" onSubmit={(event) => { event.preventDefault(); uploadDocument(required.type); }}>
                <input
                  ref={(element) => { fileInputRefs.current[required.type] = element; }}
                  className="visually-hidden-file-input"
                  type="file"
                  accept={VERIFICATION_DOCUMENT_ACCEPT}
                  aria-hidden="true"
                  tabIndex={-1}
                  disabled={uploading || deleting}
                  onChange={(event) => selectFile(required.type, event)}
                />
                <div className="required-document-actions">
                  <Button variant="secondary" type="button" onClick={() => fileInputRefs.current[required.type]?.click()} disabled={uploading || deleting}>
                    {document ? "Ganti dokumen" : "Pilih file"}
                  </Button>
                  {selectedFile && <Button type="submit" loading={isUploading} loadingLabel="Mengunggah...">Unggah</Button>}
                  {document && <Button variant="danger-outline" type="button" size="small" onClick={() => setDeleteTarget(document)} disabled={uploading || deleting}>Hapus</Button>}
                </div>
                {selectedFile && <small className="selected-file-name">Dipilih: {selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(2)} MB</small>}
                {isUploading && <span className="document-uploading-message" role="status">Mengunggah {required.label.toLowerCase()}...</span>}
              </form>}
            </article>;
          })}
        </div>
      </section>

      {legacyDocuments.length > 0 && <section className="panel verification-legacy-documents">
        <div className="verification-section-heading"><div><h2>Dokumen sebelumnya</h2><p>Dokumen lama tetap tersimpan dan tidak dihitung sebagai persyaratan wajib yang baru.</p></div></div>
        <ul className="verification-document-list">
          {legacyDocuments.map((document) => <li key={document.id}>
            <span className="verification-document-icon"><Icon name="file" size={18} /></span>
            <span className="verification-document-copy"><strong>{documentTypeLabels[document.documentType] || document.documentType}</strong><small>{document.originalName} · {(document.size / 1024 / 1024).toFixed(2)} MB · {formatDate(document.createdAt)}</small></span>
            <a className="button button-secondary button-small" href={document.url} target="_blank" rel="noreferrer">Pratinjau</a>
            {canEditDocuments && <Button variant="danger-outline" size="small" onClick={() => setDeleteTarget(document)} disabled={uploading || deleting}>Hapus</Button>}
          </li>)}
        </ul>
      </section>}

      {verification.rejectionReason && <section className="panel verification-rejection">
        <h2>Keputusan Admin sebelumnya</h2>
        {verification.rejectionReason && <p className="rejection-reason">{verification.rejectionReason}</p>}
        {verification.missingRequirements?.length > 0 && <><h3>Informasi atau dokumen yang perlu diperbaiki</h3><ul>{verification.missingRequirements.map((item) => <li key={item}>{item}</li>)}</ul></>}
        {verification.status === "REJECTED" && <>
          <p className="verification-resubmit-hint">{missingDocuments.length ? `Lengkapi dokumen wajib berikut sebelum mengajukan ulang: ${missingDocuments.map(({ label }) => label).join(", ")}.` : "Semua dokumen wajib lengkap. Anda dapat mengajukan ulang untuk ditinjau Admin."}</p>
          <div className="verification-rejection-actions"><Link className="button button-secondary" to="/profile">Perbaiki Profil</Link><Button onClick={resubmit} disabled={resubmitting || uploading || missingDocuments.length > 0} loading={resubmitting} loadingLabel="Mengajukan ulang...">Ajukan Ulang Verifikasi</Button></div>
        </>}
      </section>}

      {verification.history.length > 0 && <section className="panel verification-history">
        <h2>Riwayat verifikasi</h2>
        <ol>{verification.history.map((item, index) => <li key={`${item.createdAt}-${index}`}><StatusBadge status={item.status} label={verificationStatusLabels[item.status]} /><time>{formatDate(item.createdAt, true)}</time>{item.rejectionReason && <p>{item.rejectionReason}</p>}</li>)}</ol>
      </section>}
      <footer className="verification-footer">{verification.status === "APPROVED" && <Link to="/help">Pusat Bantuan</Link>}<Link to="/profile">Profil Saya</Link><button type="button" className="text-link" onClick={() => setLogoutConfirmOpen(true)}>Keluar dari Akun</button></footer>
      {logoutConfirmOpen && <ConfirmDialog
        title="Keluar dari akun?"
        description="Apakah Anda yakin ingin mengakhiri sesi PanggilAja?"
        confirmLabel="Ya, Keluar"
        danger
        busy={loggingOut}
        onCancel={() => setLogoutConfirmOpen(false)}
        onConfirm={async () => {
          setLoggingOut(true);
          try { await logout(); navigate("/login", { replace: true }); }
          catch (err) { error(err.message); setLogoutConfirmOpen(false); }
          finally { setLoggingOut(false); }
        }}
      />}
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
