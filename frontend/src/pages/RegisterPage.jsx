import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Alert } from "../components/UI";
import { BrandMark, Icon } from "../components/Icons";
import { CleaningHeroIllustration } from "../components/CleaningIllustrations";
import GoogleAuthButton, { useGoogleAuthProvider } from "../components/GoogleAuthButton";
import PasswordField from "../components/PasswordField";
import {
  DEFAULT_MITRA_BUSINESS_TYPE,
  MITRA_BUSINESS_TYPE_OPTIONS
} from "../utils/mitraRequirements";

export default function RegisterPage() {
  const { register, login, prefillGoogleRegistration } = useAuth();
  const googleProvider = useGoogleAuthProvider();
  const navigate = useNavigate();
  const location = useLocation();
  const prefillState = location.state || {};
  const [role, setRole] = useState("CUSTOMER");
  const [googleVerified, setGoogleVerified] = useState(false);
  const [form, setForm] = useState({
    name: prefillState.prefillName || "",
    email: prefillState.prefillEmail || "",
    password: "",
    passwordConfirm: "",
    businessType: DEFAULT_MITRA_BUSINESS_TYPE,
    phone: "",
    city: ""
  });
  const [feedback, setFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const passwordMismatch = form.passwordConfirm.length > 0 && form.password !== form.passwordConfirm;
  const phoneValid = /^\+?[0-9][0-9\s().-]{5,29}$/.test(form.phone.trim());
  const cityValid = form.city.trim().length >= 2;
  const valid = form.name.trim().length >= 2
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
    && phoneValid
    && cityValid
    && form.password.length >= 8
    && form.password === form.passwordConfirm
    && (role !== "MITRA" || form.businessType === DEFAULT_MITRA_BUSINESS_TYPE);

  const handleGooglePrefill = useCallback(async (credential) => {
    setFeedback(null);
    setSubmitting(true);
    try {
      const result = await prefillGoogleRegistration(credential);
      setGoogleVerified(true);
      setForm((current) => ({
        ...current,
        email: result.email || current.email,
        name: current.name.trim() ? current.name : (result.name || "")
      }));
      setFeedback({
        type: "success",
        message: "Email Google berhasil diverifikasi. Lengkapi data registrasi dan buat password untuk akun PanggilAja Anda."
      });
    } catch (error) {
      setGoogleVerified(false);
      setFeedback({ type: "error", message: error.message });
    } finally {
      setSubmitting(false);
    }
  }, [prefillGoogleRegistration]);

  const clearGoogleEmail = () => {
    setGoogleVerified(false);
    setForm((current) => ({ ...current, email: "" }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!valid) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const result = await register({ ...form, role, useGoogle: googleVerified });
      if (role === "MITRA") {
        try {
          await login({ email: form.email, password: form.password });
        } catch (loginError) {
          setFeedback({
            type: "success",
            message: `${result.message} Sesi otomatis gagal: ${loginError.message} Masuk untuk melengkapi dokumen wajib.`
          });
          return;
        }
        navigate("/mitra/verification", { replace: true });
        return;
      }
      setFeedback({ type: "success", message: result.message });
      setTimeout(() => navigate("/login", { replace: true }), 1500);
    } catch (error) { setFeedback({ type: "error", message: error.message }); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="register-page">
      <header className="register-header">
        <Link className="brand-inline" to="/login">
          <BrandMark size="md" />
          <strong>Panggil<span>Aja</span></strong>
        </Link>
        <span>Sudah punya akun? <Link to="/login">Masuk</Link></span>
      </header>
      <div className="register-layout">
        <section className="register-intro">
          <div className="register-hero-card">
            <div className="register-hero-art">
              <CleaningHeroIllustration />
            </div>
            <span className="superapp-quote-tag">✨ Layanan Kebersihan On-Demand</span>
            <h1>Rumah &amp; kamar bersih,<br /><em>lebih praktis.</em></h1>
            <p>Pesan tenaga kebersihan sesuai kebutuhan atau bergabung sebagai mitra layanan kebersihan terverifikasi.</p>
            <div className="register-benefits">
              <div><span className="benefit-icon"><Icon name="check" size={13} strokeWidth={2.4} /></span> Pilih cakupan pekerjaan yang jelas</div>
              <div><span className="benefit-icon"><Icon name="check" size={13} strokeWidth={2.4} /></span> Bandingkan harga dan durasi sejak awal</div>
              <div><span className="benefit-icon"><Icon name="check" size={13} strokeWidth={2.4} /></span> Pantau pesanan dalam satu aplikasi</div>
            </div>
          </div>
        </section>
        <section className="register-card">
          <div className="auth-heading">
            <div className="eyebrow">BUAT AKUN BARU</div>
            <h2>Daftar PanggilAja</h2>
            <p>
              {googleProvider.googleEnabled
                ? "Pilih tipe akun, gunakan Google atau ketik email manual, lalu buat password dan lengkapi data Anda."
                : "Pilih tipe akun, ketik email Anda, lalu buat password dan lengkapi data pendaftaran."}
            </p>
          </div>
          <Alert type={feedback?.type}>{feedback?.message}</Alert>
          <div className="role-choice">
            <button type="button" className={role === "CUSTOMER" ? "selected" : ""} aria-pressed={role === "CUSTOMER"} onClick={() => setRole("CUSTOMER")}>
              <span className="role-choice-icon" aria-hidden="true"><Icon name="user" size={19} /></span>
              <strong>Customer</strong>
              <small>Memesan layanan kebersihan</small>
            </button>
            <button type="button" className={role === "MITRA" ? "selected" : ""} aria-pressed={role === "MITRA"} onClick={() => setRole("MITRA")}>
              <span className="role-choice-icon" aria-hidden="true"><Icon name="briefcase" size={19} /></span>
              <strong>Mitra</strong>
              <small>Menawarkan layanan kebersihan</small>
            </button>
          </div>
          {googleProvider.googleEnabled && (
            <>
              <div className="google-register-box">
                <GoogleAuthButton
                  provider={googleProvider}
                  mode="signup"
                  onCredential={handleGooglePrefill}
                  onError={(msg) => setFeedback({ type: "error", message: msg })}
                  disabled={submitting}
                />
              </div>
              <div className="auth-divider"><span />lengkapi data akun<span /></div>
            </>
          )}
          <form onSubmit={submit} className="form-stack">
            <label className="field-label">Nama lengkap<input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Nama Anda" required minLength={2} /></label>
            {role === "MITRA" && <>
              <label className="field-label">Jenis usaha<select value={form.businessType} onChange={(e) => update("businessType", e.target.value)} required>
                {MITRA_BUSINESS_TYPE_OPTIONS.map(({ value, label, enabled }) => <option value={value} disabled={!enabled} key={value}>{enabled ? label : `${label} (Coming Soon)`}</option>)}
              </select></label>
              <p className="field-hint">Saat ini PanggilAja menerima mitra jasa kebersihan. Nama usaha dapat dilengkapi setelah masuk ke profil.</p>
            </>}
            <div className="form-grid-two">
              <div className="field-label">
                <div className="inline-email-header">
                  <span>Email</span>
                  {googleVerified && (
                    <span className="google-verified-badge">
                      ✓ Terverifikasi Google · <button type="button" className="text-link-btn" onClick={clearGoogleEmail}>Ganti</button>
                    </span>
                  )}
                </div>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  placeholder="nama@email.com"
                  readOnly={googleVerified}
                  required
                />
              </div>
              <label className="field-label">Nomor HP<input type="tel" value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="08xxxxxxxxxx" required maxLength={30} pattern="\+?[0-9][0-9\s().-]{5,29}" title="Masukkan nomor telepon yang valid." /></label>
            </div>
            <label className="field-label">Kota / domisili<input value={form.city} onChange={(e) => update("city", e.target.value)} placeholder="Contoh: Yogyakarta" required minLength={2} maxLength={80} /></label>
            <div className="field-label">
              <label htmlFor="register-password">Password</label>
              <PasswordField id="register-password" autoComplete="new-password" value={form.password} onChange={(e) => update("password", e.target.value)} placeholder="Minimal 8 karakter" required />
            </div>
            <div className="field-label">
              <label htmlFor="register-password-confirm">Konfirmasi Password</label>
              <PasswordField id="register-password-confirm" autoComplete="new-password" value={form.passwordConfirm} onChange={(e) => update("passwordConfirm", e.target.value)} placeholder="Ulangi password" required aria-invalid={passwordMismatch} aria-describedby={passwordMismatch ? "password-confirm-error" : undefined} />
            </div>
            {passwordMismatch && <p className="field-error" id="password-confirm-error" role="alert">Konfirmasi password tidak cocok.</p>}
            {role === "MITRA" && <div className="inline-note"><span><Icon name="shield" size={16} /></span> Mitra menawarkan layanan kebersihan dan akunnya akan ditinjau admin sebelum digunakan.</div>}
            <button type="submit" className="button button-primary button-full button-pill" disabled={submitting || !valid}><span>{submitting ? "Mendaftarkan..." : "Buat akun"}</span><Icon name="arrowRight" size={17} /></button>
          </form>
        </section>
      </div>
    </div>
  );
}
