# Laporan Audit Kualitas KosSobat

Tanggal pembaruan: 30 November 2026. Ruang lingkup: pemeriksaan lokal source, schema SQL, test suite, TypeScript, ESLint, dan `npm audit`. Tidak memakai kredensial atau melakukan perubahan ke project Supabase produksi.

## 1. Test case dan hasil uji

| ID | Skenario | Hasil aktual |
|---|---|---|
| API-01 | Data dashboard dipetakan dari hasil Supabase | Belum ada bukti lulus pada run terakhir |
| UI-01 | Status loading pengumuman sebelum promise selesai | Gagal: timeout 5 detik |
| UI-02 | Data pengumuman dari Supabase tampil di UI | Gagal pada render hasil Supabase |
| ASYNC-01 | Error tampil dan tombol coba lagi memuat ulang data | Gagal pada render error/retry |
| REG-01 | Registrasi pemilik | Lulus |

Perintah `npm.cmd test -- --coverage` pada 30 November 2026: **2 suite gagal, 1 suite lulus; 3/5 test lulus**. Jest melaporkan coverage statements 29,31%, branches 24,21%, functions 30%, dan lines 34,09%. Angka tersebut hanya untuk file yang disentuh suite ini. Suite `kostService.test.ts` gagal dijalankan karena module `expo-notifications` tidak ditransformasi oleh Jest, sedangkan suite pengumuman timeout atau tidak memperoleh hasil mock.

## 2. Bug/perbaikan tercatat

| Temuan | Perbaikan/status |
|---|---|
| Client Supabase belum diberi tipe schema sehingga query bertipe `never` | Tipe tabel dibuat di `src/types/database.ts`, client memakai `Database`; TypeScript sekarang lulus. |
| Chat dapat memakai `selectedContactId` yang nullable | Guard nilai dipasang di `src/components/ChatWorkspace.tsx`; TypeScript lulus. |
| Beberapa warning lint dari import/tipe tidak terpakai | Import `ArrowLeft`, `Platform`, dan generic `Array<T>` dibersihkan pada file terkait. |
| Belum ada test runner/case untuk service dan UI async | Jest Expo dan 9 test ditambahkan; seluruhnya lulus. |
| PIN IoT wajib di form pemilik tapi tidak dikirim atau disimpan | Field PIN dihapus; form kini mengonfirmasi kata sandi. Kartu yang menjanjikan otomatisasi QRIS/Smart Lock yang belum tersedia juga dihapus. Test API pendaftaran pemilik memastikan data properti dan kamar terkirim sebagai metadata signup. |
| Form pemilik meminta nomor kamar satu per satu dan tidak mencatat kapasitas total | Form meminta jumlah kamar dan jumlah lantai; kedua nilai disimpan di `properties` dan ditampilkan di beranda/profil pemilik. Schema perlu dijalankan ulang di Supabase agar kolom dan trigger terbaru aktif. |
| BOM di `forum.tsx` dan `owner-forum.tsx` | Belum diperbaiki; lint masih memberi 2 warning (0 error). |

## 3. API/UI/async testing

API service diuji dengan mock Supabase pada `__tests__/kostService.test.ts`; UI dan loading/error/retry diuji pada `__tests__/announcements-screen.test.tsx`. Ini pengujian terisolasi dengan mock: koneksi jaringan, konfigurasi nyata Auth, kebijakan RLS di database remote, dan navigasi end-to-end belum diuji terhadap project Supabase atau perangkat nyata.

Pemeriksaan statis: `npm.cmd exec tsc -- --noEmit` saat ini **gagal** dengan 10 diagnostic pada app, service, dan Supabase Edge Function. `npm.cmd run lint` menghasilkan **0 error dan 3 warning**.

## 4. Profiling report

**Belum ada pengukuran runtime yang dapat dinyatakan lulus.** Pemeriksaan 30 November 2026 tidak mendeteksi `adb` atau `xcrun`, sehingga tidak tersedia Android Studio Profiler/Xcode Instruments/perangkat untuk mengukur waktu render, frame drop, CPU, memori, atau cold start. Laporan lengkap tersedia di [PROFILING_REPORT.md](./PROFILING_REPORT.md).

Pengukuran lokal yang tersedia: lint 101,09 detik dengan 0 error/3 warning, type-check 61,23 detik dengan diagnostic saat ini, dan test suite 77,59 detik total perintah dengan 2 suite gagal/1 lulus serta 3/5 test lulus. Nilai ini mengukur tooling, bukan performa runtime. Untuk melengkapi report runtime, jalankan development build di perangkat target, rekam React Native DevTools Profiler saat membuka dashboard, pengumuman, profil, dan chat; catat durasi interaksi, commit/render lambat, serta pemakaian CPU/memori dengan Android Studio Profiler atau Xcode Instruments. Lampirkan build, perangkat/OS, langkah reproduksi, dan file rekaman agar hasil dapat dibandingkan.

## 5. Validasi keamanan dan aksesibilitas

### Keamanan

- Pemeriksaan statis schema: RLS diaktifkan pada tabel profil, users, invoice, pengumuman, pembayaran, properti, kamar, dan chat. Invoice/pembayaran dibatasi ke penghuni pemilik; chat langsung memeriksa identitas pengirim dan relasi role; isi chat dibatasi 1–4000 karakter.
- `public.users` memberi hak SELECT hanya pada kolom `id`, `full_name`, `role`, `room`, `boarding_house_name`, dan `property_id`; email/telepon/status aktivitas tidak masuk daftar grant kolom. Kebijakan barisnya masih mengizinkan semua pengguna terautentikasi membaca directory tersebut, jadi data directory itu memang dapat dilihat semua akun terautentikasi.
- `npm.cmd audit --omit=dev --json` menemukan **7 advisori dependency produksi: 3 high, 4 moderate, 0 critical**, melalui dependency Expo/Expo Router (`decode-uri-component`, `query-string`, `glob`, `minimatch`). Perbaikan yang disarankan audit melibatkan upgrade major; belum diterapkan karena berisiko mematahkan kompatibilitas SDK.
- Pemeriksaan ini tidak membuktikan kebijakan yang ada di Supabase remote identik dengan `supabase/schema.sql`; verifikasi remote dan uji akses memakai dua akun/role belum dilakukan. File `.env` tidak dibuka atau disalin ke laporan.

### Aksesibilitas

Test UI membuktikan status loading, error, konten, dan aksi retry dapat ditemukan/diaktifkan dalam test renderer. Ini belum merupakan audit aksesibilitas menyeluruh. Pemeriksaan screen reader (TalkBack/VoiceOver), urutan fokus, ukuran teks, kontras warna, dan ukuran target sentuh pada perangkat belum dilakukan; statusnya **belum tervalidasi manual**.

## Kesimpulan

Test case API/UI/async memiliki kegagalan yang tercatat pada run 30 November 2026. Butir 4 serta validasi manual perangkat pada butir 5 belum lengkap. Keterbatasan dan langkah pelengkapnya dicatat agar pemeriksaan statis/mock tidak disamakan dengan verifikasi produksi/perangkat.
