export const SEEDED_SERVICE_ID = "00000000-0000-4000-8000-000000000001";

export const DEFAULT_CLEANING_ADDONS = Object.freeze([
  {
    key: "bathroom",
    name: "Bersih kamar mandi dalam",
    description: "Pembersihan kamar mandi dalam.",
    unitQuantity: 1,
    unitPrice: "15000",
    additionalQuantity: 0,
    additionalPrice: "0",
    conditions: []
  },
  {
    key: "clothes",
    name: "Lipat atau rapikan baju",
    description: "Lipat atau rapikan pakaian.",
    unitQuantity: 15,
    unitPrice: "10000",
    additionalQuantity: 10,
    additionalPrice: "5000",
    conditions: []
  },
  {
    key: "dishes",
    name: "Cuci piring dan gelas",
    description: "Cuci piring dan gelas yang tersedia.",
    unitQuantity: 10,
    unitPrice: "5000",
    additionalQuantity: 10,
    additionalPrice: "3000",
    conditions: []
  },
  {
    key: "bedding",
    name: "Ganti sprei",
    description: "Ganti satu set sprei.",
    unitQuantity: 1,
    unitPrice: "5000",
    additionalQuantity: 0,
    additionalPrice: "0",
    conditions: []
  }
]);

export async function provisionDefaultAddons(prisma, { actorId = null } = {}) {
  const created = [];
  const skipped = [];
  for (const addon of DEFAULT_CLEANING_ADDONS) {
    const existing = await prisma.serviceAddon.findUnique({ where: { key: addon.key } });
    if (existing) {
      skipped.push(addon.key);
      continue;
    }
    const row = await prisma.serviceAddon.create({ data: addon });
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
  return { created, skipped };
}
