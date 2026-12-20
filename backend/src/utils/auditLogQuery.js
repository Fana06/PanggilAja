import { z } from "zod";

export const AUDIT_LOG_PAGE_SIZE = 25;

const dateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD.")
  .refine((value) => !Number.isNaN(new Date(`${value}T00:00:00+07:00`).getTime()), "Tanggal tidak valid.");
const optionalText = (max) => z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().max(max).optional()
);

export const auditLogQuerySchema = z.object({
  q: optionalText(100),
  action: optionalText(80).pipe(z.string().regex(/^[A-Z_]+$/, "Aksi tidak valid.").optional()),
  entityType: optionalText(60).pipe(z.string().regex(/^[A-Za-z]+$/, "Jenis data tidak valid.").optional()),
  from: z.preprocess((value) => value === "" ? undefined : value, dateKey.optional()),
  to: z.preprocess((value) => value === "" ? undefined : value, dateKey.optional()),
  page: z.coerce.number().int().min(1).max(10000).default(1)
}).refine((input) => !input.from || !input.to || input.from <= input.to, {
  path: ["to"],
  message: "Tanggal akhir tidak boleh sebelum tanggal awal."
});

// Tanggal filter dibaca sebagai hari kalender WIB (UTC+7), sama seperti tampilan Admin.
export function jakartaDayRange(from, to) {
  const range = {};
  if (from) range.gte = new Date(`${from}T00:00:00+07:00`);
  if (to) {
    const end = new Date(`${to}T00:00:00+07:00`);
    end.setUTCDate(end.getUTCDate() + 1);
    range.lt = end;
  }
  return Object.keys(range).length ? range : undefined;
}

export function buildAuditLogWhere(input) {
  const and = [];
  if (input.action) and.push({ action: input.action });
  if (input.entityType) and.push({ entityType: input.entityType });
  const createdAt = jakartaDayRange(input.from, input.to);
  if (createdAt) and.push({ createdAt });
  if (input.q) {
    and.push({
      OR: [
        { action: { contains: input.q, mode: "insensitive" } },
        { entityId: { contains: input.q, mode: "insensitive" } },
        { details: { contains: input.q, mode: "insensitive" } },
        { actor: { is: { name: { contains: input.q, mode: "insensitive" } } } },
        { actor: { is: { email: { contains: input.q, mode: "insensitive" } } } }
      ]
    });
  }
  return and.length ? { AND: and } : {};
}
