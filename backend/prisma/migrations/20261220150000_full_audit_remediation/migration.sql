-- Additive enum values for BEFORE/AFTER job photos and Protection Fund ledger
ALTER TYPE "BookingPhotoType" ADD VALUE IF NOT EXISTS 'BEFORE';
ALTER TYPE "BookingPhotoType" ADD VALUE IF NOT EXISTS 'AFTER';

DO $$ BEGIN
  CREATE TYPE "ProtectionLedgerType" AS ENUM ('CONTRIBUTION', 'COMPENSATION', 'ADJUSTMENT');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Mitra work schedule and availability
ALTER TABLE "mitra_profiles"
  ADD COLUMN IF NOT EXISTS "isAvailable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "workDays" INTEGER[] NOT NULL DEFAULT ARRAY[0, 1, 2, 3, 4, 5, 6]::INTEGER[],
  ADD COLUMN IF NOT EXISTS "workStartHour" INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN IF NOT EXISTS "workEndHour" INTEGER NOT NULL DEFAULT 18;

-- Service category active status
ALTER TABLE "service_categories"
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;

-- Booking sequential matching state, checklist progress, and inspection
ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "matchingStartedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "matchingExpiresAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "matchingNextOfferAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "matchingStoppedReason" TEXT,
  ADD COLUMN IF NOT EXISTS "checklistProgress" JSONB,
  ADD COLUMN IF NOT EXISTS "inspectionConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "inspectionNote" TEXT,
  ADD COLUMN IF NOT EXISTS "inspectionAt" TIMESTAMPTZ(6);

CREATE INDEX IF NOT EXISTS "bookings_status_matchingStatus_matchingExpiresAt_idx"
  ON "bookings"("status", "matchingStatus", "matchingExpiresAt");

-- Booking offer sequential order & expiry
ALTER TABLE "booking_offers"
  ADD COLUMN IF NOT EXISTS "sequenceOrder" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMPTZ(6);

CREATE INDEX IF NOT EXISTS "booking_offers_status_expiresAt_idx"
  ON "booking_offers"("status", "expiresAt");

-- Protection fund policy & ledger
CREATE TABLE IF NOT EXISTS "protection_fund_policies" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "key" TEXT NOT NULL DEFAULT 'default',
  "isEnabled" BOOLEAN NOT NULL DEFAULT false,
  "contributionRate" DECIMAL(5,4) NOT NULL DEFAULT 0,
  "maxCompensation" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "protection_fund_policies_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "protection_fund_policies_key_key"
  ON "protection_fund_policies"("key");

INSERT INTO "protection_fund_policies" ("key", "isEnabled", "contributionRate", "maxCompensation", "notes")
VALUES ('default', false, 0, 0, 'Kebijakan kontribusi & kompensasi Dana Proteksi menunggu keputusan pemilik produk.')
ON CONFLICT ("key") DO NOTHING;

CREATE TABLE IF NOT EXISTS "protection_fund_ledger" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" UUID,
  "claimId" UUID,
  "actorId" UUID,
  "type" "ProtectionLedgerType" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "description" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "protection_fund_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "protection_fund_ledger_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "protection_fund_ledger_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "claims"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "protection_fund_ledger_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "protection_fund_ledger_createdAt_idx" ON "protection_fund_ledger"("createdAt");
CREATE INDEX IF NOT EXISTS "protection_fund_ledger_bookingId_idx" ON "protection_fund_ledger"("bookingId");
CREATE INDEX IF NOT EXISTS "protection_fund_ledger_claimId_idx" ON "protection_fund_ledger"("claimId");

-- Enforce single OPEN claim per booking and claim type at DB level
CREATE UNIQUE INDEX IF NOT EXISTS "claims_open_bookingId_type_key"
  ON "claims"("bookingId", "type")
  WHERE "status" = 'OPEN';
