import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  MAX_VERIFICATION_DOCUMENT_SIZE,
  removeUploadedFiles,
  uploadVerificationDocument
} from "../src/utils/fileStorage.js";

async function uploadFile(file) {
  const server = createServer((req, res) => {
    uploadVerificationDocument(req, res, async (error) => {
      if (error) {
        res.writeHead(error.status || 400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ code: error.code || "INVALID_FILE", message: error.message }));
        return;
      }
      await removeUploadedFiles([req.file]);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ size: req.file.size }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  try {
    const form = new FormData();
    form.set("file", new Blob([file.content], { type: file.mimeType }), file.name);
    return await fetch(`http://127.0.0.1:${port}/upload`, { method: "POST", body: form });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

test("verification upload middleware accepts files within 5 MB and rejects oversized or unsupported files", async () => {
  const acceptedResponse = await uploadFile({
    name: "application.pdf",
    mimeType: "application/pdf",
    content: Buffer.alloc(MAX_VERIFICATION_DOCUMENT_SIZE)
  });
  assert.equal(acceptedResponse.status, 200);
  assert.equal((await acceptedResponse.json()).size, MAX_VERIFICATION_DOCUMENT_SIZE);

  const oversizedResponse = await uploadFile({
    name: "oversized.pdf",
    mimeType: "application/pdf",
    content: Buffer.alloc(MAX_VERIFICATION_DOCUMENT_SIZE + 1)
  });
  assert.equal(oversizedResponse.status, 400);
  assert.equal((await oversizedResponse.json()).code, "LIMIT_FILE_SIZE");

  const unsupportedResponse = await uploadFile({
    name: "document.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    content: Buffer.from("unsupported")
  });
  assert.equal(unsupportedResponse.status, 400);
  assert.equal((await unsupportedResponse.json()).message, "Format file tidak didukung.");
});
