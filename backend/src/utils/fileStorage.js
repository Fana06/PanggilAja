import { mkdirSync, promises as fs } from "node:fs";
import { basename, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import multer from "multer";

const backendDirectory = resolve(fileURLToPath(new URL("../../", import.meta.url)));
export const uploadDirectory = resolve(process.env.UPLOAD_DIR || resolve(backendDirectory, "uploads"));
mkdirSync(uploadDirectory, { recursive: true });

const acceptedMimeTypes = new Map([
  [".pdf", "application/pdf"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"]
]);

const imageMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
// Foto yang diunggah customer (ulasan & bukti pembayaran) hanya boleh JPG/JPEG/PNG.
const customerPhotoMimeTypes = new Set(["image/jpeg", "image/png"]);
export const MAX_VERIFICATION_DOCUMENT_SIZE = 5 * 1024 * 1024;
export const MAX_CUSTOMER_PHOTO_SIZE = 5 * 1024 * 1024;
export const MAX_CUSTOMER_PHOTO_FILES = 5;

export function isAllowedFile(file, imagesOnly = false) {
  const extension = extname(file.originalname).toLowerCase();
  const expectedMime = acceptedMimeTypes.get(extension);
  return Boolean(expectedMime && expectedMime === file.mimetype && (!imagesOnly || imageMimeTypes.has(file.mimetype)));
}

export function isAllowedCustomerPhoto(file) {
  const extension = extname(file.originalname).toLowerCase();
  const expectedMime = acceptedMimeTypes.get(extension);
  return Boolean(expectedMime && expectedMime === file.mimetype && customerPhotoMimeTypes.has(file.mimetype));
}

function storage(imagesOnly) {
  return multer.diskStorage({
    destination: uploadDirectory,
    filename(req, file, callback) {
      const extension = extname(file.originalname).toLowerCase();
      callback(null, `${randomUUID()}${extension}`);
    }
  });
}

function createUploader({ imagesOnly = false, customerPhotosOnly = false, fileSize, files = 1 }) {
  return multer({
    storage: storage(imagesOnly),
    limits: { fileSize, files, fields: 12, parts: files + 12 },
    fileFilter(req, file, callback) {
      if (customerPhotosOnly && !isAllowedCustomerPhoto(file)) {
        return callback(Object.assign(new Error("Hanya foto berformat JPG, JPEG, atau PNG yang dapat diunggah."), { status: 400 }));
      }
      if (!isAllowedFile(file, imagesOnly)) {
        return callback(Object.assign(new Error("Format file tidak didukung."), { status: 400 }));
      }
      callback(null, true);
    }
  });
}

export const uploadVerificationDocument = createUploader({ fileSize: MAX_VERIFICATION_DOCUMENT_SIZE }).single("file");
export const uploadBookingPhotos = createUploader({ imagesOnly: true, fileSize: 5 * 1024 * 1024, files: 5 }).array("files", 5);
export const uploadReviewPhotos = createUploader({ imagesOnly: true, customerPhotosOnly: true, fileSize: MAX_CUSTOMER_PHOTO_SIZE, files: MAX_CUSTOMER_PHOTO_FILES }).array("files", MAX_CUSTOMER_PHOTO_FILES);
export const uploadPaymentProof = createUploader({ imagesOnly: true, customerPhotosOnly: true, fileSize: MAX_CUSTOMER_PHOTO_SIZE, files: 1 }).single("file");

export function safeOriginalName(filename) {
  return basename(filename.replace(/[\u0000-\u001f\u007f]/g, "").replace(/\\/g, "/")).slice(0, 180) || "file";
}

export function hasValidFileSignature(bytes, mimeType) {
  return mimeType === "application/pdf"
      ? bytes.subarray(0, 5).toString() === "%PDF-"
      : mimeType === "image/jpeg"
        ? bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
        : mimeType === "image/png"
          ? bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
          : mimeType === "image/webp"
            ? bytes.length >= 12 && bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP"
            : false;
}

export async function validateFileSignature(file) {
  const handle = await fs.open(file.path, "r");
  try {
    const header = Buffer.alloc(12);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    return hasValidFileSignature(header.subarray(0, bytesRead), file.mimetype);
  } finally {
    await handle.close();
  }
}

export function storagePath(storageKey) {
  if (typeof storageKey !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|webp)$/i.test(storageKey)) {
    const error = new Error("Storage key file tidak valid.");
    error.status = 404;
    throw error;
  }
  return resolve(uploadDirectory, storageKey);
}

export async function removeUploadedFiles(files = []) {
  await Promise.all(files.filter(Boolean).map(async (file) => {
    try { await fs.unlink(file.path); }
    catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }));
}

export async function removeStoredFile(storageKey) {
  const fullPath = storagePath(storageKey);
  try { await fs.unlink(fullPath); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
