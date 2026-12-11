import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { Button, ConfirmDialog, LogOutIcon } from "../components/UI";

const menus = {
  ADMIN: [
    { label: "Ringkasan", to: "/admin", icon: "▦", end: true },
    { label: "Verifikasi Mitra", to: "/admin/mitras", icon: "◇", badge: true },
    { label: "Pengguna", to: "/admin/users", icon: "♙" },
    { label: "Semua Pesanan", to: "/admin/bookings", icon: "▤" }
  ],
  MITRA: [
    { label: "Ringkasan", to: "/mitra", icon: "▦", end: true },
    { label: "Layanan Saya", to: "/mitra/services", icon: "✳" },
    { label: "Pesanan Masuk", to: "/mitra/bookings", icon: "▤" }
  ],
  CUSTOMER: [
    { label: "Beranda", to: "/customer", icon: "⌂", end: true },
    { label: "Cari Layanan", to: "/customer/services", icon: "⌕" },
    { label: "Pesanan Saya", to: "/customer/bookings", icon: "▤" }
  ]
};

const roleLabels = { ADMIN: "Administrator", MITRA: "Mitra layanan", CUSTOMER: "Customer" };

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const [busyNotificationId, setBusyNotificationId] = useState(null);

  useEffect(() => { setMobileOpen(false); setNotificationOpen(false); }, [location.pathname]);
  const loadNotifications = async () => {
    setNotificationLoading(true);
    setNotificationError("");
    try {
      const result = await api("/notifications");
      setNotifications(result.notifications || []);
      setUnread(result.unreadCount || 0);
    } catch (err) {
      setNotificationError(`Notifikasi tidak dapat dimuat. ${err.message}`);
    } finally {
      setNotificationLoading(false);
    }
  };
  useEffect(() => { loadNotifications(); }, [location.pathname]);

  const handleLogout = async () => {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    }
    catch (err) { setLogoutError(`Tidak dapat keluar dari akun. ${err.message}`); }
    finally { setLoggingOut(false); }
  };

  const markRead = async (id) => {
    setBusyNotificationId(id);
    setNotificationError("");
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((items) => items.map((item) => item.id === id ? { ...item, isRead: true } : item));
      setUnread((count) => Math.max(0, count - 1));
    } catch (err) {
      setNotificationError(`Notifikasi gagal diperbarui. ${err.message}`);
    } finally {
      setBusyNotificationId(null);
    }
  };

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-backdrop" aria-label="Tutup menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`}>
        <div className="brand-lockup">
          <div className="brand-mark">P<span>.</span></div>
          <div><strong>panggil<span>aja</span></strong><small>LOCAL SERVICE PLATFORM</small></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <div className="role-switcher"><span className="role-dot" />{roleLabels[user.role]}</div>
        <nav className="side-nav" id="primary-navigation">
          <div className="nav-caption">MENU UTAMA</div>
          {menus[user.role].map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <span className="nav-icon" aria-hidden="true">{item.icon}</span><span>{item.label}</span>
              {item.badge && unread > 0 && <span className="nav-count">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card"><strong>Bantuan</strong><p>Saluran bantuan belum tersedia di prototype ini.</p></div>
          <div className="sidebar-user">
            <div className="avatar">{user.name?.charAt(0)?.toUpperCase() || "U"}</div>
            <div className="sidebar-user-copy"><strong>{user.name}</strong><small className="sidebar-role-label">{roleLabels[user.role]}</small><small>{user.email}</small></div>
          </div>
          <Button
            variant="danger"
            className="sidebar-logout"
            onClick={() => { setLogoutError(""); setLogoutConfirmOpen(true); }}
            disabled={loggingOut}
          >
            <LogOutIcon />
            <span className="logout-label-desktop">Keluar</span>
            <span className="logout-label-mobile">Keluar dari Akun</span>
          </Button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Buka menu navigasi" aria-controls="primary-navigation" aria-expanded={mobileOpen}>☰</button>
            <div className="breadcrumb">PanggilAja <span>/</span> <strong>{menus[user.role].find((item) => item.to === location.pathname)?.label || roleLabels[user.role]}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="topbar-date">Platform layanan lokal</div>
            <div className="notification-wrap">
              <button className="icon-button notification-button" onClick={() => setNotificationOpen((open) => !open)} aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"} title="Notifikasi" aria-controls="notification-panel" aria-expanded={notificationOpen}>
                <span aria-hidden="true">♧</span>{unread > 0 && <span className="notification-dot" />}
              </button>
              {notificationOpen && <div className="notification-panel" id="notification-panel">
                <div className="notification-heading"><strong>Notifikasi</strong><span>{unread} belum dibaca</span></div>
                {notificationError && <div className="notification-error" role="alert"><span>{notificationError}</span><button type="button" onClick={loadNotifications} disabled={notificationLoading}>{notificationLoading ? "Memuat..." : "Coba lagi"}</button></div>}
                {notificationLoading ? <p className="notification-empty">Memuat notifikasi...</p> : notifications.length === 0 && !notificationError ? <p className="notification-empty">Belum ada notifikasi.</p> : notifications.slice(0, 8).map((item) => (
                  <div key={item.id} className={`notification-item ${item.isRead ? "read" : "unread"}`}>
                    <span className="notification-bullet" /><span><strong>{item.title}</strong><small>{item.message}</small><time>{new Date(item.createdAt).toLocaleString("id-ID")}</time>{!item.isRead && <button type="button" className="notification-mark" onClick={() => markRead(item.id)} disabled={busyNotificationId === item.id}>{busyNotificationId === item.id ? "Menyimpan..." : "Tandai dibaca"}</button>}</span>
                  </div>
                ))}
              </div>}
            </div>
            <div className="topbar-avatar">{user.name?.charAt(0)?.toUpperCase() || "U"}</div>
          </div>
        </header>
        <div className="page-content"><Outlet /></div>
        <footer className="app-footer"><span>© 2026 PanggilAja Prototype</span><span>Platform layanan lokal untuk semua</span></footer>
      </main>
      {logoutConfirmOpen && <ConfirmDialog
        title="Keluar dari akun?"
        description="Apakah Anda yakin ingin mengakhiri sesi PanggilAja?"
        confirmLabel="Ya, Keluar"
        busyLabel="Keluar..."
        danger
        busy={loggingOut}
        errorMessage={logoutError || null}
        onCancel={() => { setLogoutConfirmOpen(false); setLogoutError(""); }}
        onConfirm={handleLogout}
      />}
    </div>
  );
}
