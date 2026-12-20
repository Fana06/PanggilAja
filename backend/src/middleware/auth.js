import { timingSafeEqual } from "node:crypto";
import { prisma } from "../config/prisma.js";
import { asyncHandler, publicUser } from "../utils/http.js";
import { canAuthenticateUser, hasActiveOperationalAccess, isAllowedAdminAccount } from "../utils/accountAccess.js";
import { isDemoAccountBlocked } from "../utils/demoAccounts.js";

export const authenticate = asyncHandler(async (req, res, next) => {
  const userId = req.session?.userId;
  if (!userId) {
    return res.status(401).json({ message: "Silakan login terlebih dahulu." });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { customerProfile: true, mitraProfile: true }
  });

  // Sesi akun demo atau admin tidak sah yang terlanjur ada juga diputus.
  if (!canAuthenticateUser(user) || isDemoAccountBlocked(user) || !isAllowedAdminAccount(user)) {
    req.session.destroy(() => {});
    return res.status(401).json({ message: "Sesi tidak valid atau akun tidak aktif." });
  }

  req.user = user;
  next();
});

export function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: "Silakan login terlebih dahulu." });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Anda tidak memiliki hak akses untuk fitur ini." });
    }
    next();
  };
}

export function requireActiveAccount(req, res, next) {
  if (!hasActiveOperationalAccess(req.user)) {
    return res.status(403).json({
      message: "Akun Anda belum aktif. Selesaikan proses verifikasi terlebih dahulu.",
      code: "ACCOUNT_NOT_ACTIVE"
    });
  }
  next();
}

export function csrfProtection(req, res, next) {
  const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
  if (safeMethods.has(req.method)) return next();

  const expected = req.session?.csrfToken;
  const received = req.get("x-csrf-token");
  if (typeof expected !== "string" || typeof received !== "string") {
    return res.status(403).json({ message: "CSRF token tidak tersedia atau tidak valid." });
  }

  const expectedBuffer = Buffer.from(expected);
  const receivedBuffer = Buffer.from(received);
  if (expectedBuffer.length !== receivedBuffer.length || !timingSafeEqual(expectedBuffer, receivedBuffer)) {
    return res.status(403).json({ message: "CSRF token tidak valid. Muat ulang sesi Anda." });
  }
  next();
}

export function currentUser(req) {
  return publicUser(req.user);
}
