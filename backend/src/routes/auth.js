import { Router } from "express";
import { randomBytes } from "node:crypto";
import argon2 from "argon2";
import { z } from "zod";
import { prisma } from "../config/prisma.js";
import { authenticate } from "../middleware/auth.js";
import { asyncHandler, publicUser } from "../utils/http.js";

const router = Router();
const passwordSchema = z.string().min(8, "Password minimal 8 karakter.").max(128);
const optionalPhone = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().max(30).regex(/^\+?[0-9][0-9\s().-]{5,29}$/, "Nomor telepon tidak valid.").optional()
);

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.email().transform((value) => value.toLowerCase()),
  password: passwordSchema,
  role: z.enum(["CUSTOMER", "MITRA"]),
  businessName: z.string().trim().min(2).max(100).optional(),
  phone: optionalPhone,
  city: z.string().trim().max(80).optional()
}).superRefine((data, context) => {
  if (data.role === "MITRA" && !data.businessName) {
    context.addIssue({ code: "custom", path: ["businessName"], message: "Nama usaha wajib diisi untuk pendaftaran mitra." });
  }
});

const loginSchema = z.object({
  email: z.email().transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(128)
});

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => error ? reject(error) : resolve());
  });
}

router.get("/csrf", asyncHandler(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (!req.session.csrfToken) {
    req.session.csrfToken = randomBytes(32).toString("hex");
    await saveSession(req);
  }
  res.json({ csrfToken: req.session.csrfToken });
}));

router.post("/register", asyncHandler(async (req, res) => {
  const input = registerSchema.parse(req.body);
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) return res.status(409).json({ message: "Email sudah terdaftar." });

  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id });
  const status = input.role === "MITRA" ? "PENDING" : "ACTIVE";
  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: input.role,
        status
      }
    });

    if (input.role === "CUSTOMER") {
      await tx.customerProfile.create({ data: { userId: created.id, phone: input.phone, city: input.city } });
    } else {
      await tx.mitraProfile.create({
        data: {
          userId: created.id,
          businessName: input.businessName,
          phone: input.phone,
          city: input.city,
          verificationStatus: "PENDING"
        }
      });
    }
    return created;
  });

  res.status(201).json({
    message: input.role === "MITRA"
      ? "Pendaftaran berhasil. Akun mitra menunggu verifikasi admin."
      : "Registrasi berhasil. Silakan login.",
    user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status }
  });
}));

router.post("/login", asyncHandler(async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { customerProfile: true, mitraProfile: true }
  });

  const validPassword = user
    ? await argon2.verify(user.passwordHash, input.password).catch(() => false)
    : false;

  if (!user || !validPassword) {
    return res.status(401).json({ message: "Email atau password tidak sesuai." });
  }
  if (user.status === "SUSPENDED" || user.status === "REJECTED") {
    return res.status(403).json({ message: "Akun tidak dapat digunakan. Hubungi administrator." });
  }

  await regenerateSession(req);
  req.session.userId = user.id;
  req.session.csrfToken = randomBytes(32).toString("hex");
  await saveSession(req);

  res.json({ user: publicUser(user), csrfToken: req.session.csrfToken });
}));

router.get("/me", authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post("/logout", (req, res) => {
  if (!req.session) return res.json({ message: "Logout berhasil." });
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ message: "Tidak dapat mengakhiri sesi." });
    res.clearCookie("panggilaja.sid", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/"
    });
    res.json({ message: "Logout berhasil." });
  });
});

export default router;
