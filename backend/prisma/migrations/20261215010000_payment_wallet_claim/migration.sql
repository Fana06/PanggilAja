CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');
CREATE TYPE "WalletTransactionType" AS ENUM ('EARNING', 'WITHDRAWAL', 'REFUND', 'ADJUSTMENT');
CREATE TYPE "WithdrawalStatus" AS ENUM ('PENDING', 'PAID', 'REJECTED', 'CANCELLED');
CREATE TYPE "ClaimStatus" AS ENUM ('OPEN', 'RESOLVED', 'APPEAL', 'CANCELLED');

CREATE TABLE "payment_proofs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" UUID NOT NULL,
  "uploadedById" UUID NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "originalName" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "rejectionReason" TEXT,
  "verifiedById" UUID,
  "verifiedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_proofs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "payment_proofs_bookingId_key" ON "payment_proofs"("bookingId");
CREATE UNIQUE INDEX "payment_proofs_storageKey_key" ON "payment_proofs"("storageKey");
CREATE INDEX "payment_proofs_status_createdAt_idx" ON "payment_proofs"("status","createdAt");
ALTER TABLE "payment_proofs" ADD CONSTRAINT "payment_proofs_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mitra_wallets" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "mitraId" UUID NOT NULL,
  "balance" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mitra_wallets_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mitra_wallets_mitraId_key" ON "mitra_wallets"("mitraId");
ALTER TABLE "mitra_wallets" ADD CONSTRAINT "mitra_wallets_mitraId_fkey" FOREIGN KEY ("mitraId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "mitra_wallet_ledger" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "walletId" UUID NOT NULL,
  "bookingId" UUID,
  "type" "WalletTransactionType" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "description" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mitra_wallet_ledger_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mitra_wallet_ledger_bookingId_key" ON "mitra_wallet_ledger"("bookingId");
CREATE INDEX "mitra_wallet_ledger_walletId_createdAt_idx" ON "mitra_wallet_ledger"("walletId","createdAt");
ALTER TABLE "mitra_wallet_ledger" ADD CONSTRAINT "mitra_wallet_ledger_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "mitra_wallets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mitra_wallet_ledger" ADD CONSTRAINT "mitra_wallet_ledger_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "mitra_withdrawals" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "walletId" UUID NOT NULL,
  "mitraId" UUID NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "status" "WithdrawalStatus" NOT NULL DEFAULT 'PENDING',
  "rejectionReason" TEXT,
  "processedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mitra_withdrawals_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "mitra_withdrawals_mitraId_createdAt_idx" ON "mitra_withdrawals"("mitraId","createdAt");
CREATE INDEX "mitra_withdrawals_status_createdAt_idx" ON "mitra_withdrawals"("status","createdAt");
ALTER TABLE "mitra_withdrawals" ADD CONSTRAINT "mitra_withdrawals_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "mitra_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "mitra_withdrawals" ADD CONSTRAINT "mitra_withdrawals_mitraId_fkey" FOREIGN KEY ("mitraId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "claims" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "code" TEXT NOT NULL,
  "bookingId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "type" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "status" "ClaimStatus" NOT NULL DEFAULT 'OPEN',
  "resolution" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "claims_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "claims_code_key" ON "claims"("code");
CREATE INDEX "claims_customerId_createdAt_idx" ON "claims"("customerId","createdAt");
CREATE INDEX "claims_bookingId_status_idx" ON "claims"("bookingId","status");
ALTER TABLE "claims" ADD CONSTRAINT "claims_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "claims" ADD CONSTRAINT "claims_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
