import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import DashboardLayout from "./layouts/DashboardLayout";
import { ProtectedRoute, RootRedirect } from "./components/ProtectedRoute";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import MitraVerificationPage from "./pages/mitra/MitraVerificationPage";
import AdminOverview from "./pages/admin/AdminOverview";
import AdminMitraPage from "./pages/admin/AdminMitraPage";
import AdminUsersPage from "./pages/admin/AdminUsersPage";
import AdminBookingsPage from "./pages/admin/AdminBookingsPage";
import AdminServicesPage from "./pages/admin/AdminServicesPage";
import AdminOperationsPage from "./pages/admin/AdminOperationsPage";
import AdminWalletsPage from "./pages/admin/AdminWalletsPage";
import AdminAuditLogPage from "./pages/admin/AdminAuditLogPage";
import ErrorBoundary from "./components/ErrorBoundary";
import MitraOverview from "./pages/mitra/MitraOverview";
import MitraBookingsPage from "./pages/mitra/MitraBookingsPage";
import MitraSchedulePage from "./pages/mitra/MitraSchedulePage";
import MitraWalletPage from "./pages/mitra/MitraWalletPage";
import CustomerOverview from "./pages/customer/CustomerOverview";
import CustomerBookingsPage from "./pages/customer/CustomerBookingsPage";
import NotFoundPage from "./pages/NotFoundPage";
import ProfilePage from "./pages/ProfilePage";
import HelpPage from "./pages/HelpPage";

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<RootRedirect />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/support" element={<HelpPage />} />
      <Route element={<ProtectedRoute roles={["MITRA"]} allowPending verificationOnly />}>
        <Route path="/mitra/verification" element={<MitraVerificationPage />} />
        <Route path="/pending" element={<Navigate to="/mitra/verification" replace />} />
      </Route>
      <Route element={<ProtectedRoute roles={["ADMIN", "MITRA", "CUSTOMER"]} allowPending />}>
        <Route element={<DashboardLayout />}>
          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={["ADMIN", "MITRA", "CUSTOMER"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/help" element={<HelpPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={["ADMIN"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/admin" element={<AdminOverview />} />
          <Route path="/admin/mitras" element={<AdminMitraPage />} />
          <Route path="/admin/users" element={<AdminUsersPage />} />
          <Route path="/admin/bookings" element={<AdminBookingsPage />} />
          <Route path="/admin/services" element={<AdminServicesPage />} />
          <Route path="/admin/operations" element={<AdminOperationsPage />} />
          <Route path="/admin/wallets" element={<AdminWalletsPage />} />
          <Route path="/admin/audit-logs" element={<AdminAuditLogPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={["MITRA"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/mitra" element={<MitraOverview />} />
          <Route path="/mitra/services" element={<Navigate to="/mitra" replace />} />
          <Route path="/mitra/bookings" element={<MitraBookingsPage />} />
          <Route path="/mitra/schedule" element={<MitraSchedulePage />} />
          <Route path="/mitra/wallet" element={<MitraWalletPage />} />
        </Route>
      </Route>
      <Route element={<ProtectedRoute roles={["CUSTOMER"]} />}>
        <Route element={<DashboardLayout />}>
          <Route path="/customer" element={<CustomerOverview />} />
          <Route path="/customer/bookings" element={<CustomerBookingsPage />} />
        </Route>
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export default function App() {
  return <ErrorBoundary><AuthProvider><BrowserRouter><AppRoutes /></BrowserRouter></AuthProvider></ErrorBoundary>;
}
