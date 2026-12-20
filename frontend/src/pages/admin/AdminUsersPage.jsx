import { useEffect, useState } from "react";
import { api, formatDate } from "../../services/api";
import { Alert, Button, ConfirmDialog, Loading, PageHeading, StatusBadge, useFeedback } from "../../components/UI";

export default function AdminUsersPage() {
  const [users, setUsers] = useState([]);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [confirmingUser, setConfirmingUser] = useState(null);
  const { feedback, success, error, clearFeedback } = useFeedback();

  const load = async (clearStatus = false) => {
    setLoading(true);
    setLoadError(false);
    if (clearStatus) clearFeedback();
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (role) params.set("role", role);
      const result = await api(`/admin/users?${params.toString()}`);
      setUsers(result.users);
    } catch (err) { setLoadError(true); error(err.message); }
    finally { setLoading(false); }
  };
  useEffect(() => { load(true); }, [role]);

  const toggleStatus = async (user) => {
    const status = user.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
    setBusyId(user.id);
    try { const result = await api(`/admin/users/${user.id}/status`, { method: "PATCH", body: { status } }); success(result.message); setConfirmingUser(null); await load(); }
    catch (err) { error(err.message); }
    finally { setBusyId(null); }
  };

  const nextStatus = confirmingUser?.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";

  return <>
    <PageHeading eyebrow="MANAJEMEN PENGGUNA" title="Pengguna terdaftar" description="Lihat akun customer dan mitra serta kendalikan status aksesnya." />
    <Alert type={feedback?.type} onClose={clearFeedback}>{feedback?.message}</Alert>
    <section className="panel">
      <div className="toolbar"><form className="search-control" onSubmit={(e) => { e.preventDefault(); load(true); }}><span aria-hidden="true">⌕</span><input aria-label="Cari nama atau email pengguna" placeholder="Cari nama atau email..." value={q} onChange={(e) => setQ(e.target.value)} /><button type="submit" disabled={loading}>{loading ? "Mencari..." : "Cari"}</button></form>
      <label className="sr-only" htmlFor="user-role-filter">Filter role pengguna</label><select id="user-role-filter" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Semua role</option><option value="CUSTOMER">Customer</option><option value="MITRA">Mitra</option><option value="ADMIN">Admin</option></select></div>
      {loading ? <Loading /> : loadError ? <div className="empty-state"><h3>Pengguna tidak dapat dimuat</h3><p>Periksa koneksi, lalu coba lagi.</p><Button onClick={() => load(true)}>Coba Lagi</Button></div> : users.length === 0 ? <div className="empty-state"><div className="empty-icon">♙</div><h3>Pengguna tidak ditemukan</h3><p>Coba kata kunci atau filter yang berbeda.</p></div> : <div className="admin-users-list">
        {users.map((user) => (
          <div className="admin-user-row" key={user.id}>
            <div className="user-table-cell">
              <div className="avatar avatar-small">{user.name.charAt(0)}</div>
              <div className="table-primary">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
              </div>
            </div>
            <div className="admin-user-meta">
              <span className="role-pill">{user.role}</span>
              <StatusBadge status={user.status} context="account" />
              <small className="muted-date">Bergabung {formatDate(user.createdAt)}</small>
            </div>
            <div className="admin-user-action">
              {user.role !== "ADMIN" && ["ACTIVE", "SUSPENDED"].includes(user.status) ? (
                <Button size="small" variant={user.status === "SUSPENDED" ? "secondary" : "danger-outline"} disabled={busyId === user.id} onClick={() => setConfirmingUser(user)}>
                  {busyId === user.id ? "Menyimpan..." : user.status === "SUSPENDED" ? "Aktifkan Kembali" : "Nonaktifkan Akun"}
                </Button>
              ) : <span className="muted-link">—</span>}
            </div>
          </div>
        ))}
      </div>}
    </section>
    {confirmingUser && <ConfirmDialog
      title={nextStatus === "SUSPENDED" ? "Nonaktifkan akun?" : "Aktifkan kembali akun?"}
      description={nextStatus === "SUSPENDED"
        ? `${confirmingUser.name} tidak dapat menggunakan layanan saat akun dinonaktifkan.`
        : `${confirmingUser.name} akan dapat menggunakan layanan kembali.`}
      confirmLabel={nextStatus === "SUSPENDED" ? "Nonaktifkan Akun" : "Aktifkan Kembali"}
      danger={nextStatus === "SUSPENDED"}
      busy={busyId === confirmingUser.id}
      errorMessage={feedback?.type === "error" ? feedback.message : null}
      onCancel={() => setConfirmingUser(null)}
      onConfirm={() => toggleStatus(confirmingUser)}
    />}
  </>;
}
