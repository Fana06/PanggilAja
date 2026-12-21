export const ALLOWED_ADMIN_EMAIL = "panggilaja.admin@gmail.com";

export function isAllowedAdminAccount(user, env = process.env) {
  if (!user || user.role !== "ADMIN") {
    return true;
  }

  const email = String(user.email || "").trim().toLowerCase();
  if (email === ALLOWED_ADMIN_EMAIL) {
    return true;
  }

  return env.NODE_ENV !== "production" && email === "admin@panggilaja.local";
}

export function canAuthenticateUser(user) {
  if (!user || user.status === "SUSPENDED") return false;
  if (user.role === "MITRA" && user.mitraProfile?.businessType !== "CLEANING") return false;
  if (user.status === "ACTIVE") {
    return user.role !== "MITRA" || user.mitraProfile?.verificationStatus === "APPROVED";
  }
  return user.role === "MITRA"
    && ["PENDING", "REJECTED"].includes(user.status)
    && user.mitraProfile?.verificationStatus === user.status;
}

export function getAuthRejectionMessage(user) {
  if (canAuthenticateUser(user)) return null;
  if (user?.status === "SUSPENDED") {
    return "Akun Anda dinonaktifkan. Hubungi administrator.";
  }
  return "Akun tidak dapat digunakan atau status verifikasi tidak konsisten. Hubungi administrator.";
}

export function hasActiveOperationalAccess(user) {
  return user?.status === "ACTIVE"
    && (user.role !== "MITRA" || (
      user.mitraProfile?.businessType === "CLEANING"
      && user.mitraProfile?.verificationStatus === "APPROVED"
    ));
}
