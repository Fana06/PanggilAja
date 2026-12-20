export const SEEDED_SERVICE_ID = "00000000-0000-4000-8000-000000000001";

export const DEFAULT_CLEANING_ADDONS = Object.freeze([
  {
    key: "bathroom",
    name: "Bersih kamar mandi dalam",
    description: "Pembersihan lantai, kloset, wastafel, dan dinding sejangkauan tangan pada kamar mandi dalam.",
    unitQuantity: 1,
    unitPrice: "15000",
    additionalQuantity: 0,
    additionalPrice: "0",
    conditions: [
      "Cakupan: lantai, kloset, wastafel, dan dinding sejangkauan tangan.",
      "Khusus kamar mandi dalam (bukan kamar mandi bersama)."
    ]
  },
  {
    key: "clothes",
    name: "Lipat atau rapikan baju",
    description: "Melipat dan merapikan hingga 15 potong pakaian bersih (+Rp5.000 per 10 potong berikutnya).",
    unitQuantity: 15,
    unitPrice: "10000",
    additionalQuantity: 10,
    additionalPrice: "5000",
    conditions: [
      "+Rp5.000 per 10 potong berikutnya.",
      "Hanya baju yang sudah bersih."
    ]
  },
  {
    key: "dishes",
    name: "Cuci piring dan gelas",
    description: "Mencuci hingga 10 item piring/gelas (+Rp3.000 per 10 item berikutnya).",
    unitQuantity: 10,
    unitPrice: "5000",
    additionalQuantity: 10,
    additionalPrice: "3000",
    conditions: [
      "+Rp3.000 per 10 item berikutnya.",
      "Sendok dan garpu tidak dihitung.",
      "Panci atau wajan dihitung 2 item."
    ]
  },
  {
    key: "bedding",
    name: "Ganti sprei",
    description: "Mengganti dan memasang 1 set sprei baru yang disediakan pelanggan.",
    unitQuantity: 1,
    unitPrice: "5000",
    additionalQuantity: 0,
    additionalPrice: "0",
    conditions: [
      "Sprei disediakan pelanggan."
    ]
  }
]);

export async function provisionDefaultAddons(prisma, { actorId = null, forceSync = false } = {}) {
  const created = [];
  const updated = [];
  const skipped = [];
  for (const addon of DEFAULT_CLEANING_ADDONS) {
    const existing = await prisma.serviceAddon.findUnique({ where: { key: addon.key } });
    if (existing) {
      const needsConditionFill = !Array.isArray(existing.conditions) || existing.conditions.length === 0;
      if (forceSync || needsConditionFill) {
        await prisma.serviceAddon.update({
          where: { id: existing.id },
          data: forceSync
            ? {
                name: addon.name,
                description: addon.description,
                unitQuantity: addon.unitQuantity,
                unitPrice: addon.unitPrice,
                additionalQuantity: addon.additionalQuantity,
                additionalPrice: addon.additionalPrice,
                conditions: [...addon.conditions]
              }
            : {
                description: addon.description,
                conditions: [...addon.conditions]
              }
        });
        updated.push(addon.key);
        await prisma.auditLog.create({
          data: {
            actorId,
            action: "ADDON_UPDATED",
            entityType: "ServiceAddon",
            entityId: existing.id,
            details: `Sinkronisasi ketentuan Proposal add-on: ${existing.key}`
          }
        });
      } else {
        skipped.push(addon.key);
      }
      continue;
    }
    const row = await prisma.serviceAddon.create({ data: { ...addon, conditions: [...addon.conditions] } });
    created.push(row.key);
    await prisma.auditLog.create({
      data: {
        actorId,
        action: "ADDON_CREATED",
        entityType: "ServiceAddon",
        entityId: row.id,
        details: `Provision add-on standar: ${row.key}`
      }
    });
  }
  return { created, updated, skipped };
}
