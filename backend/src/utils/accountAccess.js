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

export function hasActiveOperationalAccess(user) {
  return user?.status === "ACTIVE"
    && (user.role !== "MITRA" || (
      user.mitraProfile?.businessType === "CLEANING"
      && user.mitraProfile?.verificationStatus === "APPROVED"
    ));
}
