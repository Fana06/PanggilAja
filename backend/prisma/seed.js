import "dotenv/config";
import argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { createOnly, seedBlockedReason } from "../src/utils/seedGuard.js";
import { DEFAULT_CLEANING_ADDONS, SEEDED_SERVICE_ID } from "../src/utils/defaultAddons.js";

const blockedReason = seedBlockedReason();
if (blockedReason) {
  console.error(blockedReason);
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL belum diatur. Salin backend/.env.example menjadi backend/.env.");
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL
});
const prisma = new PrismaClient({ adapter });

// Membuat akun demo bila belum ada. Akun yang sudah ada tidak diubah sama sekali
// (password, status, dan role tetap seperti di database).
async function ensureUser({ name, email, password, role, status }) {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Akun ${email} sudah ada, dilewati tanpa perubahan.`);
    return existing;
  }
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return prisma.user.create({ data: { name, email, passwordHash, role, status } });
}

async function main() {
  const admin = await ensureUser({
    name: "Administrator PanggilAja",
    email: "admin@panggilaja.local",
    password: "AdminPanggilAja!2026",
    role: "ADMIN",
    status: "ACTIVE"
  });

  const mitra = await ensureUser({
    name: "Budi Santoso",
    email: "mitra@panggilaja.local",
    password: "MitraPanggilAja!2026",
    role: "MITRA",
    status: "ACTIVE"
  });
  await prisma.mitraProfile.upsert({
    where: { userId: mitra.id },
    update: createOnly,
    create: {
      userId: mitra.id,
      businessName: "Budi Jasa Kebersihan",
      description: "Tenaga kebersihan on-demand untuk rumah dan kantor.",
      phone: "081234567890",
      city: "Yogyakarta",
      serviceArea: "Yogyakarta, Bantul, Sleman",
      areaLabel: "Tamantirto Selatan / Brajan",
      latitude: -7.8172,
      longitude: 110.3248,
      verificationStatus: "APPROVED"
    }
  });

  const customer = await ensureUser({
    name: "Alya Putri",
    email: "customer@panggilaja.local",
    password: "CustomerPanggilAja!2026",
    role: "CUSTOMER",
    status: "ACTIVE"
  });
  await prisma.customerProfile.upsert({
    where: { userId: customer.id },
    update: createOnly,
    create: {
      userId: customer.id,
      phone: "081298765432",
      address: "Jl. Geblagan, Tamantirto, Kasihan",
      city: "Yogyakarta",
      areaLabel: "Kampus Terpadu UMY / Geblagan",
      latitude: -7.8099,
      longitude: 110.3216
    }
  });

  const pendingMitra = await ensureUser({
    name: "Rizky Pratama",
    email: "pending@panggilaja.local",
    password: "PendingPanggilAja!2026",
    role: "MITRA",
    status: "PENDING"
  });
  await prisma.mitraProfile.upsert({
    where: { userId: pendingMitra.id },
    update: createOnly,
    create: { userId: pendingMitra.id, businessName: "Rizky Jasa Kebersihan", description: "Layanan kebersihan rumah sesuai kebutuhan customer.", phone: "081300000001", city: "Bantul", serviceArea: "Bantul", verificationStatus: "PENDING" }
  });

  const category = await prisma.serviceCategory.upsert({
    where: { slug: "kebersihan" },
    update: createOnly,
    create: { name: "Kebersihan", slug: "kebersihan", icon: "✦" }
  });

  await prisma.service.upsert({
    where: { id: SEEDED_SERVICE_ID },
    update: createOnly,
    create: {
      id: SEEDED_SERVICE_ID,
      title: "Bersih Kamar Kos",
      description: "Pembersihan kamar kos meliputi membuang sampah, merapikan tempat tidur dan meja, mengelap debu, menyapu, dan mengepel.",
      scope: "Kamar kos, kamar tidur, permukaan terlihat, lantai, dan barang yang tidak sensitif.",
      checklist: ["Buang sampah", "Rapikan tempat tidur", "Rapikan meja dan barang terlihat", "Elap permukaan debu", "Sapu lantai", "Mop lantai"],
      basePrice: "12500",
      areaRate: "2500",
      roundingIncrement: "500",
      price: "12500",
      estimatedMinutes: 90,
      isActive: true,
      categoryId: category.id
    }
  });

  for (const addon of DEFAULT_CLEANING_ADDONS) {
    await prisma.serviceAddon.upsert({ where: { key: addon.key }, update: createOnly, create: addon });
  }

  await prisma.protectionFundPolicy.upsert({
    where: { key: "default" },
    update: createOnly,
    create: {
      key: "default",
      isEnabled: true,
      contributionRate: "0",
      contributionPerOrder: "1000",
      maxCompensation: "500000",
      notes: "Proteksi Dasar gratis per pesanan (Proposal Week 14): iuran Rp1.000/pesanan dari porsi perusahaan, batas ganti rugi Rp500.000/kejadian."
    }
  });

  console.log("Seed selesai.");
  console.log("Admin:", admin.email);
  console.log("Mitra:", mitra.email);
  console.log("Customer:", customer.email);
  console.log("Mitra pending:", pendingMitra.email);
}

main()
  .catch((error) => {
    console.error("Seed gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
