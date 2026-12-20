import { z } from "zod";

const uuidSchema = z.uuid();

export function isUuid(value) {
  return uuidSchema.safeParse(value).success;
}

/**
 * Handler untuk router.param(): parameter URL yang bukan UUID langsung dijawab HTTP 400,
 * sebelum mencapai Prisma/PostgreSQL (yang akan gagal dan menghasilkan HTTP 500).
 */
export function uuidParam(message = "ID tidak valid.") {
  return (req, res, next, value) => isUuid(value)
    ? next()
    : res.status(400).json({ message });
}

/** Memasang validasi UUID untuk setiap nama parameter pada router. */
export function requireUuidParams(router, messages) {
  for (const [name, message] of Object.entries(messages)) {
    router.param(name, uuidParam(message));
  }
}
