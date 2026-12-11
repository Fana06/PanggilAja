export function notFound(req, res) {
  res.status(404).json({ message: `Endpoint ${req.method} ${req.path} tidak ditemukan.` });
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  console.error(`[${new Date().toISOString()}]`, error);
  if (error?.code === "P2002") {
    return res.status(409).json({ message: "Data tersebut sudah digunakan." });
  }
  if (error?.code === "P2025") {
    return res.status(404).json({ message: "Data tidak ditemukan." });
  }
  if (error?.name === "ZodError") {
    return res.status(400).json({ message: "Data tidak valid.", issues: error.issues });
  }
  return res.status(500).json({ message: "Terjadi kesalahan pada server." });
}
