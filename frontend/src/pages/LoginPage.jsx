import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Alert } from "../components/UI";
import { BrandMark } from "../components/Icons";

const demoAccounts = [
  { role: "Admin", email: "admin@panggilaja.local", password: "AdminPanggilAja!2026" },
  { role: "Mitra", email: "mitra@panggilaja.local", password: "MitraPanggilAja!2026" },
  { role: "Customer", email: "customer@panggilaja.local", password: "CustomerPanggilAja!2026" }
];

const destination = (user) => user.role === "ADMIN" ? "/admin" : user.role === "MITRA" && user.status === "PENDING" ? "/pending" : user.role === "MITRA" ? "/mitra" : "/customer";

export default function LoginPage() {
  const { login, user, notice, clearNotice } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => { if (user) navigate(destination(user), { replace: true }); }, [user, navigate]);

  const setDemo = (account) => setForm({ email: account.email, password: account.password });
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    clearNotice();
    setSubmitting(true);
    try {
      const loggedInUser = await login(form);
      const next = location.state?.from;
      navigate(next && next !== "/login" ? next : destination(loggedInUser), { replace: true });
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="auth-page">
      <section className="auth-form-area">
        <div className="auth-mobile-brand"><BrandMark /><strong>PanggilAja</strong></div>
        <div className="auth-form-card">
          <div className="auth-heading">
            <div className="eyebrow">SELAMAT DATANG KEMBALI</div>
            <h2>Masuk ke akun Anda</h2>
            <p>Gunakan email dan password yang terdaftar untuk melanjutkan.</p>
          </div>
          <Alert type="success" onClose={clearNotice}>{notice}</Alert>
          <Alert type="error">{error}</Alert>
          <form onSubmit={submit} className="form-stack">
            <label className="field-label">Alamat email
              <input type="email" autoComplete="username" placeholder="nama@email.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </label>
            <label className="field-label">Password
              <div className="password-field">
                <input type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Masukkan password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
                <button type="button" className="show-password" onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Sembunyikan" : "Lihat"}</button>
              </div>
            </label>
            <div className="form-between"><span className="muted-link">Sesi dilindungi dan berakhir otomatis setelah 8 jam.</span><span className="muted-link" title="Hubungi administrator untuk bantuan akun">Butuh bantuan?</span></div>
            <button className="button button-primary button-full" type="submit" disabled={submitting}>{submitting ? "Memeriksa akun..." : "Masuk ke PanggilAja"}<span>→</span></button>
          </form>
          <div className="auth-divider"><span />atau<span /></div>
          <p className="auth-register-line">Belum punya akun? <Link to="/register">Daftar sekarang</Link></p>
          <div className="demo-access">
            <div className="demo-access-heading"><strong>Akses demo prototype</strong><small>Pilih role untuk mengisi kredensial</small></div>
            <div className="demo-buttons">
              {demoAccounts.map((account) => <button type="button" key={account.role} onClick={() => setDemo(account)}>{account.role}<span>↗</span></button>)}
            </div>
            <small className="demo-note">Akun demo hanya untuk pengujian lokal. Jangan gunakan password contoh di lingkungan production.</small>
          </div>
        </div>
        <div className="auth-form-footer"><span>Dengan masuk, Anda menyetujui ketentuan penggunaan prototype.</span><span>Versi 1.0.0</span></div>
      </section>
    </div>
  );
}
