import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Alert } from "../components/UI";
import { BrandMark, Icon } from "../components/Icons";
import { CleaningHeroIllustration } from "../components/CleaningIllustrations";
import GoogleAuthButton, { useGoogleAuthProvider } from "../components/GoogleAuthButton";
import PasswordField from "../components/PasswordField";

// Akun demo hanya tersedia di mode development (npm run dev). Pada build production,
// import.meta.env.DEV bernilai false sehingga kredensial ini tidak ikut ke bundle.
const demoAccounts = import.meta.env.DEV ? [
  { role: "Admin", email: "admin@panggilaja.local", password: "AdminPanggilAja!2026" },
  { role: "Mitra", email: "mitra@panggilaja.local", password: "MitraPanggilAja!2026" },
  { role: "Customer", email: "customer@panggilaja.local", password: "CustomerPanggilAja!2026" }
] : [];

const destination = (user) => user.role === "ADMIN" ? "/admin" : user.role === "MITRA" && (user.status !== "ACTIVE" || user.mitraProfile?.verificationStatus !== "APPROVED") ? "/mitra/verification" : user.role === "MITRA" ? "/mitra" : "/customer";

export default function LoginPage() {
  const { login, loginWithGoogle, user, notice, clearNotice } = useAuth();
  const googleProvider = useGoogleAuthProvider();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [error, setError] = useState("");
  const [unregisteredGoogle, setUnregisteredGoogle] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { if (user) navigate(destination(user), { replace: true }); }, [user, navigate]);

  const setDemo = (account) => setForm({ email: account.email, password: account.password });
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setUnregisteredGoogle(null);
    clearNotice();
    setSubmitting(true);
    try {
      const loggedInUser = await login(form);
      const next = location.state?.from;
      navigate(next && next !== "/login" ? next : destination(loggedInUser), { replace: true });
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  };

  const handleGoogleLogin = useCallback(async (credential) => {
    setError("");
    setUnregisteredGoogle(null);
    clearNotice();
    setSubmitting(true);
    try {
      const loggedInUser = await loginWithGoogle(credential);
      const next = location.state?.from;
      navigate(next && next !== "/login" ? next : destination(loggedInUser), { replace: true });
    } catch (err) {
      if (err?.payload?.code === "GOOGLE_ACCOUNT_NOT_REGISTERED") {
        setUnregisteredGoogle({
          email: err.payload.email || "",
          name: err.payload.name || ""
        });
      }
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }, [clearNotice, location.state?.from, loginWithGoogle, navigate]);

  return (
    <div className="auth-page auth-split-page">
      <section className="auth-visual-panel">
        <div className="auth-visual-inner">
          <div className="auth-visual-brand">
            <span className="auth-visual-logo-badge"><BrandMark size="md" /></span>
            <strong>PanggilAja</strong>
          </div>
          <div className="auth-visual-art">
            <CleaningHeroIllustration />
          </div>
          <div className="auth-visual-copy">
            <span className="superapp-quote-tag">✨ Bersih Praktis On-Demand</span>
            <h1>Kamar kos rapi &amp; wangi, tinggal panggil dari HP.</h1>
            <p>Tarif transparan sejak awal, jadwal fleksibel, dan Mitra kebersihan terverifikasi siap membantu kapan pun dibutuhkan.</p>
            <div className="auth-visual-pills">
              <span><Icon name="check" size={14} strokeWidth={2.4} /> Tarif transparan</span>
              <span><Icon name="shield" size={14} strokeWidth={2.2} /> Mitra terverifikasi</span>
              <span><Icon name="clock" size={14} strokeWidth={2.2} /> Jadwal fleksibel</span>
            </div>
          </div>
        </div>
      </section>
      <section className="auth-form-area">
        <div className="auth-mobile-hero">
          <div className="auth-mobile-brand">
            <span className="auth-mobile-logo-badge"><BrandMark size="md" /></span>
            <div className="auth-brand-copy">
              <strong>PanggilAja</strong>
              <small>Kamar bersih, kuliah makin fokus</small>
            </div>
          </div>
        </div>
        <div className="auth-form-card">
          <div className="auth-heading">
            <div className="eyebrow">SELAMAT DATANG KEMBALI</div>
            <h2>Masuk ke akun Anda</h2>
            <p>
              {googleProvider.googleEnabled
                ? "Gunakan email & password terdaftar atau masuk dengan akun Google Anda."
                : "Gunakan email & password terdaftar Anda untuk mengakses dashboard."}
            </p>
          </div>
          <Alert type="success" onClose={clearNotice}>{notice}</Alert>
          <Alert type="error">{error}</Alert>
          {unregisteredGoogle && (
            <div className="inline-note" role="status">
              <span><Icon name="info" size={16} /></span>
              <div>
                <strong>Email {unregisteredGoogle.email} belum terdaftar.</strong>{" "}
                <Link
                  to="/register"
                  state={{ prefillEmail: unregisteredGoogle.email, prefillName: unregisteredGoogle.name }}
                >
                  Lanjut ke pendaftaran &amp; buat password →
                </Link>
              </div>
            </div>
          )}
          <form onSubmit={submit} className="form-stack">
            <label className="field-label" htmlFor="login-email">Alamat email
              <input id="login-email" type="email" autoComplete="username" placeholder="nama@email.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </label>
            <div className="field-label">
              <label htmlFor="login-password">Password</label>
              <PasswordField id="login-password" autoComplete="current-password" placeholder="Masukkan password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={1} />
            </div>
            <div className="form-between"><span className="muted-link">Sesi dilindungi dan berakhir otomatis setelah 8 jam.</span><Link className="muted-link" to="/support">Butuh bantuan?</Link></div>
            <button className="button button-primary button-full button-pill" type="submit" disabled={submitting}><span>{submitting ? "Memeriksa akun..." : "Masuk ke PanggilAja"}</span><Icon name="arrowRight" size={17} /></button>
          </form>
          {googleProvider.googleEnabled && (
            <>
              <div className="auth-divider"><span />atau<span /></div>
              <GoogleAuthButton provider={googleProvider} mode="signin" onCredential={handleGoogleLogin} onError={setError} disabled={submitting} />
            </>
          )}
          <p className="auth-register-line">Belum punya akun? <Link to="/register">Daftar sekarang</Link></p>
          {demoAccounts.length > 0 && <div className="demo-access">
            <div className="demo-access-heading"><strong>Akses demo pengembangan</strong><small>Pilih role untuk mengisi kredensial</small></div>
            <div className="demo-buttons">
              {demoAccounts.map((account) => <button type="button" key={account.role} onClick={() => setDemo(account)}>{account.role}<span>↗</span></button>)}
            </div>
            <small className="demo-note">Akun demo hanya untuk pengujian lokal. Jangan gunakan password contoh di lingkungan production.</small>
          </div>}
        </div>
        <div className="auth-form-footer"><span>Dengan masuk, Anda menyetujui ketentuan layanan PanggilAja.</span><span>Versi 1.0.0</span></div>
      </section>
    </div>
  );
}
