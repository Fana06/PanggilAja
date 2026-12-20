import test from "node:test";
import assert from "node:assert/strict";
import { applyBookingPrivacy } from "../src/utils/bookingPrivacy.js";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const MITRA_ID = "22222222-2222-4222-8222-222222222222";
const OTHER_MITRA_ID = "33333333-3333-4333-8333-333333333333";

const booking = (overrides = {}) => ({
  id: "44444444-4444-4444-8444-444444444444",
  customerId: CUSTOMER_ID,
  mitraId: MITRA_ID,
  status: "ACCEPTED",
  serviceAddress: "Jl. Kaliurang Km 5 No. 10",
  serviceCity: "Sleman",
  customer: { id: CUSTOMER_ID, name: "Alya", email: "alya@contoh.id", customerProfile: { phone: "0812" } },
  mitra: { id: MITRA_ID, name: "Budi", email: "budi@contoh.id", mitraProfile: { businessName: "Budi Bersih", gender: "MALE", phone: "0813" } },
  payment: { status: "VERIFIED", storageKey: "rahasia.png", originalName: "bukti.png", rejectionReason: null },
  ...overrides
});

test("Mitra tidak pernah menerima email Customer", () => {
  const result = applyBookingPrivacy(booking(), { id: MITRA_ID, role: "MITRA" });
  assert.equal(result.customer.email, undefined);
  assert.equal(result.customer.customerProfile, undefined);
});

test("Mitra melihat alamat & telepon Customer setelah menerima pesanan", () => {
  const result = applyBookingPrivacy(booking(), { id: MITRA_ID, role: "MITRA" });
  assert.equal(result.serviceAddress, "Jl. Kaliurang Km 5 No. 10");
  assert.equal(result.customer.phone, "0812");
  assert.equal(result.addressHidden, false);
});

test("Penawaran yang belum diterima menyembunyikan alamat & telepon Customer", () => {
  const offer = booking({ status: "PENDING", mitraId: null, mitra: null });
  const result = applyBookingPrivacy(offer, { id: OTHER_MITRA_ID, role: "MITRA" });
  assert.equal(result.serviceAddress, null);
  assert.equal(result.customer.phone, null);
  assert.equal(result.addressHidden, true);
  assert.equal(result.serviceCity, "Sleman");
});

test("Mitra hanya menerima status pembayaran, bukan metadata file", () => {
  const result = applyBookingPrivacy(booking(), { id: MITRA_ID, role: "MITRA" });
  assert.deepEqual(result.payment, { status: "VERIFIED" });
});

test("Customer tidak menerima email Mitra; telepon tampil setelah diterima", () => {
  const result = applyBookingPrivacy(booking(), { id: CUSTOMER_ID, role: "CUSTOMER" });
  assert.equal(result.mitra.email, undefined);
  assert.equal(result.mitra.phone, "0813");
  assert.deepEqual(result.mitra.mitraProfile, { businessName: "Budi Bersih", gender: "MALE" });
  assert.equal(result.payment.storageKey, undefined);
});

test("Telepon Mitra tidak tampil bila pesanan dibatalkan", () => {
  const result = applyBookingPrivacy(booking({ status: "CANCELLED" }), { id: CUSTOMER_ID, role: "CUSTOMER" });
  assert.equal(result.mitra.phone, null);
  assert.equal(result.contactVisible, false);
});

test("Mitra tanpa nomor telepon: kontak boleh tampil tetapi telepon kosong", () => {
  const withoutPhone = booking({
    mitra: { id: MITRA_ID, name: "Budi", email: "budi@contoh.id", mitraProfile: { businessName: "Budi Bersih", gender: "MALE", phone: null } }
  });
  const result = applyBookingPrivacy(withoutPhone, { id: CUSTOMER_ID, role: "CUSTOMER" });
  assert.equal(result.contactVisible, true);
  assert.equal(result.mitra.phone, null);
});

test("Admin melihat semua data kecuali lokasi file internal", () => {
  const result = applyBookingPrivacy(booking(), { id: "admin", role: "ADMIN" });
  assert.equal(result.customer.email, "alya@contoh.id");
  assert.equal(result.mitra.email, "budi@contoh.id");
  assert.equal(result.payment.storageKey, undefined);
});
