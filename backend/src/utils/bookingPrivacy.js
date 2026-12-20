// Membatasi data pribadi Customer/Mitra pada respons pesanan sesuai peran yang melihat.
//
// - Admin melihat semua data (kecuali lokasi file internal).
// - Customer melihat nama usaha & nama Mitra; nomor telepon Mitra baru tampil setelah Mitra
//   menerima pesanan. Email Mitra tidak pernah dikirim.
// - Mitra melihat nama Customer. Alamat lengkap dan nomor telepon Customer hanya tampil bila
//   pesanan sudah diterima oleh Mitra tersebut. Selama masih berupa penawaran, Mitra hanya
//   melihat kota. Email Customer tidak pernah dikirim.

export const CONTACT_VISIBLE_STATUSES = ["ACCEPTED", "IN_PROGRESS", "AWAITING_CONFIRMATION", "COMPLETED"];

// Kolom relasi yang diambil dari database untuk respons pesanan.
export const bookingPartySelect = {
  customer: { select: { id: true, name: true, email: true, customerProfile: { select: { phone: true } } } },
  mitra: { select: { id: true, name: true, email: true, mitraProfile: { select: { businessName: true, gender: true, phone: true } } } }
};

function stripPaymentInternals(payment) {
  if (!payment) return payment;
  const { storageKey, ...rest } = payment;
  return rest;
}

export function canSeeCounterpartContact(booking) {
  return Boolean(booking.mitraId) && CONTACT_VISIBLE_STATUSES.includes(booking.status);
}

export function applyBookingPrivacy(booking, viewer) {
  const role = viewer?.role;
  if (role === "ADMIN") return { ...booking, payment: stripPaymentInternals(booking.payment) };

  const contactVisible = canSeeCounterpartContact(booking);

  if (role === "CUSTOMER" && booking.customerId === viewer.id) {
    const mitra = booking.mitra ? {
      id: booking.mitra.id,
      name: booking.mitra.name,
      phone: contactVisible ? booking.mitra.mitraProfile?.phone ?? null : null,
      mitraProfile: booking.mitra.mitraProfile ? {
        businessName: booking.mitra.mitraProfile.businessName,
        gender: booking.mitra.mitraProfile.gender
      } : null
    } : booking.mitra;
    return { ...booking, mitra, contactVisible, payment: stripPaymentInternals(booking.payment) };
  }

  if (role === "MITRA") {
    const assignedToViewer = booking.mitraId === viewer.id;
    const showContact = assignedToViewer && contactVisible;
    const customer = booking.customer ? {
      id: booking.customer.id,
      name: booking.customer.name,
      phone: showContact ? booking.customer.customerProfile?.phone ?? null : null
    } : booking.customer;
    return {
      ...booking,
      customer,
      serviceAddress: showContact ? booking.serviceAddress : null,
      customerLat: showContact ? booking.customerLat : null,
      customerLng: showContact ? booking.customerLng : null,
      addressHidden: !showContact,
      payment: booking.payment ? { status: booking.payment.status } : null
    };
  }

  // Peran/pemilik tidak dikenali: jangan kirim data pihak mana pun.
  return {
    ...booking,
    customer: booking.customer ? { id: booking.customer.id, name: booking.customer.name } : booking.customer,
    mitra: booking.mitra ? { id: booking.mitra.id, name: booking.mitra.name } : booking.mitra,
    serviceAddress: null,
    customerLat: null,
    customerLng: null,
    payment: booking.payment ? { status: booking.payment.status } : null
  };
}
