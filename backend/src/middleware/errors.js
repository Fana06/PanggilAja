export function notFound(req, res) {
  res.status(404).json({ message: `Endpoint ${req.method} ${req.path} tidak ditemukan.` });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  console.error(`[${new Date().toISOString()}]`, error);
  if (error?.code === "P2002") {
    return res.status(409).json({ message: "Data tersebut sudah digunakan." });
  }
  if (error?.code === "P2025" || error?.code === "ENOENT") {
    return res.status(404).json({ message: "Data atau file tidak ditemukan." });
  }
  // Jaring pengaman: nilai yang tidak sesuai tipe kolom (mis. UUID tidak valid) adalah kesalahan input.
  if (error?.code === "P2023") {
    return res.status(400).json({ message: "Format data tidak valid." });
  }
  if (error?.name === "ZodError") {
    return res.status(400).json({ message: "Data tidak valid.", issues: error.issues });
  }
  if (error?.name === "MulterError") {
    const message = error.code === "LIMIT_FILE_SIZE"
      ? "Ukuran file maksimal 5 MB."
      : error.code === "LIMIT_FILE_COUNT"
        ? "Jumlah file melebihi batas yang diizinkan."
        : error.code === "LIMIT_UNEXPECTED_FILE"
          ? "Jumlah file melebihi batas atau nama field unggahan tidak sesuai."
          : "Unggahan file tidak valid.";
    return res.status(400).json({ message });
  }
  if (Number.isInteger(error?.status) && error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({ message: error.message });
  }
  return res.status(500).json({ message: "Terjadi kesalahan pada server." });
}
