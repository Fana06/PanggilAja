// Akun demo dibuat oleh prisma/seed.js dengan domain khusus ini dan password yang tertulis
// di README. Akun tersebut tidak boleh dapat dipakai pada lingkungan production.
export const DEMO_EMAIL_DOMAIN = "@panggilaja.local";

export function isDemoAccountEmail(email) {
  return typeof email === "string" && email.trim().toLowerCase().endsWith(DEMO_EMAIL_DOMAIN);
}

export function isDemoAccountBlocked(user, env = process.env) {
  return env.NODE_ENV === "production" && isDemoAccountEmail(user?.email);
}
