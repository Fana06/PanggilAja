CREATE TYPE "MitraBusinessType" AS ENUM ('CLEANING', 'ERRAND');

ALTER TABLE "mitra_profiles"
ADD COLUMN "businessType" "MitraBusinessType" NOT NULL DEFAULT 'CLEANING';

ALTER TYPE "VerificationDocumentType" ADD VALUE 'FORMULIR_PENDAFTARAN';
ALTER TYPE "VerificationDocumentType" ADD VALUE 'KTP';
ALTER TYPE "VerificationDocumentType" ADD VALUE 'KK';
ALTER TYPE "VerificationDocumentType" ADD VALUE 'SKCK';
ALTER TYPE "VerificationDocumentType" ADD VALUE 'SURAT_SEHAT';
