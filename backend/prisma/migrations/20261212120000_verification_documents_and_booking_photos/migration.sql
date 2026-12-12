CREATE TYPE "VerificationDocumentType" AS ENUM ('IDENTITY', 'BUSINESS', 'CERTIFICATE', 'PORTFOLIO', 'OTHER');
CREATE TYPE "BookingPhotoType" AS ENUM ('COMPLETION', 'REVIEW');

ALTER TABLE "mitra_profiles"
ADD COLUMN "missingRequirements" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "reviews"
ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE TABLE "mitra_verification_documents" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "mitraProfileId" UUID NOT NULL,
  "documentType" "VerificationDocumentType" NOT NULL,
  "originalName" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "mitra_verification_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "mitra_verification_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "mitraProfileId" UUID NOT NULL,
  "status" "VerificationStatus" NOT NULL,
  "rejectionReason" TEXT,
  "missingRequirements" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "mitra_verification_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "booking_photos" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "bookingId" UUID NOT NULL,
  "uploadedById" UUID NOT NULL,
  "reviewId" UUID,
  "photoType" "BookingPhotoType" NOT NULL,
  "originalName" TEXT NOT NULL,
  "storageKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "booking_photos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "mitra_verification_documents_storageKey_key" ON "mitra_verification_documents"("storageKey");
CREATE INDEX "mitra_verification_documents_mitraProfileId_documentType_createdAt_idx" ON "mitra_verification_documents"("mitraProfileId", "documentType", "createdAt");
CREATE INDEX "mitra_verification_events_mitraProfileId_createdAt_idx" ON "mitra_verification_events"("mitraProfileId", "createdAt");
CREATE UNIQUE INDEX "booking_photos_storageKey_key" ON "booking_photos"("storageKey");
CREATE INDEX "booking_photos_bookingId_photoType_createdAt_idx" ON "booking_photos"("bookingId", "photoType", "createdAt");
CREATE INDEX "booking_photos_reviewId_idx" ON "booking_photos"("reviewId");

ALTER TABLE "mitra_verification_documents"
ADD CONSTRAINT "mitra_verification_documents_mitraProfileId_fkey"
FOREIGN KEY ("mitraProfileId") REFERENCES "mitra_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "mitra_verification_events"
ADD CONSTRAINT "mitra_verification_events_mitraProfileId_fkey"
FOREIGN KEY ("mitraProfileId") REFERENCES "mitra_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_photos"
ADD CONSTRAINT "booking_photos_bookingId_fkey"
FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "booking_photos"
ADD CONSTRAINT "booking_photos_uploadedById_fkey"
FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "booking_photos"
ADD CONSTRAINT "booking_photos_reviewId_fkey"
FOREIGN KEY ("reviewId") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;
