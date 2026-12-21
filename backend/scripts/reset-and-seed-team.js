import "dotenv/config";
import argon2 from "argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { DEFAULT_CLEANING_ADDONS, SEEDED_SERVICE_ID } from "../src/utils/defaultAddons.js";
import { ALLOWED_ADMIN_EMAIL } from "../src/utils/accountAccess.js";

if (!process.argv.includes("--confirm-reset")) {
  console.error("Dibatalkan: tambahkan flag --confirm-reset untuk mengosongkan database dan mengisi ulang akun uji tim.");
  process.exit(1);
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL belum diatur.");
  process.exit(1);
}

const initialPassword = process.env.INITIAL_ACCOUNT_PASSWORD;
if (!initialPassword || initialPassword.length < 8) {
  console.error("INITIAL_ACCOUNT_PASSWORD wajib diatur (minimal 8 karakter) dan tidak disimpan di kode sumber.");
  process.exit(1);
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

const TEAM_ACCOUNTS = [
  // 1. Admin resmi (satu-satunya email admin yang diizinkan di production)
  {
    name: "Administrator PanggilAja",
    email: ALLOWED_ADMIN_EMAIL,
    role: "ADMIN",
    status: "ACTIVE"
  },
  // 2-6. Mitra (mencakup semua status: ACTIVE, PENDING, REJECTED, SUSPENDED & gender: MALE, FEMALE)
  {
    name: "Amiludin Nazar Ali Ghufron",
    email: "amiludin.mitra@panggilaja.test",
    role: "MITRA",
    status: "ACTIVE",
    mitraProfile: {
      businessName: "Amiludin Jasa Kebersihan",
      description: "Layanan kebersihan kamar kos area Yogyakarta dan Sleman.",
      phone: "081210000001",
      address: "Jl. Kaliurang KM 5, Sleman",
      city: "Yogyakarta",
      serviceArea: "Yogyakarta, Sleman",
      gender: "MALE",
      isAvailable: true,
      workDays: [0, 1, 2, 3, 4, 5, 6],
      workStartHour: 7,
      workEndHour: 19,
      verificationStatus: "APPROVED"
    }
  },
  {
    name: "Dwi Setiawati",
    email: "dwi.mitra@panggilaja.test",
    role: "MITRA",
    status: "ACTIVE",
    mitraProfile: {
      businessName: "Dwi Jasa Kebersihan",
      description: "Mitra kebersihan kos putri & umum area Yogyakarta dan Bantul.",
      phone: "081210000002",
      address: "Jl. Parangtritis KM 4, Bantul",
      city: "Yogyakarta",
      serviceArea: "Yogyakarta, Bantul",
      gender: "FEMALE",
      isAvailable: true,
      workDays: [0, 1, 2, 3, 4, 5, 6],
      workStartHour: 8,
      workEndHour: 20,
      verificationStatus: "APPROVED"
    }
  },
  {
    name: "Muhammad Rizki Zulfauzi",
    email: "rizki.mitra@panggilaja.test",
    role: "MITRA",
    status: "PENDING",
    mitraProfile: {
      businessName: "Rizki Jasa Kebersihan",
      description: "Mitra baru menunggu verifikasi Admin.",
      phone: "081210000003",
      address: "Jl. Magelang KM 6, Sleman",
      city: "Sleman",
      serviceArea: "Sleman",
      gender: "MALE",
      isAvailable: true,
      workDays: [1, 2, 3, 4, 5, 6],
      workStartHour: 8,
      workEndHour: 17,
      verificationStatus: "PENDING"
    }
  },
  {
    name: "Rara Andini Batrisyia",
    email: "rara.mitra@panggilaja.test",
    role: "MITRA",
    status: "REJECTED",
    mitraProfile: {
      businessName: "Rara Jasa Kebersihan",
      description: "Pendaftaran mitra dengan status verifikasi ditolak untuk pengujian alur perbaikan berkas.",
      phone: "081210000004",
      address: "Jl. Bantul KM 5, Bantul",
      city: "Bantul",
      serviceArea: "Bantul",
      gender: "FEMALE",
      isAvailable: false,
      workDays: [1, 2, 3, 4, 5],
      workStartHour: 8,
      workEndHour: 17,
      verificationStatus: "REJECTED",
      rejectionReason: "Foto SKCK kurang terbaca dan dokumen Surat Sehat belum diunggah.",
      missingRequirements: ["SKCK", "SURAT_SEHAT"]
    }
  },
  {
    name: "Beby Ayu Verananda",
    email: "beby.mitra@panggilaja.test",
    role: "MITRA",
    status: "SUSPENDED",
    mitraProfile: {
      businessName: "Beby Jasa Kebersihan",
      description: "Akun mitra berstatus nonaktif/suspended untuk pengujian pembatasan akses.",
      phone: "081210000005",
      address: "Jl. Gejayan No. 18, Yogyakarta",
      city: "Yogyakarta",
      serviceArea: "Yogyakarta",
      gender: "FEMALE",
      isAvailable: false,
      workDays: [1, 2, 3, 4, 5],
      workStartHour: 8,
      workEndHour: 17,
      verificationStatus: "APPROVED"
    }
  },
  // 7-9. Customer (mencakup status ACTIVE dan SUSPENDED)
  {
    name: "Aquilla Faza Naufan",
    email: "aquilla.customer@panggilaja.test",
    role: "CUSTOMER",
    status: "ACTIVE",
    customerProfile: {
      phone: "081310000001",
      address: "Pogung Baru Blok E, Sleman, Yogyakarta",
      city: "Yogyakarta"
    }
  },
  {
    name: "Zaki Anis Fauzan",
    email: "zaki.customer@panggilaja.test",
    role: "CUSTOMER",
    status: "ACTIVE",
    customerProfile: {
      phone: "081310000002",
      address: "Seturan Raya No. 12, Sleman",
      city: "Sleman"
    }
  },
  {
    name: "Bintang Aulia Farhantifka",
    email: "bintang.customer@panggilaja.test",
    role: "CUSTOMER",
    status: "SUSPENDED",
    customerProfile: {
      phone: "081310000003",
      address: "Kasihan, Bantul",
      city: "Bantul"
    }
  }
];

async function main() {
  const passwordHash = await argon2.hash(initialPassword, { type: argon2.argon2id });

  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`
      TRUNCATE TABLE
        audit_logs,
        booking_offers,
        booking_photos,
        booking_status_history,
        bookings,
        claims,
        customer_profiles,
        mitra_payout_accounts,
        mitra_profiles,
        mitra_verification_documents,
        mitra_verification_events,
        mitra_wallet_ledger,
        mitra_wallets,
        mitra_withdrawals,
        notifications,
        payment_proofs,
        protection_fund_ledger,
        protection_fund_policies,
        reviews,
        service_addons,
        service_categories,
        services,
        user_sessions,
        users
      RESTART IDENTITY CASCADE
    `);

    const category = await tx.serviceCategory.create({
      data: { name: "Kebersihan", slug: "kebersihan", icon: "✦", isActive: true }
    });

    await tx.service.create({
      data: {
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
      await tx.serviceAddon.create({ data: addon });
    }

    await tx.protectionFundPolicy.create({
      data: {
        key: "default",
        isEnabled: true,
        contributionRate: "0",
        contributionPerOrder: "1000",
        maxCompensation: "500000",
        notes: "Proteksi Dasar gratis per pesanan (Proposal Week 14): iuran Rp1.000/pesanan dari porsi perusahaan, batas ganti rugi Rp500.000/kejadian."
      }
    });

    for (const account of TEAM_ACCOUNTS) {
      const created = await tx.user.create({
        data: {
          name: account.name,
          email: account.email,
          passwordHash,
          role: account.role,
          status: account.status
        }
      });

      if (account.role === "CUSTOMER" && account.customerProfile) {
        await tx.customerProfile.create({
          data: {
            userId: created.id,
            ...account.customerProfile
          }
        });
      }

      if (account.role === "MITRA" && account.mitraProfile) {
        const profile = await tx.mitraProfile.create({
          data: {
            userId: created.id,
            businessType: "CLEANING",
            ...account.mitraProfile
          }
        });

        await tx.mitraVerificationEvent.create({
          data: {
            mitraProfileId: profile.id,
            status: account.mitraProfile.verificationStatus,
            rejectionReason: account.mitraProfile.rejectionReason || null,
            missingRequirements: account.mitraProfile.missingRequirements || []
          }
        });

        if (account.mitraProfile.verificationStatus === "APPROVED") {
          await tx.mitraWallet.create({
            data: {
              mitraId: created.id,
              balance: "0"
            }
          });
        }
      }
    }
  });

  console.log(`Database berhasil dikosongkan dan diisi ulang dengan katalog + ${TEAM_ACCOUNTS.length} akun.`);
  for (const acc of TEAM_ACCOUNTS) {
    const extra = acc.mitraProfile ? ` (${acc.mitraProfile.gender}, verifikasi ${acc.mitraProfile.verificationStatus})` : "";
    console.log(`- [${acc.role}] ${acc.name} <${acc.email}> — ${acc.status}${extra}`);
  }
}

main()
  .catch((error) => {
    console.error("Reset & seed gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
