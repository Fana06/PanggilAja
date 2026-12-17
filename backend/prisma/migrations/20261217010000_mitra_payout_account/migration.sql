-- Payout bank account kept apart from mitra_profiles so it is never exposed to customers.
CREATE TABLE "mitra_payout_accounts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "mitraId" UUID NOT NULL,
  "bankName" TEXT NOT NULL,
  "accountNumber" TEXT NOT NULL,
  "accountHolder" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mitra_payout_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "mitra_payout_accounts_mitraId_key" ON "mitra_payout_accounts"("mitraId");
ALTER TABLE "mitra_payout_accounts" ADD CONSTRAINT "mitra_payout_accounts_mitraId_fkey" FOREIGN KEY ("mitraId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Withdrawals created from now on reserve (debit) the balance at request time and
-- snapshot the destination account. Existing rows keep balanceReserved = false so
-- admin approval still debits them the old way.
ALTER TABLE "mitra_withdrawals"
  ADD COLUMN "balanceReserved" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "bankName" TEXT,
  ADD COLUMN "accountNumber" TEXT,
  ADD COLUMN "accountHolder" TEXT;

-- Link ledger rows to the withdrawal they belong to (request hold, refund, legacy payout).
ALTER TABLE "mitra_wallet_ledger" ADD COLUMN "withdrawalId" UUID;
CREATE INDEX "mitra_wallet_ledger_withdrawalId_idx" ON "mitra_wallet_ledger"("withdrawalId");
ALTER TABLE "mitra_wallet_ledger" ADD CONSTRAINT "mitra_wallet_ledger_withdrawalId_fkey" FOREIGN KEY ("withdrawalId") REFERENCES "mitra_withdrawals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
