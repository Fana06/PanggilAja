import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Loading } from "./UI";

export function ProtectedRoute({ roles, allowPending = false, pendingOnly = false, verificationOnly = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="screen-center"><Loading label="Memeriksa sesi..." /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const mitraNeedsVerification = user.role === "MITRA"
    && (user.status !== "ACTIVE" || user.mitraProfile?.verificationStatus !== "APPROVED");
  if (!allowPending && mitraNeedsVerification) return <Navigate to="/mitra/verification" replace />;
  if (pendingOnly && !mitraNeedsVerification) return <Navigate to="/mitra" replace />;
  if (verificationOnly && user.role !== "MITRA") return <Navigate to="/" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-center"><Loading /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "MITRA" && (user.status !== "ACTIVE" || user.mitraProfile?.verificationStatus !== "APPROVED")) return <Navigate to="/mitra/verification" replace />;
  const destinations = { ADMIN: "/admin", MITRA: "/mitra", CUSTOMER: "/customer" };
  return <Navigate to={destinations[user.role] || "/login"} replace />;
}
