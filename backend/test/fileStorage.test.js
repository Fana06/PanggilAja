import test from "node:test";
import assert from "node:assert/strict";
import {
  hasValidFileSignature,
  isAllowedFile,
  MAX_VERIFICATION_DOCUMENT_SIZE,
  safeOriginalName,
  storagePath
} from "../src/utils/fileStorage.js";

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

test("verification upload policy allows only matched PDF and supported image extensions", () => {
  for (const [extension, mimeType] of [
    [".pdf", "application/pdf"],
    [".jpg", "image/jpeg"],
    [".jpeg", "image/jpeg"],
    [".png", "image/png"],
    [".webp", "image/webp"]
  ]) {
    assert.equal(isAllowedFile({ originalname: `document${extension}`, mimetype: mimeType }), true);
  }
  for (const [extension, mimeType] of [
    [".docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    [".zip", "application/zip"],
    [".exe", "application/octet-stream"],
    [".svg", "image/svg+xml"],
    [".gif", "image/gif"],
    [".heic", "image/heic"],
    [".pdf", "image/jpeg"],
    [".jpg", "application/pdf"]
  ]) {
    assert.equal(isAllowedFile({ originalname: `document${extension}`, mimetype: mimeType }), false);
  }
  assert.equal(isAllowedFile({ originalname: "document.pdf", mimetype: "application/pdf" }, true), false);
});

test("verification documents have a five megabyte per-file limit", () => {
  assert.equal(MAX_VERIFICATION_DOCUMENT_SIZE, 5 * 1024 * 1024);
});

test("customer photo uploads accept only matched JPG, JPEG, and PNG files", async () => {
  const { isAllowedCustomerPhoto, MAX_CUSTOMER_PHOTO_FILES, MAX_CUSTOMER_PHOTO_SIZE } = await import("../src/utils/fileStorage.js");
  assert.equal(MAX_CUSTOMER_PHOTO_FILES, 5);
  assert.equal(MAX_CUSTOMER_PHOTO_SIZE, 5 * 1024 * 1024);
  for (const [name, mimetype] of [["a.jpg", "image/jpeg"], ["a.JPEG", "image/jpeg"], ["a.png", "image/png"]]) {
    assert.equal(isAllowedCustomerPhoto({ originalname: name, mimetype }), true);
  }
  for (const [name, mimetype] of [
    ["a.webp", "image/webp"],
    ["a.pdf", "application/pdf"],
    ["a.gif", "image/gif"],
    ["a.heic", "image/heic"],
    ["a.png", "image/jpeg"],
    ["a.exe", "application/octet-stream"]
  ]) {
    assert.equal(isAllowedCustomerPhoto({ originalname: name, mimetype }), false);
  }
});
