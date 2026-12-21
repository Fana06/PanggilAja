import "dotenv/config";
import express from "express";
import helmet from "helmet";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pg from "pg";
import { rateLimit } from "express-rate-limit";
import authRoutes from "./routes/auth.js";
import serviceRoutes from "./routes/services.js";
import bookingRoutes from "./routes/bookings.js";
import adminRoutes from "./routes/admin.js";
import dashboardRoutes from "./routes/dashboard.js";
import notificationRoutes from "./routes/notifications.js";
import profileRoutes from "./routes/profile.js";
import verificationRoutes from "./routes/verification.js";
import { csrfProtection } from "./middleware/auth.js";
import { errorHandler, notFound } from "./middleware/errors.js";
import { prisma } from "./config/prisma.js";
import { processPendingMatchingQueue } from "./utils/bookingOffers.js";

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret.length < 32 || sessionSecret.startsWith("replace-this")) {
  throw new Error("Atur SESSION_SECRET dengan nilai acak minimal 32 karakter; jangan gunakan nilai contoh.");
}

if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

const sessionPool = new Pool({ connectionString: process.env.DATABASE_URL });
const PgStore = connectPgSimple(session);
app.use(session({
  name: "panggilaja.sid",
  store: new PgStore({
    pool: sessionPool,
    tableName: "user_sessions",
    createTableIfMissing: false
  }),
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 8 * 60 * 60 * 1000,
    path: "/"
  }
}));

app.get("/health", async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok", service: "panggilaja-api", database: "connected" });
  } catch {
    res.status(503).json({ status: "error", service: "panggilaja-api", database: "disconnected" });
  }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Terlalu banyak percobaan. Coba lagi beberapa saat." }
});

const mutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) => ["GET", "HEAD", "OPTIONS"].includes(req.method),
  message: { message: "Terlalu banyak permintaan perubahan data. Coba lagi beberapa saat." }
});

app.use("/api/v1/auth/login", authLimiter);
app.use("/api/v1/auth/register", authLimiter);
app.use("/api/v1/auth/google/login", authLimiter);
app.use("/api/v1/auth/google/prefill", authLimiter);
app.use("/api/v1", mutationLimiter);
app.use("/api/v1", csrfProtection);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/services", serviceRoutes);
app.use("/api/v1/bookings", bookingRoutes);
app.use("/api/v1/admin", adminRoutes);
app.use("/api/v1/dashboard", dashboardRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/v1/profile", profileRoutes);
app.use("/api/v1/mitra/verification", verificationRoutes);
app.use(notFound);
app.use(errorHandler);

const server = app.listen(port, () => {
  console.log(`PanggilAja API berjalan di http://localhost:${port}`);
});

let matchingTimer = null;
let matchingRunning = false;
async function runMatchingTick() {
  if (matchingRunning) return;
  matchingRunning = true;
  try {
    await processPendingMatchingQueue(prisma);
  } catch (error) {
    console.error("Worker antrean matching gagal:", error);
  } finally {
    matchingRunning = false;
  }
}
if (process.env.NODE_ENV !== "test") {
  void runMatchingTick();
  matchingTimer = setInterval(() => { void runMatchingTick(); }, 15000);
  matchingTimer.unref?.();
}

async function shutdown(signal) {
  console.log(`${signal} diterima, menutup server...`);
  if (matchingTimer) clearInterval(matchingTimer);
  server.close(async () => {
    await prisma.$disconnect();
    await sessionPool.end();
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
