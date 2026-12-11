import { prisma } from "../config/prisma.js";

export async function writeAudit({ actorId, action, entityType, entityId, details }) {
  try {
    await prisma.auditLog.create({
      data: { actorId: actorId ?? null, action, entityType, entityId: entityId ?? null, details: details ?? null }
    });
  } catch (error) {
    // Audit failure must not break the primary operation, but remains visible in server logs.
    console.error("Audit log gagal disimpan:", error.message);
  }
}

export async function notifyUser(userId, title, message) {
  return prisma.notification.create({ data: { userId, title, message } });
}
