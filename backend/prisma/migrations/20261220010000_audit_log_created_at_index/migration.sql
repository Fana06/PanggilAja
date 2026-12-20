-- Halaman Log Audit Admin selalu mengurutkan berdasarkan waktu terbaru.
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");
