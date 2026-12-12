import { z } from "zod";

export const AVAILABLE_MITRA_BUSINESS_TYPES = Object.freeze(["CLEANING"]);
export const registerableMitraBusinessTypeSchema = z.enum(AVAILABLE_MITRA_BUSINESS_TYPES).default("CLEANING");

export const REQUIRED_VERIFICATION_DOCUMENTS = Object.freeze([
  { type: "FORMULIR_PENDAFTARAN", label: "Formulir pendaftaran" },
  { type: "KTP", label: "Fotokopi KTP" },
  { type: "KK", label: "Fotokopi KK" },
  { type: "SKCK", label: "SKCK" },
  { type: "SURAT_SEHAT", label: "Surat sehat" }
]);

export const REQUIRED_VERIFICATION_DOCUMENT_TYPES = Object.freeze(
  REQUIRED_VERIFICATION_DOCUMENTS.map(({ type }) => type)
);

export function isAvailableMitraBusinessType(type) {
  return AVAILABLE_MITRA_BUSINESS_TYPES.includes(type);
}

export function missingRequiredVerificationDocuments(documents = []) {
  const uploadedTypes = new Set(documents.map(({ documentType }) => documentType));
  return REQUIRED_VERIFICATION_DOCUMENTS.filter(({ type }) => !uploadedTypes.has(type));
}
