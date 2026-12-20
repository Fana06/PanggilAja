import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { provisionDefaultAddons } from "../src/utils/defaultAddons.js";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL belum diatur.");
}

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  if (dryRun) {
    const existing = await prisma.serviceAddon.findMany({ select: { key: true, name: true, isActive: true } });
    console.log("Dry-run add-on saat ini:", existing);
    return;
  }

  const result = await provisionDefaultAddons(prisma);
  console.log("Provisioning add-on selesai:", result);
}

main()
  .catch((error) => {
    console.error("Provisioning add-on gagal:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
