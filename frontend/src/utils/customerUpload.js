// Aturan unggah foto khusus customer (foto ulasan & bukti pembayaran).
// Harus sama dengan backend: backend/src/utils/fileStorage.js (uploadReviewPhotos, uploadPaymentProof).
export const CUSTOMER_PHOTO_RULES = {
  maxFiles: 5,
  maxSizeMb: 5,
  extensions: ["jpg", "jpeg", "png"],
  mimeTypes: ["image/jpeg", "image/png"]
};

export const CUSTOMER_PHOTO_ACCEPT = ".jpg,.jpeg,.png,image/jpeg,image/png";

const extensionMime = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

function fileExtension(name = "") {
  const match = /\.([a-z0-9]+)$/i.exec(name);
  return match ? match[1].toLowerCase() : "";
}

async function readHeader(file) {
  try {
    return new Uint8Array(await file.slice(0, 8).arrayBuffer());
  } catch {
    return new Uint8Array();
  }
}

function headerMatches(bytes, mimeType) {
  if (mimeType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === "image/png") {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return bytes.length >= 8 && png.every((value, index) => bytes[index] === value);
  }
  return false;
}

export function formatFileSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const fileKey = (file) => `${file.name}-${file.size}-${file.lastModified}`;

/**
 * Memeriksa file yang dipilih customer. File valid tetap ditambahkan selama masih ada slot,
 * sedangkan file yang ditolak dilaporkan satu per satu.
 */
export async function validateCustomerPhotos(selected, currentFiles = [], rules = CUSTOMER_PHOTO_RULES) {
  const accepted = [];
  const errors = [];
  const existing = new Set(currentFiles.map(fileKey));
  const maxBytes = rules.maxSizeMb * 1024 * 1024;
  let skippedForLimit = 0;

  for (const file of selected) {
    const extension = fileExtension(file.name);
    const expectedMime = extensionMime[extension];
    if (!expectedMime || !rules.extensions.includes(extension)) {
      errors.push(`${file.name}: hanya foto JPG, JPEG, atau PNG yang diperbolehkan.`);
      continue;
    }
    if (file.type && !rules.mimeTypes.includes(file.type)) {
      errors.push(`${file.name}: file ini bukan foto JPG/PNG.`);
      continue;
    }
    if (file.size <= 0) {
      errors.push(`${file.name}: file kosong.`);
      continue;
    }
    if (file.size > maxBytes) {
      errors.push(`${file.name}: ukuran ${formatFileSize(file.size)} melebihi batas ${rules.maxSizeMb} MB.`);
      continue;
    }
    if (!headerMatches(await readHeader(file), expectedMime)) {
      errors.push(`${file.name}: isi file bukan foto ${extension.toUpperCase()} yang valid.`);
      continue;
    }
    if (existing.has(fileKey(file))) continue;
    if (currentFiles.length + accepted.length >= rules.maxFiles) {
      skippedForLimit += 1;
      continue;
    }
    existing.add(fileKey(file));
    accepted.push(file);
  }

  if (skippedForLimit > 0) {
    errors.push(`Maksimal ${rules.maxFiles} foto. ${skippedForLimit} foto tidak ditambahkan.`);
  }
  return { accepted, errors };
}
