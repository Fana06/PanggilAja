CREATE TYPE "BookingMatchingStatus" AS ENUM ('PENDING', 'OFFERS_SENT', 'NO_MATCH', 'FAILED');

ALTER TABLE "bookings"
ADD COLUMN "matchingStatus" "BookingMatchingStatus" NOT NULL DEFAULT 'PENDING';

UPDATE "bookings" AS booking
SET "matchingStatus" = 'OFFERS_SENT'
WHERE booking."mitraId" IS NOT NULL
   OR EXISTS (
     SELECT 1
     FROM "booking_offers" AS offer
     WHERE offer."bookingId" = booking."id"
   );

UPDATE "bookings"
SET "matchingStatus" = 'NO_MATCH'
WHERE "status" = 'PENDING'
  AND "matchingStatus" = 'PENDING';
