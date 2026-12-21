import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import { BrandMark, Icon } from "../components/Icons";
import { Button, ConfirmDialog } from "../components/UI";
import ErrorBoundary from "../components/ErrorBoundary";
import { CUSTOMER_SUMMARY_EVENT } from "../hooks/useModalBehavior";

const customerShortcuts = [
  { key: "PAYMENT", label: "Perlu dibayar", hint: "Unggah bukti pembayaran", countKey: "needsPayment", tone: "amber" },
  { key: "AWAITING_CONFIRMATION", label: "Menunggu konfirmasi", hint: "Periksa hasil pekerjaan", countKey: "awaitingConfirmation", tone: "blue" },
  { key: "REVIEW", label: "Perlu ulasan", hint: "Nilai layanan Mitra", countKey: "needsReview", tone: "green" },
  { key: "", label: "Semua pesanan", hint: "Riwayat lengkap", countKey: "totalBookings", tone: "neutral" }
];

const menus = {
  ADMIN: [
    { label: "Ringkasan", to: "/admin", icon: "dashboard", end: true },
    { label: "Layanan & Tarif", to: "/admin/services", icon: "store" },
    { label: "Verifikasi Mitra", to: "/admin/mitras", icon: "shield" },
    { label: "Pengguna", to: "/admin/users", icon: "users" },
    { label: "Semua Pesanan", to: "/admin/bookings", icon: "calendar" },
    { label: "Pembayaran & Klaim", to: "/admin/operations", icon: "shield" },
    { label: "Wallet Mitra", to: "/admin/wallets", icon: "wallet" },
    { label: "Log Audit", to: "/admin/audit-logs", icon: "file" }
  ],
  MITRA: [
    { label: "Ringkasan", to: "/mitra", icon: "dashboard", end: true },
    { label: "Pesanan", to: "/mitra/bookings", icon: "calendar" },
    { label: "Jadwal", to: "/mitra/schedule", icon: "clock" },
    { label: "Saldo & Transaksi", to: "/mitra/wallet", icon: "wallet" }
  ],
  CUSTOMER: [
    { label: "Beranda", to: "/customer", icon: "home", end: true },
    { label: "Pesanan Saya", to: "/customer/bookings", icon: "calendar" }
  ]
};

const dashboardPaths = { ADMIN: "/admin", MITRA: "/mitra", CUSTOMER: "/customer" };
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
  const [customerSummary, setCustomerSummary] = useState(null);
  const notificationWrapRef = useRef(null);
  const isCustomer = user.role === "CUSTOMER";

  const isRestrictedMitra = user.role === "MITRA"
    && (user.status !== "ACTIVE" || user.mitraProfile?.verificationStatus !== "APPROVED");
  const menuItems = isRestrictedMitra
    ? [{ label: "Profil Saya", to: "/profile", icon: "user" }]
    : [
      ...(menus[user.role] || []),
      { label: "Profil Saya", to: "/profile", icon: "user" },
      { label: "Pusat Bantuan", to: "/help", icon: "help" }
    ];
  const currentLabel = location.pathname === "/mitra/verification" ? "Verifikasi Mitra"
    : menuItems.find((item) => item.to === location.pathname)?.label || roleLabels[user.role];

  useEffect(() => {
    setMobileOpen(false);
    setNotificationOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    const closeNotifications = () => setNotificationOpen(false);
    window.addEventListener("panggilaja:modal-open", closeNotifications);
    return () => window.removeEventListener("panggilaja:modal-open", closeNotifications);
  }, []);

  // Ringkasan pesanan customer untuk pintasan "perlu tindakan" di menu.
  useEffect(() => {
    if (!isCustomer) return undefined;
    let cancelled = false;
    const loadSummary = async () => {
      try {
        const result = await api("/dashboard/summary");
        if (!cancelled) setCustomerSummary(result.summary || null);
      } catch {
        if (!cancelled) setCustomerSummary(null);
      }
    };
    loadSummary();
    window.addEventListener(CUSTOMER_SUMMARY_EVENT, loadSummary);
    return () => {
      cancelled = true;
      window.removeEventListener(CUSTOMER_SUMMARY_EVENT, loadSummary);
    };
  }, [isCustomer, location.pathname]);

  // Escape menutup menu samping di HP.
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") setMobileOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  // Escape, klik di luar panel, atau terbukanya modal menutup dropdown notifikasi.
  useEffect(() => {
    if (!notificationOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setNotificationOpen(false);
    };
    const onPointerDown = (event) => {
      if (notificationWrapRef.current && !notificationWrapRef.current.contains(event.target)) {
        setNotificationOpen(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [notificationOpen]);

  const customerActionCount = customerSummary
    ? (customerSummary.needsPayment || 0) + (customerSummary.awaitingConfirmation || 0) + (customerSummary.needsReview || 0)
    : 0;

  const loadNotifications = async () => {
    setNotificationLoading(true);
    setNotificationError("");
    try {
      const result = await api("/notifications");
      setNotifications(result.notifications || []);
      setUnread(result.unreadCount || 0);
    } catch (error) {
      setNotificationError(`Notifikasi tidak dapat dimuat. ${error.message}`);
    } finally {
      setNotificationLoading(false);
    }
  };

  useEffect(() => {
    if (isRestrictedMitra) {
      setNotifications([]);
      setUnread(0);
      return;
    }
    loadNotifications();
  }, [location.pathname, isRestrictedMitra]);

  const handleLogout = async () => {
    setLoggingOut(true);
    setLogoutError("");
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch (error) {
      setLogoutError(`Tidak dapat keluar dari akun. ${error.message}`);
    } finally {
      setLoggingOut(false);
    }
  };

  const markRead = async (id) => {
    setBusyNotificationId(id);
    setNotificationError("");
    try {
      await api(`/notifications/${id}/read`, { method: "PATCH" });
      setNotifications((items) => items.map((item) => item.id === id ? { ...item, isRead: true } : item));
      setUnread((count) => Math.max(0, count - 1));
    } catch (error) {
      setNotificationError(`Notifikasi gagal diperbarui. ${error.message}`);
    } finally {
      setBusyNotificationId(null);
    }
  };

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-backdrop" aria-label="Tutup menu" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${user.role === "CUSTOMER" ? "customer-sidebar" : ""} ${user.role === "MITRA" ? "mitra-sidebar" : ""} ${isRestrictedMitra ? "restricted-mitra-sidebar" : ""} ${mobileOpen ? "open" : ""}`}>
        <div className="sidebar-brand-row">
          <Link className="brand-lockup" to={isRestrictedMitra ? "/mitra/verification" : dashboardPaths[user.role] || "/"} aria-label="PanggilAja, ke beranda">
            <BrandMark size="md" />
            <span className="brand-wordmark"><strong>Panggil<span>Aja</span></strong></span>
          </Link>
          {isCustomer && <button type="button" className="close-button customer-drawer-close" onClick={() => setMobileOpen(false)} aria-label="Tutup menu">×</button>}
        </div>
        {isCustomer ? <div className="customer-drawer-profile">
          <span className="avatar">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>
          <span className="sidebar-user-copy"><strong>{user.name}</strong><small className="sidebar-email" title={user.email}>{user.email}</small></span>
          <Link to="/profile" className="customer-drawer-edit">Ubah profil</Link>
        </div> : <>
          <div className="workspace-label">WORKSPACE</div>
          <div className="role-switcher"><span className="role-dot" />{roleLabels[user.role]}</div>
        </>}
        {isCustomer && <Link to="/customer#katalog-layanan" className="button button-primary customer-drawer-cta">+ Pesan Layanan</Link>}
        <nav className="side-nav" id="primary-navigation" aria-label="Navigasi utama">
          <div className="nav-caption">{isRestrictedMitra ? "AKUN" : "MENU UTAMA"}</div>
          {menuItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <span className="nav-icon"><Icon name={item.icon} size={18} /></span><span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
        {isCustomer && <nav className="customer-shortcuts" aria-label="Pintasan pesanan">
          <div className="nav-caption">PESANAN SAYA</div>
          {customerShortcuts.map((item) => {
            const count = customerSummary?.[item.countKey] ?? null;
            return <Link key={item.key || "ALL"} to={item.key ? `/customer/bookings?filter=${item.key}` : "/customer/bookings"} className={`customer-shortcut ${item.tone} ${count > 0 && item.key ? "has-count" : ""}`}>
              <span className="customer-shortcut-copy"><strong>{item.label}</strong><small>{item.hint}</small></span>
              {count !== null && <span className="customer-shortcut-count">{count}</span>}
            </Link>;
          })}
        </nav>}
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar">{user.name?.charAt(0)?.toUpperCase() || "U"}</span>
            <span className="sidebar-user-copy">
              <strong>{user.name}</strong>
              <small className="sidebar-role-label">{roleLabels[user.role]}</small>
              <small className="sidebar-email" title={user.email}>{user.email}</small>
            </span>
          </div>
          <Button
            variant="danger"
            className="sidebar-logout"
            onClick={() => { setLogoutError(""); setLogoutConfirmOpen(true); }}
            disabled={loggingOut}
          >
            <Icon name="logout" size={17} />
            <span className="logout-label-desktop">Keluar</span>
            <span className="logout-label-mobile">Keluar dari Akun</span>
          </Button>
        </div>
      </aside>

      <main className={`main-area ${user.role === "CUSTOMER" ? "customer-main-area" : ""} ${user.role === "MITRA" ? "mitra-main-area" : ""}`}>
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label={isCustomer && customerActionCount ? `Buka menu, ${customerActionCount} pesanan perlu tindakan` : "Buka menu navigasi"} aria-controls="primary-navigation" aria-expanded={mobileOpen}>
              <Icon name="menu" size={21} />
              {isCustomer && customerActionCount > 0 && <span className="menu-attention-dot" aria-hidden="true" />}
            </button>
            <div className="breadcrumb">
              <Link className="topbar-brand" to={isRestrictedMitra ? "/mitra/verification" : dashboardPaths[user.role] || "/"}>
                <BrandMark size="sm" />
                <span>PanggilAja</span>
              </Link>
              <span className="breadcrumb-sep" aria-hidden="true">/</span>
              <strong>{currentLabel}</strong>
            </div>
          </div>
          <div className="topbar-actions">
            <div className="topbar-date">Layanan kebersihan on-demand</div>
            {!isRestrictedMitra && <div className="notification-wrap" ref={notificationWrapRef}>
              <button
                className="icon-button notification-button"
                onClick={() => setNotificationOpen((open) => !open)}
                aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
                title="Notifikasi"
                aria-controls="notification-panel"
                aria-expanded={notificationOpen}
              >
                <Icon name="bell" size={18} />
                {unread > 0 && <span className="notification-count">{unread > 99 ? "99+" : unread}</span>}
              </button>
              {notificationOpen && <div className="notification-panel" id="notification-panel" role="dialog" aria-label="Daftar notifikasi">
                <div className="notification-heading"><strong>Notifikasi</strong><span>{unread} belum dibaca</span></div>
                {notificationError && <div className="notification-error" role="alert"><span>{notificationError}</span><button type="button" onClick={loadNotifications} disabled={notificationLoading}>{notificationLoading ? "Memuat..." : "Coba lagi"}</button></div>}
                {notificationLoading ? <p className="notification-empty">Memuat notifikasi...</p> : notifications.length === 0 && !notificationError ? <p className="notification-empty">Belum ada notifikasi.</p> : notifications.slice(0, 8).map((item) => (
                  <div key={item.id} className={`notification-item ${item.isRead ? "read" : "unread"}`}>
                    <span className="notification-bullet" />
                    <span><strong>{item.title}</strong><small>{item.message}</small><time>{new Date(item.createdAt).toLocaleString("id-ID")}</time>{!item.isRead && <button type="button" className="notification-mark" onClick={() => markRead(item.id)} disabled={busyNotificationId === item.id}>{busyNotificationId === item.id ? "Menyimpan..." : "Tandai dibaca"}</button>}</span>
                  </div>
                ))}
              </div>}
            </div>}
          </div>
        </header>
        <div className="page-content"><ErrorBoundary><Outlet /></ErrorBoundary></div>
        <footer className="app-footer"><span>© 2026 PanggilAja · v1.7.0</span><span>PanggilAja — Layanan Kebersihan Kamar Kos</span></footer>
      </main>
      {user.role === "CUSTOMER" && <nav className="role-bottom-nav customer-bottom-nav" aria-label="Navigasi customer">
        <NavLink to="/customer" end aria-label="Beranda" className={({ isActive }) => isActive ? "active" : ""}><Icon name="home" size={19} /><span>Beranda</span></NavLink>
        <NavLink to="/customer/bookings" aria-label={customerActionCount ? `Pesanan saya, ${customerActionCount} perlu tindakan` : "Pesanan saya"} className={({ isActive }) => isActive ? "active" : ""}><span className="bottom-nav-icon"><Icon name="calendar" size={19} />{customerActionCount > 0 && <span className="bottom-nav-badge">{customerActionCount > 9 ? "9+" : customerActionCount}</span>}</span><span>Pesanan</span></NavLink>
        <NavLink to="/profile" aria-label="Profil" className={({ isActive }) => isActive ? "active" : ""}><Icon name="user" size={19} /><span>Profil</span></NavLink>
      </nav>}
      {user.role === "MITRA" && !isRestrictedMitra && <nav className="role-bottom-nav mitra-bottom-nav" aria-label="Navigasi Mitra">
        <NavLink to="/mitra" end aria-label="Beranda" className={({ isActive }) => isActive ? "active" : ""}><Icon name="home" size={19} /><span>Beranda</span></NavLink>
        <NavLink to="/mitra/bookings" aria-label="Pesanan" className={({ isActive }) => isActive ? "active" : ""}><Icon name="calendar" size={19} /><span>Pesanan</span></NavLink>
        <NavLink to="/mitra/schedule" aria-label="Jadwal" className={({ isActive }) => isActive ? "active" : ""}><Icon name="clock" size={19} /><span>Jadwal</span></NavLink>
        <NavLink to="/mitra/wallet" aria-label="Saldo" className={({ isActive }) => isActive ? "active" : ""}><Icon name="wallet" size={19} /><span>Saldo</span></NavLink>
        <NavLink to="/profile" aria-label="Profil" className={({ isActive }) => isActive ? "active" : ""}><Icon name="user" size={19} /><span>Profil</span></NavLink>
      </nav>}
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
