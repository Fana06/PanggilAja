const WIB_OFFSET_MS = 7 * 60 * 60000;

export function jakartaDateStamp(now = new Date()) {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS);
  const yy = String(wib.getUTCFullYear()).slice(-2);
  const mm = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(wib.getUTCDate()).padStart(2, "0");
  return `${yy}${mm}${dd}`;
}

/**
 * Menghasilkan kode berurutan harian sesuai Proposal Tabel 5.3:
 * FORMAT: {PREFIX}-YYMMDD-NNNN (reset ke 0001 setiap hari WIB).
 */
export async function nextFeatureCode(tx, { prefix, model, now = new Date() }) {
  const stamp = jakartaDateStamp(now);
  const base = `${prefix}-${stamp}-`;
  const lockKey = `code:${model}:${stamp}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text)::bigint)`;

  const delegate = tx[model];
  if (!delegate) throw new Error(`Model ${model} tidak mendukung pembuatan kode.`);

  const latest = await delegate.findFirst({
    where: { code: { startsWith: base } },
    orderBy: { code: "desc" },
    select: { code: true }
  });

  const lastSeq = latest?.code ? Number.parseInt(latest.code.split("-")[2] || "0", 10) : 0;
  const nextSeq = (Number.isFinite(lastSeq) ? lastSeq : 0) + 1;
  return `${base}${String(nextSeq).padStart(4, "0")}`;
}

export function buildOrderItemCodes(selectedAddons = [], now = new Date()) {
  const stamp = jakartaDateStamp(now);
  let kmIndex = 0;
  let aoIndex = 0;
  return selectedAddons.map((addon) => {
    const isBathroom = addon.key === "bathroom";
    if (isBathroom) {
      kmIndex += 1;
      return { ...addon, itemCode: `KM-${stamp}-${String(kmIndex).padStart(4, "0")}` };
    }
    aoIndex += 1;
    return { ...addon, itemCode: `AO-${stamp}-${String(aoIndex).padStart(4, "0")}` };
  });
}
