import test from "node:test";
import assert from "node:assert/strict";
import {
  AVAILABLE_MITRA_BUSINESS_TYPES,
  isAvailableMitraBusinessType,
  missingRequiredVerificationDocuments,
  registerableMitraBusinessTypeSchema,
  REQUIRED_VERIFICATION_DOCUMENTS
} from "../src/utils/mitraRequirements.js";

test("only cleaning is available for Mitra registration", () => {
  assert.deepEqual(AVAILABLE_MITRA_BUSINESS_TYPES, ["CLEANING"]);
  assert.equal(isAvailableMitraBusinessType("CLEANING"), true);
  assert.equal(isAvailableMitraBusinessType("ERRAND"), false);
  assert.equal(registerableMitraBusinessTypeSchema.parse(undefined), "CLEANING");
  assert.equal(registerableMitraBusinessTypeSchema.safeParse("ERRAND").success, false);
});

test("required document completeness reports each missing type and counts each type once", () => {
  assert.deepEqual(missingRequiredVerificationDocuments([]), REQUIRED_VERIFICATION_DOCUMENTS);
  const uploaded = REQUIRED_VERIFICATION_DOCUMENTS.slice(0, 4).map(({ type }) => ({ documentType: type }));
  assert.deepEqual(missingRequiredVerificationDocuments(uploaded), [REQUIRED_VERIFICATION_DOCUMENTS[4]]);
  assert.deepEqual(missingRequiredVerificationDocuments([...uploaded, ...uploaded.slice(0, 1)]), [REQUIRED_VERIFICATION_DOCUMENTS[4]]);
  assert.deepEqual(missingRequiredVerificationDocuments(REQUIRED_VERIFICATION_DOCUMENTS.map(({ type }) => ({ documentType: type }))), []);
});
