import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, PageHeading, StatusBadge } from "../components/UI";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { MITRA_BUSINESS_TYPE_LABELS } from "../utils/mitraRequirements";
import { UMY_AREA_PRESETS } from "../utils/geography";

const roleLabels = { ADMIN: "Administrator", MITRA: "Mitra layanan", CUSTOMER: "Customer" };

function profileFields(profile) {
  const fields = [
    { key: "name", label: "Nama lengkap", required: true, maxLength: 80 }
  ];
  if (profile.role === "MITRA") {
    fields.push(
      { key: "businessName", label: "Nama usaha", required: true, maxLength: 100 },
      { key: "phone", label: "Nomor telepon", type: "tel", maxLength: 30 },
      { key: "address", label: "Alamat basecamp / kos", maxLength: 300 },
      { key: "city", label: "Kota", maxLength: 80 },
      { key: "serviceArea", label: "Area layanan", maxLength: 160 },
      {
        key: "areaLabel",
        label: "Zona / area operasional terdekat",
        options: UMY_AREA_PRESETS.map((p) => ({ value: p.label, label: `${p.label} (${p.city})` })),
        helpText: "Dipakai sistem untuk menghitung jarak otomatis dengan Customer terdekat."
      },
      { key: "gender", label: "Gender untuk preferensi matching", options: [{ value: "MALE", label: "Laki-laki" }, { value: "FEMALE", label: "Perempuan" }], helpText: "Opsional. Hanya digunakan untuk mencocokkan preferensi gender Customer." },
      { key: "description", label: "Deskripsi usaha", maxLength: 1200, multiline: true }
    );
  } else if (profile.role === "CUSTOMER") {
    fields.push(
      { key: "phone", label: "Nomor telepon", type: "tel", maxLength: 30 },
      { key: "address", label: "Alamat kos / kamar", maxLength: 300 },
      { key: "city", label: "Kota", maxLength: 80 },
      {
        key: "areaLabel",
        label: "Zona / area kos sekitar kampus",
        options: UMY_AREA_PRESETS.map((p) => ({ value: p.label, label: `${p.label} (${p.city})` })),
        helpText: "Menjadi lokasi bawaan saat memesan agar jarak Mitra otomatis menyesuaikan."
      }
    );
  }
  return fields;
}

function formValues(profile, fields) {
  return {
    ...Object.fromEntries(fields.map(({ key }) => [key, profile[key] ?? ""])),
    latitude: profile.latitude ?? null,
    longitude: profile.longitude ?? null
  };
}

const emptyPayoutAccount = { bankName: "", accountNumber: "", accountHolder: "" };

function PayoutAccountForm() {
  const [values, setValues] = useState(emptyPayoutAccount);
  const [saved, setSaved] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    api("/profile/payout-account")
      .then((result) => {
        setSaved(result.payoutAccount);
        if (result.payoutAccount) setValues({ bankName: result.payoutAccount.bankName, accountNumber: result.payoutAccount.accountNumber, accountHolder: result.payoutAccount.accountHolder });
      })
      .catch((requestError) => setError(`Rekening pencairan tidak dapat dimuat. ${requestError.message}`))
      .finally(() => setLoading(false));
  }, []);

  const hasChanges = !saved || Object.keys(emptyPayoutAccount).some((key) => values[key] !== saved[key]);
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: key === "accountNumber" ? event.target.value.replace(/\D/g, "") : event.target.value }));

  const save = async (event) => {
    event.preventDefault();
    if (saving || !hasChanges) return;
    setSaving(true); setError(""); setSuccess("");
    try {
      const body = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, value.trim()]));
      const result = await api("/profile/payout-account", { method: "PUT", body });
      setSaved(result.payoutAccount);
      setSuccess(result.message);
    } catch (requestError) {
      setError(`Rekening gagal disimpan. ${requestError.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="panel profile-form payout-account-form" onSubmit={save}>
      <div className="panel-heading profile-form-heading">
        <div><h2>Rekening pencairan</h2><p>Saldo Mitra ditransfer ke rekening ini. Hanya Anda dan Admin yang dapat melihatnya.</p></div>
      </div>
      {error && <Alert type="error">{error}</Alert>}
      {success && <Alert type="success">{success}</Alert>}
      {loading ? <div className="loading-state"><span className="spinner" />Memuat rekening...</div> : <>
        <div className="profile-fields">
          <label className="field-label">Nama bank / e-wallet
            <input value={values.bankName} onChange={update("bankName")} placeholder="Contoh: BCA, BRI, DANA" required minLength={2} maxLength={60} />
          </label>
          <label className="field-label">Nomor rekening
            <input value={values.accountNumber} onChange={update("accountNumber")} inputMode="numeric" pattern="[0-9]{6,20}" required minLength={6} maxLength={20} />
          </label>
          <label className="field-label">Nama pemilik rekening
            <input value={values.accountHolder} onChange={update("accountHolder")} required minLength={2} maxLength={100} />
          </label>
        </div>
        <div className="profile-form-footer">
          <span>Pastikan nama pemilik sesuai dengan buku tabungan.</span>
          <Button type="submit" loading={saving} loadingLabel="Menyimpan..." disabled={!hasChanges}>Simpan Rekening</Button>
        </div>
      </>}
    </form>
  );
}

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [values, setValues] = useState({});
  const [initialValues, setInitialValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fields = useMemo(() => profile ? profileFields(profile) : [], [profile]);
  const coordsChanged = profile?.role !== "ADMIN" && (
    values.latitude !== initialValues.latitude || values.longitude !== initialValues.longitude
  );
  const hasChanges = fields.some(({ key }) => values[key] !== initialValues[key]) || coordsChanged;
  const [locating, setLocating] = useState(false);

  const detectGpsLocation = () => {
    if (!navigator.geolocation) {
      setError("Browser tidak mendukung deteksi GPS otomatis.");
      return;
    }
    setLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setValues((current) => ({
          ...current,
          latitude: Number(position.coords.latitude.toFixed(6)),
          longitude: Number(position.coords.longitude.toFixed(6))
        }));
        setLocating(false);
        setSuccess("Titik koordinat GPS berhasil terbaca. Klik Simpan Perubahan untuk menyimpan.");
      },
      () => {
        setLocating(false);
        setError("Izin lokasi ditolak atau GPS tidak tersedia. Pilih Zona / Area terdekat pada daftar.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const loadProfile = async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/profile");
      const nextValues = formValues(result.profile, profileFields(result.profile));
      setProfile(result.profile);
      setValues(nextValues);
      setInitialValues(nextValues);
    } catch (requestError) {
      setError(`Profil tidak dapat dimuat. ${requestError.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadProfile(); }, []);

  const save = async (event) => {
    event.preventDefault();
    if (!profile || !hasChanges || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    const changes = Object.fromEntries(fields
      .filter(({ key }) => values[key] !== initialValues[key])
      .map(({ key }) => [key, String(values[key] ?? "").trim()]));
    if (coordsChanged && values.latitude != null && values.longitude != null) {
      changes.latitude = Number(values.latitude);
      changes.longitude = Number(values.longitude);
    }
    try {
      const result = await api("/profile", { method: "PATCH", body: changes });
      setProfile(result.profile);
      const nextValues = formValues(result.profile, fields);
      setValues(nextValues);
      setInitialValues(nextValues);
      setSuccess(result.message || "Profil berhasil diperbarui.");
      try {
        await refreshUser();
      } catch (refreshError) {
        setError(`Profil tersimpan, tetapi sesi belum dapat disegarkan. Muat ulang halaman. ${refreshError.message}`);
      }
    } catch (requestError) {
      setError(`Profil gagal disimpan. ${requestError.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeading
        eyebrow="AKUN SAYA"
        title="Profil"
        description="Kelola informasi akun dan data profil Anda."
      />
      {user?.role === "MITRA" && (user.status !== "ACTIVE" || user.mitraProfile?.verificationStatus !== "APPROVED") && <div className="profile-verification-link"><Link className="button button-secondary" to="/mitra/verification">Lihat Status Verifikasi</Link></div>}
      {error && <Alert type="error">{error}<button className="inline-retry" type="button" onClick={loadProfile} disabled={loading}>Coba lagi</button></Alert>}
      {success && <Alert type="success">{success}</Alert>}
      {loading ? <div className="loading-state"><span className="spinner" />Memuat profil...</div> : profile && (
        <div className="profile-layout">
          <section className="panel profile-summary">
            <div className="profile-avatar">{profile.name?.charAt(0)?.toUpperCase() || "U"}</div>
            <h2>{profile.name}</h2>
            <p>{profile.email}</p>
            <span className="role-pill">{roleLabels[profile.role] || profile.role}</span>
            {profile.role === "MITRA" && <div className="profile-business-type"><span>Jenis usaha</span><strong>{MITRA_BUSINESS_TYPE_LABELS[profile.businessType] || "Belum ditentukan"}</strong></div>}
            <div className="profile-summary-status"><span>Status akun</span><StatusBadge status={profile.status} context="account" /></div>
            <p className="profile-summary-note">Email, peran, dan status akun dikelola secara aman dan tidak dapat diubah dari halaman ini.</p>
          </section>
          <form id="profile-form" className="panel profile-form" onSubmit={save}>
            <div className="panel-heading profile-form-heading">
              <div><h2>Informasi profil</h2><p>Perubahan hanya berlaku untuk akun Anda.</p></div>
            </div>
            <div className="profile-fields">
              {fields.map((field) => (
                <label key={field.key} className={`field-label ${field.multiline ? "profile-field-wide" : ""}`}>
                  {field.label}
                  {field.helpText && <small>{field.helpText}</small>}
                  {field.options ? (
                    <select
                      value={values[field.key] || ""}
                      onChange={(event) => {
                        const nextVal = event.target.value;
                        const preset = field.key === "areaLabel" ? UMY_AREA_PRESETS.find((p) => p.label === nextVal) : null;
                        setValues((current) => ({
                          ...current,
                          [field.key]: nextVal,
                          ...(preset ? { latitude: preset.latitude, longitude: preset.longitude, city: current.city || preset.city } : {})
                        }));
                      }}
                    >
                      <option value="">Belum diisi</option>
                      {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  ) : field.multiline ? (
                    <textarea
                      value={values[field.key] || ""}
                      onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                      maxLength={field.maxLength}
                      rows={4}
                    />
                  ) : (
                    <input
                      type={field.type || "text"}
                      value={values[field.key] || ""}
                      onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                      required={field.required}
                      minLength={field.required ? 2 : undefined}
                      maxLength={field.maxLength}
                    />
                  )}
                </label>
              ))}
              <label className="field-label">Email
                <input type="email" value={profile.email} readOnly aria-readonly="true" />
              </label>
              <label className="field-label">Peran
                <input value={roleLabels[profile.role] || profile.role} readOnly aria-readonly="true" />
              </label>
              {profile.role !== "ADMIN" && (
                <div className="field-label profile-field-wide">
                  <span>Titik koordinat lokasi (perhitungan jarak otomatis)</span>
                  <div className="geo-coord-bar">
                    <span className="geo-coord-pill">
                      {values.latitude != null && values.longitude != null
                        ? `Koordinat aktif: ${Number(values.latitude).toFixed(4)}, ${Number(values.longitude).toFixed(4)}`
                        : profile.role === "MITRA"
                          ? "Belum ada koordinat GPS — pilih Zona operasional di atas atau deteksi GPS sebagai titik awal jarak & penawaran"
                          : "Belum ada koordinat GPS — pilih area atau deteksi GPS"}
                    </span>
                    <Button type="button" variant="secondary" size="small" onClick={detectGpsLocation} loading={locating} loadingLabel="Mendeteksi...">
                      Gunakan GPS Saat Ini
                    </Button>
                  </div>
                </div>
              )}
            </div>
            <div className="profile-form-footer">
              <span>Informasi akun tetap terlindungi.</span>
              <Button type="submit" loading={saving} loadingLabel="Menyimpan..." disabled={!hasChanges}>Simpan Perubahan</Button>
            </div>
          </form>
          {profile.role === "MITRA" && <PayoutAccountForm />}
        </div>
      )}
    </>
  );
}
