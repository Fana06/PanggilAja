import { useAuth } from "../context/AuthContext";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, ConfirmDialog } from "../components/UI";
import { BrandMark } from "../components/Icons";

export default function PendingPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [checking, setChecking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [message, setMessage] = useState("");
  const checkStatus = async () => {
    setChecking(true); setMessage("");
    try { const latest = await refreshUser(); if (latest.status === "ACTIVE") navigate("/mitra", { replace: true }); else setMessage("Status masih menunggu verifikasi administrator."); }
    catch (error) { setMessage(`Tidak dapat memeriksa status saat ini. ${error.message}`); }
    finally { setChecking(false); }
  };
  const signOut = async () => {
    setSigningOut(true); setLogoutError("");
    try { await logout(); navigate("/login", { replace: true }); }
    catch (error) { setLogoutError(`Tidak dapat keluar dari akun. ${error.message}`); }
    finally { setSigningOut(false); }
  };
  return (
    <div className="pending-screen">
      <div className="pending-card">
        <div className="pending-brand"><BrandMark /><strong>panggil<span>aja</span></strong></div>
        <div className="pending-icon">◷</div>
        <div className="eyebrow">VERIFIKASI MITRA</div>
        <h1>Pendaftaran sedang ditinjau.</h1>
        <p>Halo {user?.name}, akun mitra <strong>{user?.mitraProfile?.businessName || "Anda"}</strong> berhasil dibuat dan saat ini menunggu pemeriksaan administrator.</p>
        <div className="pending-steps"><div className="done"><span>✓</span><div><strong>Registrasi diterima</strong><small>Data akun berhasil disimpan.</small></div></div><div className="current"><span>2</span><div><strong>Verifikasi administrator</strong><small>Anda akan mendapat notifikasi setelah keputusan dibuat.</small></div></div><div><span>3</span><div><strong>Dashboard mitra aktif</strong><small>Kelola layanan setelah pendaftaran disetujui.</small></div></div></div>
        <div className="pending-buttons"><Button className="button-full" onClick={checkStatus} disabled={checking || signingOut} loading={checking} loadingLabel="Memeriksa status...">Periksa status verifikasi</Button><Button variant="secondary" className="button-full" onClick={() => setConfirmLogout(true)} disabled={checking || signingOut}>Keluar dari akun</Button></div>{message && <p className="pending-message" role="alert">{message}</p>}
        <nav className="pending-account-links" aria-label="Pengaturan akun">
          <Link className="button button-secondary" to="/profile">Kelola Profil</Link>
          <Link className="button button-ghost" to="/help">Pusat Bantuan</Link>
        </nav>
      </div>
      {confirmLogout && <ConfirmDialog
        title="Keluar dari akun?"
        description="Apakah Anda yakin ingin mengakhiri sesi PanggilAja?"
        confirmLabel="Ya, Keluar"
        busyLabel="Keluar..."
        danger
        busy={signingOut}
        errorMessage={logoutError || null}
        onCancel={() => { setConfirmLogout(false); setLogoutError(""); }}
        onConfirm={signOut}
      />}
    </div>
  );
}
