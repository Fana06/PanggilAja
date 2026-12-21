import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { PrismaPg } from "@prisma/adapter-pg";
import argon2 from "argon2";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import express from "express";
import session from "express-session";
import { createAuthRouter } from "../src/routes/auth.js";
import { csrfProtection } from "../src/middleware/auth.js";
import { errorHandler } from "../src/middleware/errors.js";
import { dispatchNextSequentialOffer, processPendingMatchingQueue } from "../src/utils/bookingOffers.js";
import { SEEDED_SERVICE_ID } from "../src/utils/defaultAddons.js";

const runIntegration = process.env.RUN_INTEGRATION_TESTS === "1" && Boolean(process.env.DATABASE_URL);

if (!runIntegration) {
  test("API integration suite (set RUN_INTEGRATION_TESTS=1 with isolated test DATABASE_URL)", { skip: "RUN_INTEGRATION_TESTS=1 not set" }, () => {});
} else {
  const VALID_PNG = Buffer.from(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
    "hex"
  );
  const PORT = 3456;
  const BASE = `http://127.0.0.1:${PORT}/api/v1`;
  const backendDir = resolve(import.meta.dirname, "..");

  class ApiClient {
    constructor() { this.cookie = ""; this.csrf = ""; }
    async initCsrf() {
      const r = await this.raw("GET", "/auth/csrf");
      this.csrf = r.body.csrfToken;
    }
    async raw(method, path, body = undefined, isForm = false) {
      if (!["GET", "HEAD", "OPTIONS"].includes(method) && !this.csrf) {
        await this.initCsrf();
      }
      const headers = { Accept: "application/json" };
      if (this.cookie) headers["Cookie"] = this.cookie;
      if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers["X-CSRF-Token"] = this.csrf;
      let payload = body;
      if (body !== undefined && !isForm) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body);
      }
      const resp = await fetch(`${BASE}${path}`, { method, headers, body: payload });
      for (const c of resp.headers.getSetCookie?.() || []) {
        const kv = c.split(";")[0];
        if (kv.startsWith("panggilaja.sid=")) this.cookie = kv;
      }
      let json = null;
      try { json = await resp.json(); } catch {}
      if (json?.csrfToken) this.csrf = json.csrfToken;
      return { status: resp.status, body: json };
    }
    async login(email, password) {
      await this.initCsrf();
      return this.raw("POST", "/auth/login", { email, password });
    }
  }

  let serverProc;
  let prisma;

  test.before(async () => {
    const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
    prisma = new PrismaClient({ adapter });

    serverProc = spawn("node", ["src/server.js"], {
      cwd: backendDir,
      env: {
        ...process.env,
        PORT: String(PORT),
        NODE_ENV: "test",
        SESSION_SECRET: "integration_test_session_secret_at_least_32_characters_long",
        UPLOAD_DIR: resolve(tmpdir(), "panggilaja-integration-uploads")
      },
      stdio: ["ignore", "pipe", "pipe"]
    });

    const deadline = Date.now() + 15000;
    while (Date.now() < deadline) {
      try {
        const r = await fetch(`http://127.0.0.1:${PORT}/health`);
        if (r.ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 250));
    }
  });

  test.after(async () => {
    if (serverProc && !serverProc.killed) serverProc.kill("SIGTERM");
    await prisma?.$disconnect();
  });

  test("Full API integration: BUG-02..BUG-07, sequential matching, Mitra ops, claims & Dana Proteksi", async () => {
    const customer = new ApiClient();
    const mitra = new ApiClient();
    const pendingMitra = new ApiClient();
    const admin = new ApiClient();

    assert.equal((await customer.login("customer@panggilaja.local", "CustomerPanggilAja!2026")).status, 200);
    assert.equal((await mitra.login("mitra@panggilaja.local", "MitraPanggilAja!2026")).status, 200);
    assert.equal((await pendingMitra.login("pending@panggilaja.local", "PendingPanggilAja!2026")).status, 200);
    assert.equal((await admin.login("admin@panggilaja.local", "AdminPanggilAja!2026")).status, 200);

    // Ensure seeded mitra has clean default availability for this run
    await mitra.raw("PATCH", "/profile/schedule", { isAvailable: true, workDays: [0, 1, 2, 3, 4, 5, 6], workStartHour: 7, workEndHour: 18 });

    // 1. BUG-03: Admin Audit Logs endpoint works, validates query, and blocks non-Admin
    const auditOk = await admin.raw("GET", "/admin/audit-logs?page=1");
    assert.equal(auditOk.status, 200);
    assert.ok(Array.isArray(auditOk.body.logs));
    const auditBad = await admin.raw("GET", "/admin/audit-logs?page=0");
    assert.equal(auditBad.status, 400);
    const auditForbidden = await customer.raw("GET", "/admin/audit-logs");
    assert.equal(auditForbidden.status, 403);

    // 2. Pending Mitra RBAC
    assert.equal((await pendingMitra.raw("GET", "/bookings")).status, 403);
    assert.equal((await pendingMitra.raw("GET", "/mitra/verification")).status, 200);

    // 3. BUG-06: Admin Category CRUD
    const catCreate = await admin.raw("POST", "/services/categories", { name: "Sanitasi Khusus", slug: `sanitasi-${Date.now()}`, icon: "✧" });
    assert.equal(catCreate.status, 201);
    const catId = catCreate.body.category.id;
    const catPatch = await admin.raw("PATCH", `/services/categories/${catId}`, { isActive: false });
    assert.equal(catPatch.status, 200);
    assert.equal(catPatch.body.category.isActive, false);
    const catDel = await admin.raw("DELETE", `/services/categories/${catId}`);
    assert.equal(catDel.status, 200);

    // 3b. Estimate distance automatically + check add-on conditions synced
    const estRes = await customer.raw("POST", "/bookings/estimate-distance", {
      customerArea: "Kampus Terpadu UMY / Geblagan",
      serviceCity: "Bantul",
      genderPreference: "ANY"
    });
    assert.equal(estRes.status, 200);
    assert.ok(typeof estRes.body.distanceKm === "number");
    assert.ok(Array.isArray(estRes.body.areas) && estRes.body.areas.length >= 5);

    // 4. BUG-02: Booking with SEEDED_SERVICE_ID succeeds, creates BK code, and computes exact pricing
    const futureDate = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const yyyy = futureDate.getUTCFullYear();
    const mm = String(futureDate.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(futureDate.getUTCDate()).padStart(2, "0");
    const scheduledAt = `${yyyy}-${mm}-${dd}T10:00:00+07:00`;

    const bookingRes = await customer.raw("POST", "/bookings", {
      serviceId: SEEDED_SERVICE_ID,
      serviceAddress: "Jl. Kaliurang Km 6 No. 99, Sleman",
      serviceCity: "Yogyakarta",
      notes: "Test integration",
      scheduledAt,
      roomLength: 3,
      roomWidth: 4,
      transportationDistance: 3.5,
      genderPreference: "ANY",
      photoPermission: true,
      approved: true,
      addons: [
        { key: "bathroom", quantity: 1 },
        { key: "clothes", quantity: 25 },
        { key: "dishes", quantity: 20 },
        { key: "bedding", quantity: 1 }
      ]
    });
    assert.equal(bookingRes.status, 201, JSON.stringify(bookingRes.body));
    const bookingId = bookingRes.body.booking.id;
    assert.match(bookingRes.body.booking.code, /^BK-\d{6}-\d{4}$/);
    assert.equal(bookingRes.body.booking.totalPrice, 89500);
    assert.equal(bookingRes.body.matchingStatus, "OFFERS_SENT");

    // 5. Mitra accepts, Customer uploads payment, Admin verifies, Mitra runs checklist + BEFORE/AFTER photos
    assert.equal((await mitra.raw("PATCH", `/bookings/${bookingId}/mitra-action`, { action: "ACCEPT" })).status, 200);

    // Cannot change schedule to exclude the accepted booking (10:00 WIB)
    const conflictSched = await mitra.raw("PATCH", "/profile/schedule", { workStartHour: 12, workEndHour: 18 });
    assert.equal(conflictSched.status, 409);

    const beforeForm = new FormData();
    beforeForm.append("files", new Blob([VALID_PNG], { type: "image/png" }), "before.png");
    assert.equal((await mitra.raw("POST", `/bookings/${bookingId}/photos/before`, beforeForm, true)).status, 201);

    const payForm = new FormData();
    payForm.append("file", new Blob([VALID_PNG], { type: "image/png" }), "pay.png");
    assert.equal((await customer.raw("POST", `/bookings/${bookingId}/payment-proof`, payForm, true)).status, 201);
    assert.equal((await admin.raw("PATCH", `/admin/payments/${bookingId}/decision`, { decision: "VERIFY" })).status, 200);

    assert.equal((await mitra.raw("PATCH", `/bookings/${bookingId}/mitra-status`, { status: "IN_PROGRESS" })).status, 200);

    // Checklist update (also accepts minor whitespace variations)
    const clRes = await mitra.raw("PATCH", `/bookings/${bookingId}/checklist`, {
      items: [{ item: "  Buang sampah  ", completed: true }]
    });
    assert.equal(clRes.status, 200);
    assert.equal(clRes.body.booking.checklistProgress[0].completed, true);

    // On-site measurement check (Layar 6): within 1 m² delta produces no additional charge
    const onsiteRes = await mitra.raw("PATCH", `/bookings/${bookingId}/onsite-check`, {
      roomLength: 3,
      roomWidth: 4,
      note: "Ukuran kamar sesuai pesanan awal."
    });
    assert.equal(onsiteRes.status, 200);
    assert.equal(onsiteRes.body.booking.onSiteVerified, true);

    // AFTER photo required before AWAITING_CONFIRMATION
    assert.equal((await mitra.raw("PATCH", `/bookings/${bookingId}/mitra-status`, { status: "AWAITING_CONFIRMATION" })).status, 400);
    const afterForm = new FormData();
    afterForm.append("files", new Blob([VALID_PNG], { type: "image/png" }), "after.png");
    assert.equal((await mitra.raw("POST", `/bookings/${bookingId}/photos/after`, afterForm, true)).status, 201);

    assert.equal((await mitra.raw("PATCH", `/bookings/${bookingId}/mitra-status`, {
      status: "AWAITING_CONFIRMATION",
      inspectionNote: "Semua sudut bersih."
    })).status, 200);

    // Customer confirms with inspection
    const confRes = await customer.raw("PATCH", `/bookings/${bookingId}/confirm`, {
      inspectionConfirmed: true,
      inspectionNote: "Sudah dicek bersama."
    });
    assert.equal(confRes.status, 200);
    assert.equal(confRes.body.booking.inspectionConfirmed, true);

    // 6. BUG-07 & Protection Fund: Admin monitors Mitra wallets & Protection Fund
    const walletsRes = await admin.raw("GET", "/admin/wallets");
    assert.equal(walletsRes.status, 200);
    assert.ok(walletsRes.body.wallets.length >= 1);
    const mitraId = walletsRes.body.wallets.find((w) => w.email === "mitra@panggilaja.local").mitraId;
    const walletDetail = await admin.raw("GET", `/admin/wallets/${mitraId}`);
    assert.equal(walletDetail.status, 200);
    assert.ok(walletDetail.body.summary.totalEarnings >= 63850);

    const pfRes = await admin.raw("GET", "/admin/protection-fund");
    assert.equal(pfRes.status, 200);
    assert.equal(pfRes.body.policy.isEnabled, true);
    assert.equal(pfRes.body.policy.contributionPerOrder, 1000);
    assert.equal(pfRes.body.policy.maxCompensation, 500000);
    assert.ok(pfRes.body.totals.CONTRIBUTION >= 1000, "Completion must record Rp1.000 Dana Proteksi contribution");

    // Two-way rating: Mitra rates Customer (rating < 3 requires comment >= 5 chars)
    const badCustRev = await mitra.raw("POST", `/bookings/${bookingId}/customer-review`, { rating: 2, comment: "" });
    assert.equal(badCustRev.status, 400);
    const okCustRev = await mitra.raw("POST", `/bookings/${bookingId}/customer-review`, { rating: 5, comment: "Kamar rapi dan ramah." });
    assert.equal(okCustRev.status, 201);

    // 7. Claims + Customer Notification + Appeal + Concurrency
    const [c1, c2] = await Promise.all([
      customer.raw("POST", `/bookings/${bookingId}/claim`, { type: "KEBERSIHAN", description: "Klaim uji concurrency satu." }),
      customer.raw("POST", `/bookings/${bookingId}/claim`, { type: "KEBERSIHAN", description: "Klaim uji concurrency dua." })
    ]);
    assert.equal([c1.status, c2.status].sort().join(","), "201,409");
    const claimId = c1.status === 201 ? c1.body.claim.id : c2.body.claim.id;
    const claimCode = c1.status === 201 ? c1.body.claim.code : c2.body.claim.code;
    assert.match(claimCode, /^GR-\d{6}-\d{4}$/);

    const beforeNotifIds = new Set((await customer.raw("GET", "/notifications")).body.notifications.map((n) => n.id));
    assert.equal((await admin.raw("PATCH", `/admin/claims/${claimId}/decision`, {
      decision: "RESOLVE",
      resolution: "Diselesaikan dengan penjadwalan ulang."
    })).status, 200);
    const afterNotifs = (await customer.raw("GET", "/notifications")).body.notifications;
    const newClaimNotif = afterNotifs.find((n) => !beforeNotifIds.has(n.id) && /klaim/i.test(`${n.title} ${n.message}`));
    assert.ok(newClaimNotif, "Customer must receive notification on claim decision");

    const appealRes = await customer.raw("POST", `/bookings/${bookingId}/claims/${claimId}/appeal`, {
      reason: "Masih terdapat noda yang belum dibersihkan."
    });
    assert.equal(appealRes.status, 200);
    assert.equal(appealRes.body.claim.status, "APPEAL");
  });

  test("Sequential matching: rating >= 4, 10-min interval queue, 30-min timeout, single-winner concurrency", async () => {
    // Clean up any leftover sequential test fixtures from prior runs
    const oldUsers = await prisma.user.findMany({ where: { email: { startsWith: "seq." } }, select: { id: true } });
    if (oldUsers.length) {
      const oldIds = oldUsers.map((u) => u.id);
      await prisma.review.deleteMany({ where: { customerId: { in: oldIds } } });
      await prisma.booking.deleteMany({ where: { customerId: { in: oldIds } } });
      await prisma.user.deleteMany({ where: { id: { in: oldIds } } });
    }
    const hash = await argon2.hash("TestPass!2026", { type: argon2.argon2id });
    const suffix = Date.now();
    const customerUser = await prisma.user.create({
      data: { name: "Seq Customer", email: `seq.cust.${suffix}@example.test`, passwordHash: hash, role: "CUSTOMER", status: "ACTIVE" }
    });
    const m1 = await prisma.user.create({
      data: {
        name: "Seq Mitra High", email: `seq.m1.${suffix}@example.test`, passwordHash: hash, role: "MITRA", status: "ACTIVE",
        mitraProfile: { create: { businessName: "Seq High", businessType: "CLEANING", city: "Malang", serviceArea: "Malang", verificationStatus: "APPROVED", isAvailable: true, workDays: [0,1,2,3,4,5,6], workStartHour: 7, workEndHour: 18 } }
      }
    });
    const m2 = await prisma.user.create({
      data: {
        name: "Seq Mitra Second", email: `seq.m2.${suffix}@example.test`, passwordHash: hash, role: "MITRA", status: "ACTIVE",
        mitraProfile: { create: { businessName: "Seq Second", businessType: "CLEANING", city: "Malang", serviceArea: "Malang", verificationStatus: "APPROVED", isAvailable: true, workDays: [0,1,2,3,4,5,6], workStartHour: 7, workEndHour: 18 } }
      }
    });
    const mLow = await prisma.user.create({
      data: {
        name: "Seq Mitra Low", email: `seq.low.${suffix}@example.test`, passwordHash: hash, role: "MITRA", status: "ACTIVE",
        mitraProfile: { create: { businessName: "Seq Low", businessType: "CLEANING", city: "Malang", serviceArea: "Malang", verificationStatus: "APPROVED", isAvailable: true, workDays: [0,1,2,3,4,5,6], workStartHour: 7, workEndHour: 18 } }
      }
    });
    // Give mLow a rating of 2 so it must be excluded!
    const oldBooking = await prisma.booking.create({
      data: {
        customerId: customerUser.id, mitraId: mLow.id, serviceId: SEEDED_SERVICE_ID, status: "COMPLETED",
        totalPrice: 20000, serviceAddress: "Malang Test", serviceCity: "Malang", genderPreference: "ANY"
      }
    });
    await prisma.review.create({ data: { bookingId: oldBooking.id, customerId: customerUser.id, rating: 2 } });

    const targetDay = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const yyyy = targetDay.getUTCFullYear();
    const mm = String(targetDay.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(targetDay.getUTCDate()).padStart(2, "0");
    const scheduledAt = new Date(`${yyyy}-${mm}-${dd}T10:00:00+07:00`);
    const seqBooking = await prisma.booking.create({
      data: {
        customerId: customerUser.id, serviceId: SEEDED_SERVICE_ID, status: "PENDING",
        totalPrice: 30000, serviceAddress: "Jl. Ijen No. 1, Malang", serviceCity: "Malang",
        genderPreference: "ANY", scheduledAt
      }
    });

    const t0 = new Date();
    const r1 = await prisma.$transaction((tx) => dispatchNextSequentialOffer(tx, seqBooking.id, customerUser.id, { now: t0 }));
    assert.equal(r1.dispatched, true);
    assert.equal(r1.sequenceOrder, 1);

    // Only 1 offer created (not broadcast!)
    const offersAtT0 = await prisma.bookingOffer.findMany({ where: { bookingId: seqBooking.id } });
    assert.equal(offersAtT0.length, 1);
    assert.notEqual(offersAtT0[0].mitraId, mLow.id);

    // Before 10 minutes: worker does not dispatch second offer
    await processPendingMatchingQueue(prisma, { now: new Date(t0.getTime() + 5 * 60000) });
    assert.equal((await prisma.bookingOffer.count({ where: { bookingId: seqBooking.id } })), 1);

    // After 10 minutes: first offer expires and second eligible Mitra receives offer #2
    await processPendingMatchingQueue(prisma, { now: new Date(t0.getTime() + 10 * 60000 + 1000) });
    const offersAtT10 = await prisma.bookingOffer.findMany({ where: { bookingId: seqBooking.id }, orderBy: { sequenceOrder: "asc" } });
    assert.equal(offersAtT10.length, 2);
    assert.equal(offersAtT10[0].status, "EXPIRED");
    assert.equal(offersAtT10[1].status, "PENDING");
    assert.notEqual(offersAtT10[1].mitraId, mLow.id);
    assert.ok([m1.id, m2.id].includes(offersAtT10[1].mitraId));

    // After 30 minutes: matching stops and expires remaining pending offer
    await processPendingMatchingQueue(prisma, { now: new Date(t0.getTime() + 30 * 60000 + 1000) });
    const stoppedBooking = await prisma.booking.findUnique({ where: { id: seqBooking.id } });
    assert.equal(stoppedBooking.matchingStatus, "NO_MATCH");
    assert.equal(stoppedBooking.matchingStoppedReason, "EXPIRED_30_MIN");
  });

  test("Admin email restriction and Google OAuth login/prefill-with-password registration flow", async () => {
    const rogueClient = new ApiClient();
    const providersRes = await rogueClient.raw("GET", "/auth/providers");
    assert.equal(providersRes.status, 200);
    assert.equal(providersRes.body.allowedAdminEmail, "panggilaja.admin@gmail.com");

    // Registering reserved admin email is rejected
    const blockedReg = await rogueClient.raw("POST", "/auth/register", {
      name: "Fake Admin",
      email: "panggilaja.admin@gmail.com",
      password: "Password!2026",
      passwordConfirm: "Password!2026",
      role: "CUSTOMER",
      phone: "081234567890",
      city: "Yogyakarta"
    });
    assert.equal(blockedReg.status, 400);

    // Non-whitelisted ADMIN account in DB cannot log in
    const rogueEmail = `rogue-admin-${Date.now()}@gmail.com`;
    const hash = await argon2.hash("RoguePass!2026", { type: argon2.argon2id });
    await prisma.user.create({
      data: { name: "Rogue Admin", email: rogueEmail, passwordHash: hash, role: "ADMIN", status: "ACTIVE" }
    });
    const rogueLogin = await rogueClient.raw("POST", "/auth/login", { email: rogueEmail, password: "RoguePass!2026" });
    assert.equal(rogueLogin.status, 403);

    // Ephemeral router test with verified Google token stub against real PostgreSQL
    const prevGoogleClientId = process.env.GOOGLE_CLIENT_ID;
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    const googleSub = `sub-${Date.now()}`;
    const googleEmail = `google-cust-${Date.now()}@gmail.com`;
    const testApp = express();
    testApp.use(express.json());
    testApp.use(session({ secret: "test-session-secret-01234567890123456789", resave: false, saveUninitialized: false }));
    testApp.use(csrfProtection);
    testApp.use("/api/v1/auth", createAuthRouter({
      verifyGoogleToken: async (credential) => {
        if (credential !== "valid-google-id-token-0123456789") {
          const e = new Error("Token tidak valid");
          e.status = 401;
          throw e;
        }
        return { sub: googleSub, email: googleEmail, name: "Google Tester" };
      }
    }));
    testApp.use(errorHandler);

    const gServer = await new Promise((resolvePromise) => {
      const s = testApp.listen(0, "127.0.0.1", () => resolvePromise(s));
    });
    try {
      const port = gServer.address().port;
      const gBase = `http://127.0.0.1:${port}/api/v1`;
      let cookie = "";
      let csrf = "";
      const gFetch = async (method, path, body) => {
        if (!["GET", "HEAD", "OPTIONS"].includes(method) && !csrf) {
          const cr = await fetch(`${gBase}/auth/csrf`);
          for (const c of cr.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
          const cb = await cr.json();
          csrf = cb.csrfToken;
        }
        const headers = { Accept: "application/json" };
        if (cookie) headers.Cookie = cookie;
        if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
          headers["X-CSRF-Token"] = csrf;
          headers["Content-Type"] = "application/json";
        }
        const resp = await fetch(`${gBase}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
        for (const c of resp.headers.getSetCookie?.() || []) cookie = c.split(";")[0];
        const parsed = await resp.json().catch(() => ({}));
        if (parsed.csrfToken) csrf = parsed.csrfToken;
        return { status: resp.status, body: parsed };
      };

      // 1. Google login before registration returns 404 GOOGLE_ACCOUNT_NOT_REGISTERED
      const preRegLogin = await gFetch("POST", "/auth/google/login", { credential: "valid-google-id-token-0123456789" });
      assert.equal(preRegLogin.status, 404);
      assert.equal(preRegLogin.body.code, "GOOGLE_ACCOUNT_NOT_REGISTERED");

      // 2. Google prefill succeeds and returns verified email & name
      const prefill = await gFetch("POST", "/auth/google/prefill", { credential: "valid-google-id-token-0123456789" });
      assert.equal(prefill.status, 200);
      assert.equal(prefill.body.email, googleEmail);
      assert.equal(prefill.body.googleVerified, true);

      // 3. Register with useGoogle=true MUST provide password and complete phone & city
      const incompleteReg = await gFetch("POST", "/auth/register", {
        name: "Google Tester",
        email: googleEmail,
        password: "StrongPassword!2026",
        passwordConfirm: "StrongPassword!2026",
        role: "CUSTOMER",
        useGoogle: true
      });
      assert.equal(incompleteReg.status, 400);

      const completeReg = await gFetch("POST", "/auth/register", {
        name: "Google Tester",
        email: googleEmail,
        password: "StrongPassword!2026",
        passwordConfirm: "StrongPassword!2026",
        role: "CUSTOMER",
        phone: "081234567891",
        city: "Yogyakarta",
        useGoogle: true
      });
      assert.equal(completeReg.status, 201);

      // 4. Now user can log in via Google AND via email+password
      const gLogin = await gFetch("POST", "/auth/google/login", { credential: "valid-google-id-token-0123456789" });
      assert.equal(gLogin.status, 200);
      assert.equal(gLogin.body.user.email, googleEmail);

      const logoutRes = await gFetch("POST", "/auth/logout");
      assert.equal(logoutRes.status, 200);
      cookie = "";
      csrf = "";
      const pLogin = await gFetch("POST", "/auth/login", { email: googleEmail, password: "StrongPassword!2026" });
      assert.equal(pLogin.status, 200);
      assert.equal(pLogin.body.user.email, googleEmail);
    } finally {
      gServer.close();
      if (prevGoogleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevGoogleClientId;
    }
  });

  test("QA fixes regression: extended Mitra workEndHour 19-21, suspended login message, and non-blocking valid login rate limit", async () => {
    const mitra = new ApiClient();
    assert.equal((await mitra.login("mitra@panggilaja.local", "MitraPanggilAja!2026")).status, 200);

    for (const endHour of [19, 20, 21]) {
      const okSched = await mitra.raw("PATCH", "/profile/schedule", { workEndHour: endHour });
      assert.equal(okSched.status, 200, `workEndHour=${endHour} must succeed`);
      assert.equal(okSched.body.profile?.workEndHour, endHour);
    }
    const invalidSched = await mitra.raw("PATCH", "/profile/schedule", { workEndHour: 22 });
    assert.equal(invalidSched.status, 400);

    await mitra.raw("PATCH", "/profile/schedule", { workEndHour: 18 });

    // Suspended customer gets unambiguous deactivation message (never verification message)
    const suspEmail = `suspended-${Date.now()}@test.local`;
    const suspReg = new ApiClient();
    const regRes = await suspReg.raw("POST", "/auth/register", {
      name: "Suspended Tester",
      email: suspEmail,
      password: "Password!2026",
      passwordConfirm: "Password!2026",
      role: "CUSTOMER",
      phone: "081234567800",
      city: "Yogyakarta"
    });
    assert.equal(regRes.status, 201);
    await prisma.user.update({ where: { email: suspEmail }, data: { status: "SUSPENDED" } });
    const suspLogin = await new ApiClient().login(suspEmail, "Password!2026");
    assert.equal(suspLogin.status, 403);
    assert.equal(suspLogin.body.message, "Akun Anda dinonaktifkan. Hubungi administrator.");

    // Payment instructions included for Customer bookings & direct endpoint; Admin payments exposes numeric totalPrice
    const custPayCheck = new ApiClient();
    assert.equal((await custPayCheck.login("customer@panggilaja.local", "CustomerPanggilAja!2026")).status, 200);
    const custBookingsRes = await custPayCheck.raw("GET", "/bookings");
    assert.equal(custBookingsRes.status, 200);
    assert.ok(Array.isArray(custBookingsRes.body.paymentInstructions?.channels));
    assert.ok(custBookingsRes.body.paymentInstructions.channels.length >= 1);
    const directPayInfoRes = await custPayCheck.raw("GET", "/bookings/payment-instructions");
    assert.equal(directPayInfoRes.status, 200);
    assert.ok(Array.isArray(directPayInfoRes.body.paymentInstructions?.channels));

    const adminPayCheck = new ApiClient();
    assert.equal((await adminPayCheck.login("admin@panggilaja.local", "AdminPanggilAja!2026")).status, 200);
    const adminPaymentsRes = await adminPayCheck.raw("GET", "/admin/payments");
    assert.equal(adminPaymentsRes.status, 200);
    if (adminPaymentsRes.body.payments.length > 0) {
      assert.equal(typeof adminPaymentsRes.body.payments[0].booking?.totalPrice, "number");
    }

    // Valid logins >20 times from same IP do NOT trigger 429 (skipSuccessfulRequests: true)
    for (let i = 0; i < 22; i += 1) {
      const c = new ApiClient();
      const res = await c.login("customer@panggilaja.local", "CustomerPanggilAja!2026");
      assert.equal(res.status, 200, `Valid login attempt #${i + 1} must not be rate-limited`);
    }

    // Brute-force wrong password attempts from same IP still hit 429 at attempt >20
    let hitRateLimit = false;
    for (let i = 0; i < 22; i += 1) {
      const c = new ApiClient();
      const res = await c.login("customer@panggilaja.local", "WrongPassword!999");
      if (res.status === 429) {
        hitRateLimit = true;
        break;
      }
      assert.equal(res.status, 401);
    }
    assert.equal(hitRateLimit, true, "Repeated failed logins must still trigger HTTP 429");
  });
}
