import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Loading } from "./UI";

export function ProtectedRoute({ roles, allowPending = false, pendingOnly = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="screen-center"><Loading label="Memeriksa sesi..." /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!allowPending && user.role === "MITRA" && user.status === "PENDING") return <Navigate to="/pending" replace />;
  if (pendingOnly && user.role === "MITRA" && user.status !== "PENDING") return <Navigate to="/mitra" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <div className="screen-center"><Loading /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === "MITRA" && user.status === "PENDING") return <Navigate to="/pending" replace />;
  const destinations = { ADMIN: "/admin", MITRA: "/mitra", CUSTOMER: "/customer" };
  return <Navigate to={destinations[user.role] || "/login"} replace />;
}
