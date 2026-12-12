export const DEFAULT_MITRA_BUSINESS_TYPE = "CLEANING";

export const MITRA_BUSINESS_TYPE_OPTIONS = Object.freeze([
  { value: "CLEANING", label: "Jasa Kebersihan", enabled: true },
  { value: "ERRAND", label: "Jasa Suruh", enabled: false }
]);

export const MITRA_BUSINESS_TYPE_LABELS = Object.freeze(
  Object.fromEntries(MITRA_BUSINESS_TYPE_OPTIONS.map(({ value, label }) => [value, label]))
);

export const REQUIRED_VERIFICATION_DOCUMENTS = Object.freeze([
  { type: "FORMULIR_PENDAFTARAN", label: "Formulir pendaftaran" },
  { type: "KTP", label: "Fotokopi KTP" },
  { type: "KK", label: "Fotokopi KK" },
  { type: "SKCK", label: "SKCK" },
  { type: "SURAT_SEHAT", label: "Surat sehat" }
]);

export const VERIFICATION_DOCUMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp";
export const MAX_VERIFICATION_DOCUMENT_SIZE = 5 * 1024 * 1024;

export function currentVerificationDocuments(documents = []) {
  const current = new Map();
  for (const document of documents) {
    const previous = current.get(document.documentType);
    if (!previous || new Date(document.createdAt) > new Date(previous.createdAt)) {
      current.set(document.documentType, document);
    }
  }
  return current;
}
