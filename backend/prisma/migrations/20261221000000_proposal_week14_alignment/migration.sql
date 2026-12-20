-- Proposal Week 14 alignment: additive columns, sequential feature codes, geolocation distance,
-- two-way reviews, 1x24h wallet settlement tracking, BI-FAST withdrawal fee metadata, and Dana Proteksi policy.

ALTER TABLE "customer_profiles"
  ADD COLUMN IF NOT EXISTS "areaLabel" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;

ALTER TABLE "mitra_profiles"
  ADD COLUMN IF NOT EXISTS "areaLabel" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION;

ALTER TABLE "bookings"
  ADD COLUMN IF NOT EXISTS "code" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "onSiteVerified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "onSiteAdjusted" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "onSiteAdjustmentNote" TEXT,
  ADD COLUMN IF NOT EXISTS "additionalPaymentDue" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "arrivedAt" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "customerLat" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "customerLng" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "customerArea" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "estimatedDistanceKm" DECIMAL(8,2),
  ADD COLUMN IF NOT EXISTS "distanceSource" VARCHAR(32);

ALTER TABLE "mitra_wallet_ledger"
  ADD COLUMN IF NOT EXISTS "availableAt" TIMESTAMPTZ(6);

ALTER TABLE "mitra_withdrawals"
  ADD COLUMN IF NOT EXISTS "code" VARCHAR(32),
  ADD COLUMN IF NOT EXISTS "transferFee" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "netAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "channel" VARCHAR(24) NOT NULL DEFAULT 'MANUAL';

ALTER TABLE "protection_fund_policies"
  ALTER COLUMN "isEnabled" SET DEFAULT true,
  ALTER COLUMN "maxCompensation" SET DEFAULT 500000,
  ADD COLUMN IF NOT EXISTS "contributionPerOrder" DECIMAL(12,2) NOT NULL DEFAULT 1000;

CREATE TABLE IF NOT EXISTS "customer_reviews" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" UUID NOT NULL,
  "mitraId" UUID NOT NULL,
  "customerId" UUID NOT NULL,
  "rating" INTEGER NOT NULL,
  "comment" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "customer_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "customer_reviews_bookingId_key" ON "customer_reviews"("bookingId");
CREATE INDEX IF NOT EXISTS "customer_reviews_customerId_createdAt_idx" ON "customer_reviews"("customerId", "createdAt");
CREATE INDEX IF NOT EXISTS "customer_reviews_mitraId_createdAt_idx" ON "customer_reviews"("mitraId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_bookingId_fkey') THEN
    ALTER TABLE "customer_reviews"
      ADD CONSTRAINT "customer_reviews_bookingId_fkey"
      FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_mitraId_fkey') THEN
    ALTER TABLE "customer_reviews"
      ADD CONSTRAINT "customer_reviews_mitraId_fkey"
      FOREIGN KEY ("mitraId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'customer_reviews_customerId_fkey') THEN
    ALTER TABLE "customer_reviews"
      ADD CONSTRAINT "customer_reviews_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Backfill sequential BK-YYMMDD-NNNN codes safely for existing rows missing a code
WITH numbered_bookings AS (
  SELECT
    b."id",
    'BK-' || to_char(b."createdAt" AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-' ||
      lpad((
        COALESCE((
          SELECT MAX((regexp_match(existing."code", '-(\d+)$'))[1]::int)
          FROM "bookings" existing
          WHERE existing."code" LIKE 'BK-' || to_char(b."createdAt" AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-%'
        ), 0)
        + ROW_NUMBER() OVER (
            PARTITION BY to_char(b."createdAt" AT TIME ZONE 'Asia/Jakarta', 'YYMMDD')
            ORDER BY b."createdAt", b."id"
          )
      )::text, 4, '0') AS generated_code
  FROM "bookings" b
  WHERE b."code" IS NULL
)
UPDATE "bookings" b
SET "code" = nb.generated_code
FROM numbered_bookings nb
WHERE b."id" = nb."id";

-- Backfill sequential CR-YYMMDD-NNNN codes & netAmount safely for existing withdrawals
WITH numbered_withdrawals AS (
  SELECT
    w."id",
    GREATEST(0, w."amount" - COALESCE(w."transferFee", 0)) AS computed_net,
    'CR-' || to_char(w."createdAt" AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-' ||
      lpad((
        COALESCE((
          SELECT MAX((regexp_match(existing."code", '-(\d+)$'))[1]::int)
          FROM "mitra_withdrawals" existing
          WHERE existing."code" LIKE 'CR-' || to_char(w."createdAt" AT TIME ZONE 'Asia/Jakarta', 'YYMMDD') || '-%'
        ), 0)
        + ROW_NUMBER() OVER (
            PARTITION BY to_char(w."createdAt" AT TIME ZONE 'Asia/Jakarta', 'YYMMDD')
            ORDER BY w."createdAt", w."id"
          )
      )::text, 4, '0') AS generated_code
  FROM "mitra_withdrawals" w
  WHERE w."code" IS NULL
)
UPDATE "mitra_withdrawals" w
SET "code" = nw.generated_code,
    "netAmount" = CASE WHEN w."netAmount" = 0 THEN nw.computed_net ELSE w."netAmount" END
FROM numbered_withdrawals nw
WHERE w."id" = nw."id";

CREATE UNIQUE INDEX IF NOT EXISTS "bookings_code_key" ON "bookings"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "mitra_withdrawals_code_key" ON "mitra_withdrawals"("code");

-- Populate default Proposal Week 14 conditions on seeded/existing add-ons only when still empty
UPDATE "service_addons"
SET
  "name" = 'Bersih kamar mandi dalam',
  "description" = 'Pembersihan lantai, kloset, wastafel, dan dinding sejangkauan tangan pada kamar mandi dalam.',
  "unitQuantity" = 1,
  "unitPrice" = 15000,
  "additionalQuantity" = 0,
  "additionalPrice" = 0,
  "conditions" = ARRAY['Cakupan: lantai, kloset, wastafel, dan dinding sejangkauan tangan.', 'Khusus kamar mandi dalam (bukan kamar mandi bersama).']
WHERE "key" = 'bathroom' AND COALESCE(array_length("conditions", 1), 0) = 0;

UPDATE "service_addons"
SET
  "name" = 'Lipat atau rapikan baju',
  "description" = 'Melipat dan merapikan hingga 15 potong pakaian bersih (+Rp5.000 per 10 potong berikutnya).',
  "unitQuantity" = 15,
  "unitPrice" = 10000,
  "additionalQuantity" = 10,
  "additionalPrice" = 5000,
  "conditions" = ARRAY['+Rp5.000 per 10 potong berikutnya.', 'Hanya baju yang sudah bersih.']
WHERE "key" = 'clothes' AND COALESCE(array_length("conditions", 1), 0) = 0;

UPDATE "service_addons"
SET
  "name" = 'Cuci piring dan gelas',
  "description" = 'Mencuci hingga 10 item piring/gelas (+Rp3.000 per 10 item berikutnya).',
  "unitQuantity" = 10,
  "unitPrice" = 5000,
  "additionalQuantity" = 10,
  "additionalPrice" = 3000,
  "conditions" = ARRAY['+Rp3.000 per 10 item berikutnya.', 'Sendok dan garpu tidak dihitung.', 'Panci atau wajan dihitung 2 item.']
WHERE "key" = 'dishes' AND COALESCE(array_length("conditions", 1), 0) = 0;

UPDATE "service_addons"
SET
  "name" = 'Ganti sprei',
  "description" = 'Mengganti dan memasang 1 set sprei baru yang disediakan pelanggan.',
  "unitQuantity" = 1,
  "unitPrice" = 5000,
  "additionalQuantity" = 0,
  "additionalPrice" = 0,
  "conditions" = ARRAY['Sprei disediakan pelanggan.']
WHERE "key" = 'bedding' AND COALESCE(array_length("conditions", 1), 0) = 0;

-- Activate Proposal Week 14 Dana Proteksi defaults if still at disabled prototype placeholder
UPDATE "protection_fund_policies"
SET
  "isEnabled" = true,
  "contributionPerOrder" = 1000,
  "maxCompensation" = 500000,
  "notes" = 'Proteksi Dasar gratis per pesanan (Proposal Week 14): iuran Rp1.000/pesanan dari porsi perusahaan, batas ganti rugi Rp500.000/kejadian.'
WHERE "key" = 'default'
  AND "isEnabled" = false
  AND "contributionRate" = 0
  AND "maxCompensation" = 0;
