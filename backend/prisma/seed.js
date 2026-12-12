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

  const services = [
    { title: "Pembersihan Rumah Rutin", description: "Menyapu, mengepel, mengelap permukaan, dan merapikan ruang utama sesuai cakupan yang disepakati.", price: "150000", estimatedMinutes: 120, categoryId: category.id },
    { title: "Deep Cleaning Kamar Mandi", description: "Pembersihan mendalam pada lantai, dinding, kloset, wastafel, dan kerak ringan kamar mandi.", price: "100000", estimatedMinutes: 90, categoryId: category.id },
    { title: "Cuci Sofa dan Kasur", description: "Pembersihan kain sofa atau kasur dengan vacuum dan perlakuan noda ringan.", price: "175000", estimatedMinutes: 120, categoryId: category.id },
    { title: "Pembersihan Pasca Renovasi", description: "Membersihkan debu konstruksi pada lantai, permukaan, dan area dalam ruang setelah renovasi.", price: "300000", estimatedMinutes: 240, categoryId: category.id },
    { title: "Pembersihan Kantor", description: "Menyapu, mengepel, membersihkan meja dan area kerja, serta mengosongkan tempat sampah.", price: "250000", estimatedMinutes: 180, categoryId: category.id }
  ];

  for (const service of services) {
    const existing = await prisma.service.findFirst({ where: { mitraId: mitra.id, title: service.title } });
    if (existing) {
      await prisma.service.update({ where: { id: existing.id }, data: { ...service, isActive: true } });
    } else {
      await prisma.service.create({ data: { ...service, mitraId: mitra.id } });
    }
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
