import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Alert } from "../components/UI";
import { BrandMark } from "../components/Icons";
import PasswordField from "../components/PasswordField";

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [role, setRole] = useState("CUSTOMER");
  const [form, setForm] = useState({ name: "", email: "", password: "", passwordConfirm: "", businessName: "", phone: "", city: "" });
  const [feedback, setFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const passwordMismatch = form.passwordConfirm.length > 0 && form.password !== form.passwordConfirm;
  const valid = form.name.trim().length >= 2
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)
    && form.password.length >= 8
    && form.password === form.passwordConfirm
    && (role !== "MITRA" || form.businessName.trim().length >= 2);
  const submit = async (event) => {
    event.preventDefault();
    if (!valid) return;
    setFeedback(null);
    setSubmitting(true);
    try {
      const result = await register({ ...form, role });
      setFeedback({ type: "success", message: result.message });
      setTimeout(() => navigate("/login", { replace: true }), 1500);
    } catch (error) { setFeedback({ type: "error", message: error.message }); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="register-page">
      <header className="register-header"><Link className="brand-inline" to="/login"><BrandMark /><strong>panggil<span>aja</span></strong></Link><span>Sudah punya akun? <Link to="/login">Masuk</Link></span></header>
      <div className="register-layout">
        <section className="register-intro"><div className="eyebrow">MULAI BERSAMA PANGGILAJA</div><h1>Satu akun untuk<br /><em>kebutuhan yang berbeda.</em></h1><p>Daftar sebagai customer untuk memesan layanan, atau sebagai mitra untuk menawarkan keahlian Anda kepada lebih banyak pelanggan.</p><div className="register-benefits"><div><span>✓</span> Proses pemesanan lebih teratur</div><div><span>✓</span> Informasi layanan dan harga lebih jelas</div><div><span>✓</span> Pengelolaan aktivitas dari satu dashboard</div></div></section>
        <section className="register-card">
          <div className="auth-heading"><div className="eyebrow">BUAT AKUN BARU</div><h2>Daftar PanggilAja</h2><p>Pilih tipe akun, lalu lengkapi informasi di bawah.</p></div>
          <Alert type={feedback?.type}>{feedback?.message}</Alert>
          <div className="role-choice">
            <button type="button" className={role === "CUSTOMER" ? "selected" : ""} aria-pressed={role === "CUSTOMER"} onClick={() => setRole("CUSTOMER")}><span aria-hidden="true">♙</span><strong>Customer</strong><small>Mencari dan memesan layanan</small></button>
            <button type="button" className={role === "MITRA" ? "selected" : ""} aria-pressed={role === "MITRA"} onClick={() => setRole("MITRA")}><span aria-hidden="true">⌂</span><strong>Mitra</strong><small>Menawarkan jasa atau layanan</small></button>
          </div>
          <form onSubmit={submit} className="form-stack">
            <label className="field-label">Nama lengkap<input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Nama Anda" required minLength={2} /></label>
            {role === "MITRA" && <label className="field-label">Nama usaha<input value={form.businessName} onChange={(e) => update("businessName", e.target.value)} placeholder="Contoh: Budi Teknik" required /></label>}
            <div className="form-grid-two">
              <label className="field-label">Email<input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="nama@email.com" required /></label>
              <label className="field-label">Nomor HP<input type="tel" value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="08xxxxxxxxxx" maxLength={30} pattern="\+?[0-9][0-9\s().-]{5,29}" title="Masukkan nomor telepon yang valid." /></label>
            </div>
            <label className="field-label">Kota / domisili<input value={form.city} onChange={(e) => update("city", e.target.value)} placeholder="Contoh: Yogyakarta" /></label>
            <label className="field-label">Password<PasswordField autoComplete="new-password" value={form.password} onChange={(e) => update("password", e.target.value)} placeholder="Minimal 8 karakter" required /></label>
            <label className="field-label">Konfirmasi Password<PasswordField autoComplete="new-password" value={form.passwordConfirm} onChange={(e) => update("passwordConfirm", e.target.value)} placeholder="Ulangi password" required aria-invalid={passwordMismatch} aria-describedby={passwordMismatch ? "password-confirm-error" : undefined} /></label>
            {passwordMismatch && <p className="field-error" id="password-confirm-error" role="alert">Konfirmasi password tidak cocok.</p>}
            {role === "MITRA" && <div className="inline-note"><span>ⓘ</span> Akun mitra akan ditinjau admin sebelum fitur layanan dapat digunakan.</div>}
            <button type="submit" className="button button-primary button-full" disabled={submitting || !valid}>{submitting ? "Mendaftarkan..." : "Buat akun"}<span>→</span></button>
          </form>
        </section>
      </div>
    </div>
  );
}
