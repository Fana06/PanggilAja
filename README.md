# PanggilAja — Web Prototype

Prototype platform **layanan kebersihan on-demand** dengan tiga role: **Admin, Mitra, dan Customer**. Customer dapat menemukan dan memesan jasa kebersihan untuk rumah/kantor; Mitra hanya dapat menawarkan pekerjaan kebersihan.

## Stack

- Frontend: React 19 + Vite 8 + React Router
- Backend: Node.js 24.12+ + Express 5
- Database: PostgreSQL 17
- ORM: Prisma 7 + PostgreSQL driver adapter
- Authentication: server-side session di PostgreSQL (`express-session` + `connect-pg-simple`)
- Password hashing: Argon2id
- Security: HttpOnly cookie, CSRF synchronizer token, Helmet, rate limiting, Zod validation, dan RBAC
- Upload: file privat ber-ID acak, validasi MIME/ekstensi/signature, dan akses melalui endpoint terautentikasi

## Prasyarat

- Node.js **24.12 atau lebih baru** (Node.js 24.15+ direkomendasikan)
- npm 10+
- Docker Desktop / Docker Engine dengan Docker Compose

## Menjalankan di Windows (PowerShell)

1. Buka PowerShell pada folder `panggilaja-prototype`.
2. Salin konfigurasi environment, lalu isi `POSTGRES_PASSWORD` dengan password PostgreSQL lokal Anda. Gunakan password yang sama pada `DATABASE_URL`; URL-encode karakter khusus pada bagian password URL. Ganti `SESSION_SECRET` dengan nilai acak minimal 32 karakter; buat satu dengan `node -p "require('node:crypto').randomBytes(32).toString('hex')"` lalu tempel nilainya ke file.

   ```powershell
   Copy-Item backend\.env.example backend\.env
   notepad backend\.env
   ```

3. Jalankan PostgreSQL menggunakan nilai pada `backend\.env`:
   ```powershell
   docker compose --env-file backend\.env up -d db
   ```
4. Install seluruh dependency workspace:
   ```powershell
   npm install
   ```
5. Buat tabel database, generate Prisma Client, dan isi data demo:
   ```powershell
   npm run db:setup
   ```
   Untuk revisi schema setelah migration awal, gunakan `npm run db:deploy` di server; jangan menjalankan `db:push` di production.
6. Jalankan frontend dan backend bersamaan:
   ```powershell
   npm run dev
   ```
7. Buka **http://localhost:5173**.

Frontend memakai Vite proxy untuk meneruskan request `/api` ke Express pada `http://127.0.0.1:3000` (dapat diubah melalui `API_PROXY_TARGET`). Vite bind ke `0.0.0.0`; untuk menguji dari HP pada jaringan yang sama, buka `http://<IP-LAN-PC>:5173`. Browser memakai URL API relatif `/api/v1` melalui proxy, jadi tidak perlu mengarahkan HP ke `localhost` atau mengaktifkan CORS.

Verifikasi API dari PowerShell:

```powershell
Invoke-RestMethod http://localhost:3000/health
```

### Konfigurasi database

`backend\.env` adalah satu-satunya file environment untuk koneksi lokal. Prisma, Express session storage, seed, dan Docker Compose memakai PostgreSQL pada `localhost:5432` secara default, database `panggilaja_db`, dengan role `postgres`. Jika port itu dipakai instalasi PostgreSQL lain, pilih port lokal yang tersedia dan setel `POSTGRES_PORT` serta port pada `DATABASE_URL` ke nilai yang sama. Pada mesin yang digunakan untuk verifikasi, port 5432 dan 5433 telah dipakai, jadi `backend\.env` lokal memakai port 5434. Pertahankan password yang sama pada `POSTGRES_PASSWORD` dan `DATABASE_URL`.

Compose hanya menggunakan `POSTGRES_*` untuk menginisialisasi volume yang masih kosong. Mengubah nilai tersebut tidak mengubah role/password pada volume yang sudah ada; jangan hapus volume untuk mengatasi masalah autentikasi. Bila volume lama memakai role berbeda, buat/ubah role `postgres` dengan password yang sama secara aman pada instance tersebut sebelum melanjutkan.

## Akun demo

Semua akun di bawah dibuat oleh seed awal dan **hanya untuk lingkungan lokal/development**:

- Tombol isi otomatis akun demo di halaman Login hanya muncul saat `npm run dev`; build production tidak memuat kredensial demo.
- Saat `NODE_ENV=production`, backend menolak login, sesi, dan pendaftaran untuk email berdomain `@panggilaja.local`.
- Seed menolak berjalan saat `NODE_ENV=production`, dan tidak pernah menimpa password/status akun yang sudah ada.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@panggilaja.local` | `AdminPanggilAja!2026` |
| Mitra aktif | `mitra@panggilaja.local` | `MitraPanggilAja!2026` |
| Customer | `customer@panggilaja.local` | `CustomerPanggilAja!2026` |

Ada juga akun calon mitra berstatus **PENDING** untuk mencoba proses verifikasi:

| Role | Email | Password |
|---|---|---|
| Mitra pending | `pending@panggilaja.local` | `PendingPanggilAja!2026` |

## Alur demo yang bisa dicoba

1. Login sebagai admin, buka menu **Verifikasi Mitra**, lalu setujui akun calon mitra.
2. Login sebagai mitra aktif, buka **Layanan**, lalu tambah atau ubah layanan.
3. Login sebagai customer, cari layanan kebersihan (mis. deep cleaning atau cuci sofa), lalu buat pesanan.
4. Login sebagai mitra, terima pesanan, mulai pekerjaan, lalu ajukan penyelesaian.
5. Login sebagai customer, konfirmasi penyelesaian dan berikan ulasan.
6. Admin dapat memantau pengguna dan seluruh pemesanan.

## Perintah berguna

```bash
npm run dev              # Jalankan frontend + backend
npm run build            # Build frontend untuk production
npm test                 # Jalankan semua test (saat ini unit test backend, tanpa database)
npm run db:generate      # Generate Prisma Client
npm run db:push          # Sinkronkan schema ke database (praktis untuk prototype)
npm run db:migrate       # Buat migration Prisma untuk pengembangan tim
npm run db:seed          # Isi data demo yang belum ada (tidak menimpa data lama)
npm run db:setup         # Generate + apply initial migration + seed
npm run db:deploy        # Apply committed migrations
```

> Jadwal pemesanan selalu dihitung dalam **WIB (Asia/Jakarta)**, apa pun zona waktu perangkat customer: jam kedatangan tepat setiap jam 07.00–18.00 WIB, paling cepat 60 menit dari sekarang, paling lambat 30 hari ke depan. Aturan ini ada di `frontend/src/utils/bookingSchedule.js` dan `backend/src/utils/bookingValidation.js`; test `backend/test/bookingScheduleParity.test.js` gagal bila keduanya tidak lagi sama.

> `db:setup` menerapkan seluruh migration yang tersedia lalu mengisi data demo; gunakan hanya pada lingkungan lokal yang memang akan diberi seed. Migration `20261212143000_cleaning_only_business_scope` mengarahkan semua service ke kategori inti `Kebersihan`, menonaktifkan layanan aktif yang judulnya tidak menunjukkan pekerjaan kebersihan, dan menghapus kategori lama setelah relasi service dipindahkan. Record Service dan Booking tidak dihapus. Pada production, backup database, tinjau migration, lalu jalankan `npm run db:deploy` melalui prosedur rilis; jangan menjalankan seed production.

## Ruang lingkup layanan

- Kategori bisnis tunggal: **Kebersihan**.
- Mitra menamai jenis pekerjaan kebersihan pada judul dan menjelaskan area/objek serta cakupan pekerjaan pada deskripsi.
- Customer menemukan layanan dengan pencarian kata kunci, lalu membandingkan Mitra, harga, durasi, dan area layanan.
- Layanan aktif lama yang tidak teridentifikasi sebagai kebersihan dinonaktifkan oleh migration; record layanan dan booking historis tetap dipertahankan.
- Langkah pemeriksaan dan deployment data tersedia di [panduan scope dan migration kebersihan](./docs/cleaning-business-scope.md).

## Struktur folder

```text
panggilaja-prototype/
├── backend/
│   ├── prisma/              # Schema, migration, dan seed PostgreSQL
│   ├── src/
│   │   ├── middleware/      # Session auth, RBAC, CSRF, error handling
│   │   ├── routes/          # Auth, service, booking, dashboard, admin
│   │   ├── config/
│   │   └── server.js
│   ├── uploads/             # File privat (diabaikan Git; atur volume persisten)
│   ├── .env.example
│   └── prisma.config.ts
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── layouts/
│   │   ├── pages/
│   │   └── services/
│   └── vite.config.js
├── docs/
├── docker-compose.yml
└── package.json
```

## Catatan keamanan dan batas prototype

- Session ID disimpan di cookie `HttpOnly`; data session disimpan di PostgreSQL, bukan MemoryStore.
- CSRF token disimpan pada session server dan dikirim melalui `X-CSRF-Token` untuk request yang mengubah data.
- Password di-hash menggunakan Argon2id; aplikasi tidak menyimpan password plaintext.
- Role diambil dari database dan diperiksa di backend. Frontend hanya mengatur tampilan/navigasi.
- Akun Admin tidak bisa dibuat melalui endpoint registrasi publik.
- Mitra baru berstatus `PENDING` dan hanya dapat menggunakan fitur mitra setelah disetujui Admin.
- Mitra `PENDING` dan `REJECTED` dapat masuk hanya untuk memperbaiki profil, mengelola dokumen, dan membuka status verifikasi. Status `SUSPENDED` diblokir.
- Dokumen verifikasi serta foto pesanan tidak disajikan dari direktori publik. Simpan `UPLOAD_DIR` pada disk/volume persisten dan backup secara terpisah dari database.
- Pembayaran online, email verification, reset password email, chat real-time, peta, dan deployment production belum diintegrasikan. Untuk prototype, pembayaran belum diproses dan pemesanan dicatat sebagai alur operasional.
- Sebelum production: set `NODE_ENV=production`, gunakan HTTPS, set `TRUST_PROXY=1` bila berada di belakang reverse proxy, ganti `SESSION_SECRET`, ubah akun demo, aktifkan backup database, konfigurasi email, dan lakukan security testing.

## Troubleshooting

**Port PostgreSQL 5432 sudah dipakai**

Pilih port lokal lain yang tersedia, ubah `POSTGRES_PORT` dan port pada `DATABASE_URL` di `backend\.env` ke nilai tersebut, lalu jalankan ulang `docker compose --env-file backend\.env up -d db`.

**Prisma Client belum ditemukan**

Jalankan `npm run db:generate`, lalu jalankan ulang backend.

**Login gagal atau cookie tidak tersimpan**

Akses frontend dari `http://localhost:5173` (jangan buka file HTML langsung), pastikan API berjalan pada port 3000, dan jangan mencampur `localhost` dengan `127.0.0.1`.

**Database tidak siap**

Periksa `docker compose --env-file backend\.env ps` dan `docker compose --env-file backend\.env logs db`, pastikan port yang digunakan cocok dengan `DATABASE_URL`.
