CREATE TYPE "MitraGender" AS ENUM ('MALE', 'FEMALE');
CREATE TYPE "BookingOfferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED');
ALTER TYPE "BookingStatus" ADD VALUE 'EXPIRED';

ALTER TABLE "mitra_profiles" ADD COLUMN "gender" "MitraGender";
ALTER TABLE "bookings" ADD COLUMN "serviceCity" VARCHAR(80);

CREATE TABLE "booking_offers" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" UUID NOT NULL,
  "mitraId" UUID NOT NULL,
  "status" "BookingOfferStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "respondedAt" TIMESTAMPTZ(6),
  CONSTRAINT "booking_offers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "booking_offers_bookingId_mitraId_key" ON "booking_offers"("bookingId", "mitraId");
CREATE INDEX "booking_offers_mitraId_status_createdAt_idx" ON "booking_offers"("mitraId", "status", "createdAt");
CREATE INDEX "booking_offers_bookingId_status_idx" ON "booking_offers"("bookingId", "status");

ALTER TABLE "booking_offers" ADD CONSTRAINT "booking_offers_bookingId_fkey"
  FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_offers" ADD CONSTRAINT "booking_offers_mitraId_fkey"
  FOREIGN KEY ("mitraId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
