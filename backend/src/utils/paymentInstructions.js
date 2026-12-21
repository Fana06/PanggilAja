export function getPaymentInstructions(env = process.env) {
  const bankName = String(env.PAYMENT_BANK_NAME || "").trim();
  const accountNumber = String(env.PAYMENT_ACCOUNT_NUMBER || "").trim();
  const accountHolder = String(env.PAYMENT_ACCOUNT_HOLDER || "").trim();
  const ewalletName = String(env.PAYMENT_EWALLET_NAME || "").trim();
  const ewalletNumber = String(env.PAYMENT_EWALLET_NUMBER || "").trim();
  const ewalletHolder = String(env.PAYMENT_EWALLET_HOLDER || "").trim();
  const qrisImageUrl = String(env.PAYMENT_QRIS_IMAGE_URL || "").trim();
  const qrisMerchant = String(env.PAYMENT_QRIS_MERCHANT || "").trim() || "PanggilAja Indonesia";

  const configuredChannels = [];
  if (bankName && accountNumber) {
    configuredChannels.push({
      type: "BANK",
      label: bankName,
      accountNumber,
      accountHolder: accountHolder || "PanggilAja Indonesia"
    });
  }
  if (ewalletName && ewalletNumber) {
    configuredChannels.push({
      type: "EWALLET",
      label: ewalletName,
      accountNumber: ewalletNumber,
      accountHolder: ewalletHolder || accountHolder || "PanggilAja Indonesia"
    });
  }

  const configured = configuredChannels.length > 0 || Boolean(qrisImageUrl);
  const channels = configured
    ? configuredChannels
    : [
        {
          type: "BANK",
          label: "BCA (Rekening Resmi — Simulasi)",
          accountNumber: "8840123456",
          accountHolder: "PanggilAja Indonesia"
        },
        {
          type: "EWALLET",
          label: "DANA / ShopeePay (Simulasi)",
          accountNumber: "081200000001",
          accountHolder: "PanggilAja Indonesia"
        }
      ];

  return {
    configured,
    isDemo: !configured,
    channels,
    qrisImageUrl: qrisImageUrl || null,
    qrisMerchant: qrisImageUrl ? qrisMerchant : null,
    note: String(env.PAYMENT_INSTRUCTION_NOTE || "").trim()
      || "Transfer sesuai total tagihan, cantumkan kode pesanan pada berita transfer, lalu unggah foto bukti pembayaran untuk verifikasi Admin."
  };
}
