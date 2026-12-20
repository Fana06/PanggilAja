import test from "node:test";
import assert from "node:assert/strict";
import { auditLogQuerySchema, buildAuditLogWhere, jakartaDayRange } from "../src/utils/auditLogQuery.js";

test("query kosong menghasilkan halaman 1 tanpa filter", () => {
  const input = auditLogQuerySchema.parse({});
  assert.equal(input.page, 1);
  assert.deepEqual(buildAuditLogWhere(input), {});
});

test("string kosong dari form diperlakukan sebagai tidak ada filter", () => {
  const input = auditLogQuerySchema.parse({ q: "  ", action: "", entityType: "", from: "", to: "" });
  assert.deepEqual(buildAuditLogWhere(input), {});
});

test("rentang tanggal dibaca sebagai hari kalender WIB, tanggal akhir inklusif", () => {
  const range = jakartaDayRange("2026-12-01", "2026-12-20");
  assert.equal(range.gte.toISOString(), "2026-11-30T17:00:00.000Z");
  assert.equal(range.lt.toISOString(), "2026-12-20T17:00:00.000Z");
});

test("filter aksi, jenis data, tanggal, dan kata kunci digabung dengan AND", () => {
  const input = auditLogQuerySchema.parse({ action: "PAYMENT_VERIFIED", entityType: "PaymentProof", from: "2026-12-01", q: "budi" });
  const where = buildAuditLogWhere(input);
  assert.equal(where.AND.length, 4);
  assert.deepEqual(where.AND[0], { action: "PAYMENT_VERIFIED" });
  assert.deepEqual(where.AND[1], { entityType: "PaymentProof" });
  assert.ok(where.AND[2].createdAt.gte instanceof Date);
  assert.equal(where.AND[3].OR.length, 5);
});

test("input tidak valid ditolak (menjadi HTTP 400 lewat ZodError)", () => {
  assert.throws(() => auditLogQuerySchema.parse({ from: "20-12-2026" }));
  assert.throws(() => auditLogQuerySchema.parse({ from: "2026-12-20", to: "2026-12-01" }));
  assert.throws(() => auditLogQuerySchema.parse({ action: "DROP TABLE" }));
  assert.throws(() => auditLogQuerySchema.parse({ page: "0" }));
  assert.throws(() => auditLogQuerySchema.parse({ q: "x".repeat(101) }));
});
