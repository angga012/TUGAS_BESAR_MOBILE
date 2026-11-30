# Dokumentasi Proyek KostSobat

Dokumen ini menjelaskan isi dan alur aplikasi pada folder `KostSobat`. Aplikasi tersebut merupakan aplikasi web berbasis Laravel untuk pendaftaran dan masuk akun penghuni maupun pemilik kos, serta halaman dashboard sederhana setelah pengguna masuk.

## Gambaran umum

- **Kerangka kerja:** Laravel 13.
- **Bahasa utama:** PHP, Blade, JavaScript, dan CSS.
- **Aset antarmuka:** Vite dan Tailwind CSS.
- **Jenis akun:** `penghuni` dan `pemilik`.
- **Basis data bawaan:** SQLite, dapat disesuaikan melalui konfigurasi lingkungan.
- **Autentikasi:** sesi Laravel dengan kata sandi yang di-hash.

## Struktur folder dan isi berkas

### Berkas utama

- `artisan` — perintah terminal untuk menjalankan fitur Laravel, seperti server, migrasi, dan cache.
- `composer.json` dan `composer.lock` — daftar pustaka PHP serta versi yang dipasang.
- `package.json` dan `package-lock.json` — daftar alat JavaScript untuk Vite dan Tailwind CSS serta versi terkuncinya.
- `vite.config.js` — konfigurasi Vite untuk memproses aset CSS dan JavaScript Laravel.
- `phpunit.xml` — konfigurasi pengujian otomatis; pengujian memakai SQLite sementara di memori.
- `.env.example` — contoh konfigurasi lokal, termasuk nama aplikasi, kunci, koneksi basis data, dan layanan.
- `.env` — konfigurasi lokal yang dapat berisi rahasia; jangan dibagikan atau dimasukkan ke dokumentasi publik.
- `.gitignore` — daftar berkas yang tidak dilacak Git, seperti dependensi dan konfigurasi lokal.
- `.editorconfig` — aturan dasar format berkas editor.
- `README.md` — dokumentasi bawaan Laravel yang masih menjelaskan kerangka kerja, bukan fitur khusus KostSobat.
- `AGENTS.md`, `CLAUDE.md`, dan `boost.json` — panduan serta konfigurasi alat bantu pengembangan.
- `.mcp.json` dan `.claude/` — konfigurasi lokal untuk alat pengembangan yang terhubung.

### `app/`

Kode inti aplikasi.

- `app/Models/User.php` — model pengguna untuk autentikasi. Kolom yang dapat diisi meliputi nama, email, kata sandi, peran, nomor telepon, instansi, nama kos, alamat kos, dan jumlah kamar. Kata sandi disembunyikan saat data pengguna diserialisasi dan menggunakan cast hash.
- `app/Http/Controllers/Controller.php` — kelas dasar bagi controller aplikasi.
- `app/Http/Controllers/DashboardController.php` — menampilkan halaman beranda dashboard, chat, dan profil untuk pengguna yang sedang masuk.
- `app/Http/Controllers/Auth/LoginController.php` — menampilkan formulir masuk, memvalidasi kredensial, membuat ulang sesi ketika berhasil, dan mengakhiri sesi saat keluar.
- `app/Http/Controllers/Auth/RegisterController.php` — memvalidasi dan membuat akun. Penghuni diminta mengisi instansi; pemilik diminta mengisi nama, alamat, dan jumlah kamar kos.
- `app/Providers/AppServiceProvider.php` — tempat pendaftaran konfigurasi atau layanan tingkat aplikasi.

### `routes/`

- `routes/web.php` — rute web. Halaman utama mengarahkan ke halaman masuk; pendaftaran dan masuk hanya tersedia bagi tamu; dashboard, chat, profil, dan keluar memerlukan autentikasi.
- `routes/console.php` — tempat mendefinisikan perintah Artisan khusus.

### `resources/views/`

Tampilan aplikasi menggunakan Blade.

- `resources/views/layouts/auth.blade.php` — kerangka bersama untuk halaman masuk dan pendaftaran, termasuk tata letak responsif dan area formulir.
- `resources/views/layouts/app.blade.php` — kerangka dashboard setelah autentikasi, termasuk navigasi, judul halaman, dan metadata CSRF.
- `resources/views/auth/login.blade.php` — formulir masuk dengan email, kata sandi, opsi ingat akun, dan tautan pendaftaran.
- `resources/views/auth/register.blade.php` — formulir pendaftaran dengan pilihan peran penghuni atau pemilik; bidang tambahan berubah sesuai peran.
- `resources/views/dashboard/home.blade.php` — halaman awal dashboard yang menyapa pengguna.
- `resources/views/dashboard/chat.blade.php` — antarmuka daftar percakapan dan pengiriman pesan berbasis JavaScript di sisi halaman.
- `resources/views/dashboard/profil.blade.php` — menampilkan informasi profil dan antarmuka keluar akun.
- `resources/views/dashboard.blade.php` — tampilan dashboard terpisah yang ada di repositori; rute saat ini memakai `dashboard.home`, sehingga berkas ini bukan tampilan utama yang dipanggil oleh `DashboardController`.
- `resources/views/welcome.blade.php` — halaman sambutan bawaan Laravel; rute `/` saat ini mengalihkan pengguna ke halaman masuk.

### `resources/css/` dan `resources/js/`

- `resources/css/app.css` — titik masuk CSS; mengimpor Tailwind CSS dan menentukan sumber Blade untuk pemindaian kelas.
- `resources/js/app.js` — titik masuk JavaScript Vite, saat ini hampir kosong. Sebagian interaksi antarmuka ditulis langsung di berkas Blade.

### `database/`

- `database/migrations/0001_01_01_000000_create_users_table.php` — membuat tabel pengguna, token pemulihan kata sandi, dan sesi.
- `database/migrations/0001_01_01_000001_create_cache_table.php` — membuat tabel cache dan kunci cache.
- `database/migrations/0001_01_01_000002_create_jobs_table.php` — membuat tabel antrean pekerjaan, batch pekerjaan, dan pekerjaan gagal.
- `database/migrations/2026_11_19_000000_add_role_to_users_table.php` — menambahkan kolom peran, telepon, instansi, nama kos, alamat kos, dan jumlah kamar pada tabel pengguna.
- `database/factories/UserFactory.php` — menghasilkan data pengguna contoh untuk pengujian atau seeding.
- `database/seeders/DatabaseSeeder.php` — membuat satu pengguna contoh bernama Test User dengan email `test@example.com`.

### `bootstrap/`, `config/`, dan `public/`

- `bootstrap/app.php` — menginisialisasi aplikasi Laravel dan mengatur rute, middleware, serta penanganan pengecualian.
- `bootstrap/providers.php` — mendaftarkan provider aplikasi.
- `bootstrap/cache/` — tempat cache bootstrap saat aplikasi berjalan; berkas `.gitignore` menjaga folder tetap ada tanpa menyimpan hasil cache.
- `config/` — konfigurasi aplikasi, autentikasi, basis data, cache, berkas, log, email, antrean, sesi, dan layanan eksternal.
- `public/index.php` — titik masuk permintaan web Laravel.
- `public/robots.txt` — aturan sederhana bagi perayap mesin pencari.
- `public/favicon.ico` — ikon situs.

### `storage/` dan `tests/`

- `storage/app/` — lokasi berkas aplikasi; subfolder `public` untuk berkas yang boleh diakses publik dan `private` untuk berkas privat.
- `storage/framework/` — penyimpanan sesi, cache, tampilan Blade hasil kompilasi, dan berkas sementara pengujian.
- `storage/logs/` — log aplikasi.
- Berkas `.gitignore` di beberapa subfolder `storage/` mempertahankan folder kosong tanpa menyimpan data runtime ke Git.
- `tests/TestCase.php` — kelas dasar pengujian aplikasi.
- `tests/Feature/ExampleTest.php` — contoh pengujian permintaan halaman.
- `tests/Unit/ExampleTest.php` — contoh pengujian unit sederhana.

### Dependensi lokal

- `vendor/` — pustaka PHP yang dipasang Composer.
- `node_modules/` — pustaka JavaScript yang dipasang npm.

Kedua folder dependensi ini dihasilkan dari berkas manifest dan biasanya tidak perlu diedit langsung.

## Alur utama aplikasi

1. Pengunjung membuka `/`; aplikasi mengarahkannya ke `/login`.
2. Pengunjung dapat masuk atau membuka pendaftaran.
3. Formulir pendaftaran membuat akun penghuni atau pemilik. Kata sandi di-hash sebelum disimpan.
4. Setelah pendaftaran atau masuk berhasil, pengguna diarahkan ke `/dashboard`.
5. Pengguna yang sudah masuk dapat membuka halaman beranda, chat, profil, dan mengakhiri sesi.
6. Middleware `guest` membatasi halaman masuk/daftar untuk tamu, sedangkan middleware `auth` melindungi halaman dashboard.

## Data akun

Semua akun disimpan pada tabel `users`.

| Kolom | Kegunaan |
| --- | --- |
| `name`, `email`, `password` | Identitas dan kredensial pengguna. |
| `role` | Jenis akun: `penghuni` atau `pemilik`. |
| `phone` | Nomor telepon. |
| `institution` | Kampus atau instansi penghuni. |
| `kos_name` | Nama kos milik pemilik. |
| `kos_address` | Alamat kos milik pemilik. |
| `kos_rooms` | Jumlah kamar kos milik pemilik. |

Kolom khusus penghuni dan pemilik dibuat nullable karena tidak digunakan oleh kedua jenis akun sekaligus.

## Menjalankan proyek secara lokal

Pastikan PHP 8.3 atau lebih baru, Composer, Node.js, dan npm tersedia. Dari terminal, masuk ke folder `KostSobat`, lalu jalankan:

```bash
composer install
copy .env.example .env
php artisan key:generate
php artisan migrate --seed
npm install
```

Pada macOS atau Linux, ganti perintah penyalinan konfigurasi dengan `cp .env.example .env`. Setelah itu, jalankan aplikasi dan Vite di dua terminal:

```bash
php artisan serve
```

```bash
npm run dev
```

Buka alamat lokal yang ditampilkan oleh Artisan, biasanya `http://127.0.0.1:8000`. Untuk membuat aset produksi, jalankan `npm run build`.

## Catatan cakupan fitur

- Rute dan tampilan autentikasi serta dashboard tersedia di proyek.
- Halaman chat menyediakan antarmuka sisi browser. Dari kode yang ditinjau, pesan belum menggunakan model atau penyimpanan basis data khusus, sehingga jangan menganggap percakapan tersimpan permanen.
- `.env`, `vendor/`, dan `node_modules/` merupakan konfigurasi atau hasil instalasi lokal, bukan dokumentasi sumber yang perlu dibagikan.
- README ini menjelaskan proyek Laravel di `KostSobat`, bukan situs statis di folder `Website_Kost_Sobat`.
