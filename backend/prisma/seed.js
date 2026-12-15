import "dotenv/config";
import argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL belum diatur. Salin backend/.env.example menjadi backend/.env.");
}

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL
});
const prisma = new PrismaClient({ adapter });

async function upsertUser({ name, email, password, role, status }) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  return prisma.user.upsert({
    where: { email },
    update: { name, passwordHash, role, status },
    create: { name, email, passwordHash, role, status }
  });
}

async function main() {
  const admin = await upsertUser({
    name: "Administrator PanggilAja",
    email: "admin@panggilaja.local",
    password: "AdminPanggilAja!2026",
    role: "ADMIN",
    status: "ACTIVE"
  });

  const mitra = await upsertUser({
    name: "Budi Santoso",
    email: "mitra@panggilaja.local",
    password: "MitraPanggilAja!2026",
    role: "MITRA",
    status: "ACTIVE"
  });
  await prisma.mitraProfile.upsert({
    where: { userId: mitra.id },
    update: { businessName: "Budi Jasa Kebersihan", description: "Tenaga kebersihan on-demand untuk rumah dan kantor.", phone: "081234567890", city: "Yogyakarta", serviceArea: "Yogyakarta dan sekitarnya", verificationStatus: "APPROVED" },
    create: { userId: mitra.id, businessName: "Budi Jasa Kebersihan", description: "Tenaga kebersihan on-demand untuk rumah dan kantor.", phone: "081234567890", city: "Yogyakarta", serviceArea: "Yogyakarta dan sekitarnya", verificationStatus: "APPROVED" }
  });

  const customer = await upsertUser({
    name: "Alya Putri",
    email: "customer@panggilaja.local",
    password: "CustomerPanggilAja!2026",
    role: "CUSTOMER",
    status: "ACTIVE"
  });
  await prisma.customerProfile.upsert({
    where: { userId: customer.id },
    update: { phone: "081298765432", address: "Sleman, Yogyakarta", city: "Yogyakarta" },
    create: { userId: customer.id, phone: "081298765432", address: "Sleman, Yogyakarta", city: "Yogyakarta" }
  });

  const pendingMitra = await upsertUser({
    name: "Rizky Pratama",
    email: "pending@panggilaja.local",
    password: "PendingPanggilAja!2026",
    role: "MITRA",
    status: "PENDING"
  });
  await prisma.mitraProfile.upsert({
    where: { userId: pendingMitra.id },
    update: { businessName: "Rizky Jasa Kebersihan", description: "Layanan kebersihan rumah sesuai kebutuhan customer.", phone: "081300000001", city: "Bantul", serviceArea: "Bantul", verificationStatus: "PENDING" },
    create: { userId: pendingMitra.id, businessName: "Rizky Jasa Kebersihan", description: "Layanan kebersihan rumah sesuai kebutuhan customer.", phone: "081300000001", city: "Bantul", serviceArea: "Bantul", verificationStatus: "PENDING" }
  });

  const category = await prisma.serviceCategory.upsert({
    where: { slug: "kebersihan" },
    update: { name: "Kebersihan", icon: "✦" },
    create: { name: "Kebersihan", slug: "kebersihan", icon: "✦" }
  });

  await prisma.service.upsert({
    where: { id: "00000000-0000-0000-0000-000000000001" },
    update: {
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
    },
    create: {
      id: "00000000-0000-0000-0000-000000000001",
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

  const addons = [
    { key: "bathroom", name: "Bersih kamar mandi dalam", description: "Pembersihan kamar mandi dalam.", unitQuantity: 1, unitPrice: "15000", additionalQuantity: 0, additionalPrice: "0" },
    { key: "clothes", name: "Lipat atau rapikan baju", description: "Lipat atau rapikan pakaian.", unitQuantity: 15, unitPrice: "10000", additionalQuantity: 10, additionalPrice: "5000" },
    { key: "dishes", name: "Cuci piring dan gelas", description: "Cuci piring dan gelas yang tersedia.", unitQuantity: 10, unitPrice: "5000", additionalQuantity: 10, additionalPrice: "3000" },
    { key: "bedding", name: "Ganti sprei", description: "Ganti satu set sprei.", unitQuantity: 1, unitPrice: "5000", additionalQuantity: 0, additionalPrice: "0" }
  ];
  for (const addon of addons) {
    await prisma.serviceAddon.upsert({ where: { key: addon.key }, update: addon, create: addon });
  }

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
