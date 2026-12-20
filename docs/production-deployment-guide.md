# Panduan Deployment & Keputusan Produk — PanggilAja

## 1. Ringkasan Perubahan Database & Migrasi
Migrasi baru `20261220150000_full_audit_remediation` bersifat **aditif dan non-destruktif**:
- Menambahkan nilai enum `BEFORE` dan `AFTER` pada `BookingPhotoType` (nilai lama `COMPLETION` dan `REVIEW` dipertahankan).
- Menambahkan `ProtectionLedgerType`, tabel `protection_fund_policies`, dan `protection_fund_ledger`.
- Menambahkan kolom jadwal kerja & ketersediaan pada `mitra_profiles` (`isAvailable=true`, `workDays=[0..6]`, `workStartHour=7`, `workEndHour=18`).
- Menambahkan kolom `isActive=true` pada `service_categories`.
- Menambahkan kolom antrean matching persisten, `checklistProgress`, dan inspeksi pada `bookings` serta `sequenceOrder` dan `expiresAt` pada `booking_offers`.
- Menambahkan partial unique index `claims_open_bookingId_type_key` pada `claims ("bookingId", "type") WHERE "status" = 'OPEN'`.

### Pemeriksaan Pra-Deploy (Read-Only)
Pastikan belum ada klaim `OPEN` duplikat di production sebelum menjalankan `db:deploy`:
```sql
SELECT "bookingId", "type", COUNT(*)
FROM "claims"
WHERE "status" = 'OPEN'
GROUP BY "bookingId", "type"
HAVING COUNT(*) > 1;
```

### Strategi Rollback
1. Restore snapshot database (`pg_dump` yang diambil sebelum deploy) apabila perlu rollback penuh.
2. Migrasi hanya menambahkan kolom/tabel/indeks baru dan tidak menghapus/mengubah data existing, sehingga rollback kode ke commit sebelumnya tetap aman selama kolom lama masih utuh.

## 2. Langkah Deployment Production (Debian 13 + Docker Compose + Nginx + Cloudflare Tunnel)
1. **Backup database dan volume unggahan terlebih dahulu** (jangan menghapus volume Docker).
2. Pull kode rilis yang disetujui ke server, build frontend (`npm run build`), dan build/restart image backend.
3. Generate Prisma Client dan jalankan migrasi (JANGAN jalankan `db:seed` di production):
   ```sh
   npm ci
   npm run db:generate
   npm run db:deploy
   ```
4. **Provisioning Add-on Katalog di Production (Idempotent & Ter-audit):**
   - Opsi A (Disarankan melalui UI): Login sebagai Admin -> buka menu **Layanan & Tarif** -> klik **Aktifkan Add-on Standar** untuk mengaktifkan 4 add-on (`bathroom`, `clothes`, `dishes`, `bedding`).
   - Opsi B (CLI aman): Jalankan `node backend/scripts/provision-addons.js --dry-run` untuk memeriksa kondisi saat ini, lalu `node backend/scripts/provision-addons.js` (tidak menyentuh akun demo ataupun layanan yang sudah ada).
5. **Terapkan Security Headers Nginx pada Frontend (`/`):**
   - Sertakan `docs/nginx-security-headers.conf` pada server block Nginx frontend.
   - Uji terpisah:
     - `curl -I https://panggilaja.aquillafazanaufan.my.id/` (pastikan header `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `HSTS`, `Referrer-Policy` tampil).
     - `curl -I https://panggilaja.aquillafazanaufan.my.id/api/v1/services` (pastikan header Helmet API tetap aktif).

## 3. Keputusan Bisnis yang Masih Membutuhkan Persetujuan Pemilik Produk
1. **Dana Proteksi (`protection_fund_policies`):**
   - Struktur tabel kebijakan, ledger, dan monitoring Admin sudah tersedia dengan status **nonaktif (`isEnabled = false`, tarif `0%`)** agar tidak mengubah nominal transaksi yang berjalan.
   - Perlu keputusan pemilik produk terkait: persentase/nominal kontribusi per booking, sumber pemotongan (dari porsi platform 30% atau biaya tambahan Customer), batas maksimal kompensasi per klaim, serta alur pencairan kompensasi ke Customer.
2. **Inspeksi Bersama Pekerjaan:**
   - Sistem mencatat `inspectionNote` dari Mitra saat mengajukan penyelesaian dan `inspectionConfirmed` + `inspectionNote` dari Customer saat konfirmasi selesai.
   - Perlu keputusan pemilik produk apakah diperlukan kode OTP/PIN kehadiran di lokasi antara Mitra dan Customer untuk validasi inspeksi fisik.
