// Seed hanya untuk lingkungan lokal/demo. Jangan pernah dijalankan pada database production.
export function seedBlockedReason(env = process.env) {
  if (env.NODE_ENV === "production") {
    return "Seed ditolak: NODE_ENV=production. Seed hanya boleh dijalankan pada database lokal atau demo.";
  }
  return null;
}

// Seed hanya membuat data yang belum ada. Data yang sudah ada (password, status, profil, katalog
// yang sudah diubah Admin) tidak pernah ditimpa.
export const createOnly = Object.freeze({});
