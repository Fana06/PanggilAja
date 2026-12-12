import test from "node:test";
import assert from "node:assert/strict";
import { hasValidFileSignature, safeOriginalName, storagePath } from "../src/utils/fileStorage.js";

test("file signature validation accepts the supported image and PDF headers", () => {
  assert.equal(hasValidFileSignature(Buffer.from("%PDF-1.7"), "application/pdf"), true);
  assert.equal(hasValidFileSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg"), true);
  assert.equal(hasValidFileSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), "image/png"), true);
  assert.equal(hasValidFileSignature(Buffer.from("RIFF0000WEBP"), "image/webp"), true);
  assert.equal(hasValidFileSignature(Buffer.from("<html>"), "image/png"), false);
});

test("storage paths reject user-controlled path traversal and original names are sanitized", () => {
  assert.throws(() => storagePath("../../secret.png"), /Storage key file tidak valid/);
  assert.equal(safeOriginalName("C:\\fakepath\\id-card.pdf"), "id-card.pdf");
});
