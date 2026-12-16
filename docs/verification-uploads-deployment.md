# Verifikasi Mitra dan penyimpanan unggahan

## Fitur dan akses

- Mitra `PENDING`/`REJECTED` dapat login untuk memeriksa verifikasi, memperbaiki profil, dan mengelola dokumen. Route operasional tetap mensyaratkan akun `ACTIVE` dan Mitra `APPROVED`.
- Pendaftaran Mitra memilih jenis usaha `CLEANING` (Jasa Kebersihan). `ERRAND` (Jasa Suruh) tersimpan sebagai opsi enum untuk kompatibilitas, tetapi belum dapat dipilih, didaftarkan, diverifikasi, atau diaktifkan.
- Saat pendaftaran baru, `businessName` diinisialisasi dari nama pemilik dan tetap dapat diedit dari Profil. Migrasi menambahkan `businessType` terpisah dengan default `CLEANING`; nama usaha yang sudah ada tidak diubah.
- Verifikasi baru mewajibkan tepat lima dokumen: Formulir pendaftaran, Fotokopi KTP, Fotokopi KK, SKCK, dan Surat sehat. Admin tidak dapat menyetujui Mitra sebelum kelimanya tersedia; pengajuan ulang juga memeriksa kelengkapan di backend.
- Dokumen wajib menerima PDF/JPG/JPEG/PNG/WEBP, maksimal 5 MB per file. Mengunggah ulang jenis yang sama mengganti versi aktif secara atomik. Dokumen lama dengan enum generik tetap tersimpan dan dapat dibuka, tetapi tidak dihitung sebagai dokumen wajib baru.
- Foto completion dan foto ulasan dibatasi maksimal 5 per booking, JPG/JPEG/PNG/WEBP, maksimal 5 MB per file.
- File menggunakan nama acak dan disimpan di `UPLOAD_DIR`, bukan direktori publik. Metadata dan relasi disimpan di PostgreSQL. Endpoint baca memeriksa sesi, role, dan kepemilikan.
- File verifikasi hanya dapat dibaca Mitra pemilik atau Admin aktif melalui endpoint privat; respons memakai `private, no-store` dan `X-Content-Type-Options: nosniff`. Jangan mount `UPLOAD_DIR` sebagai static/public directory.
- Review menyimpan rating 1-5, tag opsional, komentar opsional, dan foto opsional; hanya customer pemilik booking `COMPLETED` yang dapat mengirimkannya.
- Bukti pembayaran menerima satu PDF/JPG/JPEG/PNG/WEBP berukuran maksimal 5 MB. File disimpan privat dengan nama acak; `payment_proofs` memiliki satu baris per booking. Upload berulang saat bukti masih menunggu verifikasi ditolak, dan file baru hanya menggantikan bukti yang ditolak setelah metadata berhasil diperbarui.
- Bukti pembayaran dibaca melalui endpoint terautentikasi dan dapat dilihat Customer pemilik atau Admin. Booking dan riwayat awal disimpan sebelum matching berjalan dalam transaksi terpisah; kegagalan matching dicatat pada booking dan diberitahukan kepada Admin serta Customer. Upload bukti gagal tidak mengubah metadata/status, dan pembayaran baru dapat diverifikasi setelah ada bukti tersimpan.

## Migrasi database

Migration `20261212120000_verification_documents_and_booking_photos`, `20261212153000_mitra_business_type_required_documents`, dan `20261216010000_booking_matching_required_fields` menambahkan kolom/enum/tabel penawaran tanpa menghapus dokumen, riwayat verifikasi, relasi booking, atau nama usaha lama. Kolom lokasi booking baru nullable untuk mempertahankan riwayat lama, tetapi wajib divalidasi untuk booking baru. Profil Mitra yang belum mengisi gender hanya cocok dengan pesanan tanpa preferensi gender.

Sebelum deployment, backup database dan direktori unggahan, lalu tinjau database target. Pada Debian, deploy kode beserta migration, pastikan `DATABASE_URL` menunjuk database production yang benar, lalu jalankan:

```sh
npm ci
npm run db:generate
npm run db:deploy
```

Jalankan `db:deploy` satu kali sebelum API baru menerima traffic. Perintah ini menerapkan migration yang sudah di-commit; jangan menggunakan `db:push`, seed production, atau reset database. Jangan mengubah password database, session secret, atau volume PostgreSQL.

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
- `POST /api/v1/bookings/:id/payment-proof` (`multipart/form-data`: `file`)
- `GET /api/v1/bookings/:id/payment-proof`
- `PATCH /api/v1/admin/payments/:bookingId/decision`

Booking baru mewajibkan jadwal masa depan, ukuran ruangan, jarak perjalanan, kota layanan, preferensi gender, pilihan izin foto eksplisit, persetujuan harga, dan daftar add-on (boleh kosong); hanya catatan untuk Mitra yang opsional. Pembuatan booking mengirim penawaran matching berdasarkan kota/area layanan, gender yang dipilih, dan jadwal aktif. Mitra dapat menerima pekerjaan sebelum pembayaran, tetapi hanya dapat memulai pekerjaan setelah Admin memverifikasi bukti. Gender Mitra bersifat opsional dan dapat diatur dari Profil.

Semua request mutasi tetap menggunakan token CSRF melalui frontend API helper yang sudah ada.
