# PanggilAja — Layanan Kebersihan Kamar Kos On-Demand

**Versi Rilis:** `v1.7.0` · **Aplikasi Live (Production):** https://panggilaja.aquillafazanaufan.my.id/

**PanggilAja** adalah platform web layanan kebersihan kamar kos dan hunian secara *on-demand* yang menghubungkan penghuni (**Customer**) dengan mitra kebersihan terverifikasi (**Mitra**) melalui sistem penawaran berurutan berbasis jarak, jadwal operasional, serta pengawasan penuh oleh **Admin**.

---

## Fitur Utama Aplikasi

### 1. Customer
- **Pendaftaran & Autentikasi:** Registrasi mandiri atau dengan prefill akun Google (jika diaktifkan), lengkap dengan verifikasi profil.
- **Pemesanan & Kalkulasi Harga Transparan:** Pilih layanan utama, input ukuran kamar (`panjang × lebar` dalam m² atau preset kamar kos), pilih layanan tambahan (*add-on*), jadwal kedatangan (`07.00–18.00 WIB`), preferensi gender Mitra, serta izin dokumentasi foto.
- **Alamat Fleksibel Ala ShopeeFood:** Input alamat lengkap, detail blok/nomor kamar/patokan, serta deteksi GPS otomatis (*gunakan lokasi saat ini*) untuk perhitungan jarak ke Mitra terdekat.
- **Instruksi Pembayaran & Pelacakan:** Kartu tujuan transfer bank / e-wallet / QRIS lengkap dengan tombol salin nominal, kode pesanan, dan nomor rekening, disertai unggah bukti bayar serta pemantauan status pesanan dari awal hingga selesai.
- **Inspeksi, Konfirmasi, Ulasan & Klaim:** Melihat progres checklist pengerjaan serta foto sebelum dan sesudah (`BEFORE` / `AFTER`), konfirmasi selesai, memberi ulasan + rating dua arah, dan mengajukan klaim atau banding yang ditangani Admin dengan perlindungan **Proteksi Dasar**.

### 2. Mitra
- **Verifikasi & Kepatuhan Operasional:** Unggah dokumen persyaratan wajib sebelum diaktifkan oleh Admin.
- **Jadwal Kerja & Ketersediaan:** Atur hari kerja aktif, jam operasional (`07.00–21.00 WIB`), zona layanan berbasis koordinat, dan status siap menerima tawaran tanpa bentrokan jadwal aktif.
- **Penawaran Berurutan & Eksekusi Lapangan:** Menerima/menolak penawaran pesanan berurutan (*sequential matching* interval 10 menit, batas 30 menit), cek kondisi lokasi (*on-site check*), mengisi checklist layanan, serta mengunggah foto bukti sebelum dan sesudah pengerjaan.
- **Dompet, Poin & Pencairan:** Memantau pendapatan bersih (`70%` biaya jasa & *add-on* + `100%` ongkos transportasi), status saldo siap cair vs tertahan (`1×24 jam` / klaim terbuka), konversi poin, kuota gratis biaya transfer (`8×/bulan`), dan pengajuan pencairan rekening bank/e-wallet.

### 3. Admin
- **Dashboard & Monitoring Menyeluruh:** Ringkasan metrik operasional, statistik layanan, serta *Audit Log* berfilter tanggal WIB, aksi, dan pencarian.
- **Manajemen Katalog & Add-on:** Kelola kategori layanan, tarif dasar & tarif per m² layanan kebersihan, serta layanan tambahan bertingkat.
- **Manajemen Pengguna & Verifikasi Mitra:** Aktivasi/penangguhan akun Customer dan peninjauan dokumen verifikasi Mitra (`APPROVED` / `REJECTED`).
- **Manajemen Pesanan, Pembayaran, Klaim & Pencairan:** Penugasan manual Mitra jika diperlukan, verifikasi bukti transfer terhadap total tagihan, penyelesaian klaim & banding, pemantauan seluruh wallet Mitra, pengelolaan **Dana Proteksi**, dan pemrosesan pencairan saldo Mitra.

---

## Aturan Bisnis & Skema Harga

| Aspek | Ketentuan Aplikasi |
|---|---|
| **Tarif Layanan Dasar** | Rp12.500 + Rp2.500/m² (dibulatkan ke kelipatan Rp500 berikutnya) |
| **Add-on Kebersihan** | Kamar mandi dalam (Rp15.000), lipat pakaian bertingkat, cuci piring bertingkat, ganti sprei (Rp5.000/set) |
| **Ongkos Transportasi** | 2 km pertama gratis; selanjutnya Rp2.000/km (dibulatkan ke bawah `< 0,5 km`, ke atas `≥ 0,5 km`) |
| **Bagi Hasil** | **70%** jasa & *add-on* untuk Mitra, **30%** untuk Platform; **100%** ongkos transportasi untuk Mitra |
| **Matching Mitra** | Aktif & terverifikasi, sesuai preferensi gender & jadwal, rating `≥ 4,0` (Mitra baru tetap diprioritaskan adil), interval 10 menit, berhenti setelah 30 menit |
| **Dana Proteksi** | **Proteksi Dasar** gratis bagi Customer; kontribusi Rp1.000/pesanan selesai dari porsi Platform, batas ganti rugi maksimal Rp500.000/kejadian |
| **Dompet & Pencairan Mitra** | Saldo mengendap 1×24 jam pasca-selesai (atau selama klaim aktif); gratis biaya transfer hingga 8×/bulan |

---

## Arsitektur & Keamanan

- **Frontend:** React 19, Vite 8, React Router, desain responsif penuh mulai dari mobile kecil (`360×640`) hingga layar resolusi tinggi (`4K/8K`).
- **Backend & Data:** Node.js 24, Express 5, PostgreSQL 17, Prisma ORM 7.
- **Keamanan:** Hashing password **Argon2id**, sesi server di PostgreSQL dengan cookie `HttpOnly`, proteksi **CSRF**, pembatasan laju permintaan (*rate limiting*), validasi skema **Zod**, kontrol akses berbasis peran (**RBAC**), penyimpanan berkas terautentikasi di luar direktori publik, dan konfigurasi *security headers* pada reverse proxy.

---

## Riwayat Rilis Aplikasi (GitHub Changelog)

| Versi | Referensi GitHub | Ringkasan Rilis |
|---|---|---|
| **`v1.7.0`** | PR `#18` & rilis saat ini | Kartu tujuan pembayaran resmi/simulasi beserta tombol salin nominal, kode pesanan, dan nomor rekening di halaman Customer; tampilan kode pesanan & total tagihan pada panel verifikasi Admin; pembaruan versi dan dokumentasi rilis aplikasi |
| **`v1.6.0`** | PR `#17` | Perbaikan 8 temuan QA: pesan akun dinonaktifkan terpisah dari verifikasi, tombol Google tersembunyi otomatis bila belum dikonfigurasi, kelonggaran rate limit login sukses, perluasan jam operasional Mitra hingga `21.00 WIB`, perbaikan tata letak kartu Add-on/Wallet/Foto bukti Admin, serta aktivasi default Dana Proteksi pada inisialisasi sistem |
| **`v1.5.0`** | PR `#16` | Penyempurnaan responsivitas antarmuka multi-resolusi (Mobile `360px`–`430px`, Tablet, Laptop HD, FHD, QHD/UWQHD, hingga 4K/8K) |
| **`v1.4.0`** | PR `#15` | Input alamat detail, blok/kamar, dan patokan manual disertai fitur deteksi GPS saat ini (*reverse geocoding*) |
| **`v1.3.0`** | PR `#14` | Penyelarasan tarif, *add-on*, kalkulasi jarak otomatis berbasis koordinat, checklist & inspeksi Mitra, poin & masa tunggu wallet `1×24 jam`, serta modul **Dana Proteksi** |
| **`v1.2.0`** | PR `#12` – `#13` | Dukungan prefill & masuk via Google, pengamanan email Admin resmi, serta penataan alur registrasi |
| **`v1.1.0`** | PR `#10` – `#11` | Remediasi audit aplikasi penuh: antrean *sequential matching* persisten, CRUD kategori layanan, pemantauan wallet Mitra oleh Admin, banding klaim, security headers, dan konsolidasi kode |
| **`v1.0.0`** | PR `#1` – `#9` | Rilis perdana platform **PanggilAja** untuk peran Customer, Mitra, dan Admin beserta *Audit Log* dan pengamanan endpoint dasar |
