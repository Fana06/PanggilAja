# Verifikasi Mitra dan penyimpanan unggahan

## Fitur dan akses

- Mitra `PENDING`/`REJECTED` dapat login untuk memeriksa verifikasi, memperbaiki profil, dan mengelola dokumen. Route operasional tetap mensyaratkan akun `ACTIVE` dan Mitra `APPROVED`.
- Mitra dapat mengunggah maksimal 10 dokumen verifikasi (PDF/JPG/JPEG/PNG/WEBP, masing-masing maksimal 10 MB). Jenis dokumen adalah kategori bantuan peninjauan, bukan pernyataan persyaratan hukum.
- Foto completion dan foto ulasan dibatasi maksimal 5 per booking, JPG/JPEG/PNG/WEBP, maksimal 5 MB per file.
- File menggunakan nama acak dan disimpan di `UPLOAD_DIR`, bukan direktori publik. Metadata dan relasi disimpan di PostgreSQL. Endpoint baca memeriksa sesi, role, dan kepemilikan.
- Review menyimpan rating 1-5, tag opsional, komentar opsional, dan foto opsional; hanya customer pemilik booking `COMPLETED` yang dapat mengirimkannya.

## Migrasi database

Migration `20261212120000_verification_documents_and_booking_photos` menambahkan kolom dan tabel baru tanpa menghapus atau mengubah data lama. Pada Debian, deploy kode beserta migration, pastikan `DATABASE_URL` menunjuk database production yang benar, lalu jalankan:

```sh
npm ci
npm run db:generate
npm run db:deploy
```

Jalankan `db:deploy` satu kali sebelum API baru menerima traffic. Perintah ini menerapkan migration yang sudah di-commit; jangan menggunakan `db:push` untuk production. Tidak ada perubahan pada port aplikasi, password database, session secret, atau volume PostgreSQL.

## Penyimpanan persisten

Atur `UPLOAD_DIR` ke direktori privat yang dapat ditulis oleh user proses Node.js. Di deployment Docker, mount named volume ke direktori yang sama, misalnya (sesuaikan service dan path image yang sudah digunakan):

```yaml
services:
  api:
    environment:
      UPLOAD_DIR: /app/backend/uploads
    volumes:
      - panggilaja_uploads:/app/backend/uploads

volumes:
  panggilaja_uploads:
```

Pertahankan service, port publik `8081`, volume database, environment, dan konfigurasi Cloudflare Tunnel yang sudah ada. Repository ini hanya mendefinisikan service PostgreSQL di `docker-compose.yml` dan tidak menyertakan Dockerfile/service API; karena itu contoh volume API di atas harus digabungkan ke Compose deployment yang benar, bukan ditambahkan sebagai service tebakan ke Compose lokal. Pastikan ownership volume cocok dengan user Node.js, batasi akses filesystem, dan backup volume unggahan secara terpisah. Jangan mount upload path sebagai static/public directory.

Untuk proses Node.js non-Docker, gunakan direktori permanen pada disk dan atur `UPLOAD_DIR` menjadi path absolut. Jangan menggunakan `/tmp` atau filesystem container yang ephemeral.

## Endpoint baru

- `GET /api/v1/mitra/verification`
- `POST /api/v1/mitra/verification/documents` (`multipart/form-data`: `documentType`, `file`)
- `GET /api/v1/mitra/verification/documents/:id/file`
- `DELETE /api/v1/mitra/verification/documents/:id`
- `POST /api/v1/mitra/verification/resubmit`
- `POST /api/v1/bookings/:id/photos/completion` (`multipart/form-data`: `files`)
- `GET /api/v1/bookings/:id/photos/:photoId`
- `POST /api/v1/bookings/:id/review` (`multipart/form-data`: `rating`, `tags`, `comment`, `files`)

Semua request mutasi tetap menggunakan token CSRF melalui frontend API helper yang sudah ada.
