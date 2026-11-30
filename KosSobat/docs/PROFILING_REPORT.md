# Profiling Report - KosSobat

Tanggal: 30 November 2026

## Ringkasan

Profiling runtime perangkat belum dapat dinyatakan lulus karena lingkungan pemeriksaan tidak memiliki `adb` maupun `xcrun`. Dengan demikian, pengukuran FPS, frame drop, waktu render React Native, CPU, memori, dan cold start pada perangkat Android/iOS belum tersedia.

Sebagai pengukuran proses yang dapat dibuktikan, laporan ini mencatat waktu pemeriksaan lint, type-check, dan test suite pada mesin pemeriksaan saat ini. Nilai ini adalah metrik tooling, bukan metrik performa aplikasi pada perangkat.

## Lingkungan

| Komponen | Hasil pemeriksaan |
|---|---|
| Sistem | Windows |
| Expo | ~57.0.32 |
| React Native | 0.86.3 |
| React | 19.2.3 |
| Android SDK / `adb` | Tidak terdeteksi |
| Xcode / `xcrun` | Tidak terdeteksi |
| Perangkat fisik | Tidak tersedia |

## Pengukuran lokal

| Pemeriksaan | Perintah | Hasil | Waktu |
|---|---|---|---|
| TypeScript | `npm.cmd exec tsc -- --noEmit` | Gagal: 10 diagnostic (app, service, dan Supabase Edge Function) | 61,23 detik |
| Lint | `npm.cmd run lint` | 0 error, 3 warning | 101,09 detik |
| Test + coverage | `npm.cmd test -- --coverage` | 2 suite gagal, 1 suite lulus; 3/5 test lulus | 77,59 detik total perintah, Jest 45,529 detik |

### Temuan pemeriksaan

- **Test**
  - Suite pengumuman mengalami timeout/loading dan elemen hasil Supabase tidak muncul.
  - Suite service gagal memuat `expo-notifications` karena parsing ESM Jest.
  - Suite registrasi pemilik lulus.
  - Coverage yang dilaporkan Jest: statements 29,31%, branches 24,21%, functions 30%, lines 34,09%.
- **Lint**
  - 3 warning: satu unused import pada `src/app/location.tsx` dan dua BOM pada file forum.
- **TypeScript**
  - Diagnostic mencakup API notification lama, akses style yang tidak ada, tipe Supabase `never`, serta tipe Deno/module pada Edge Function.

## Pengukuran runtime yang belum tersedia

Butir berikut belum dapat diverifikasi:

| Metrik | Target minimum evaluasi | Status |
|---|---|---|
| Cold start | Waktu dari proses dibuka hingga layar utama selesai | Belum diukur |
| Frame timing | FPS stabil dan frame drop saat navigasi/scroll | Belum diukur |
| React render | Durasi commit/render pada dashboard, pengumuman, profil, dan chat | Belum diukur |
| CPU | Pemakaian saat navigasi dan operasi async | Belum diukur |
| Memori | Pemakaian dan potensi leak | Belum diukur |
| Interaksi | Waktu respons sentuhan, retry, dan pemuatan data | Belum diukur |

## Langkah pelengkap pada perangkat target

1. Jalankan development build melalui `npm.cmd run android` untuk Android atau `npm.cmd run ios` untuk iOS.
2. Gunakan perangkat fisik, bukan emulator, untuk hasil yang lebih representatif.
3. Rekam React Native DevTools Profiler pada jalur: dashboard, pengumuman, profil, dan chat.
4. Rekam jalur yang sama dengan Android Studio Profiler atau Xcode Instruments.
5. Catat versi build, model perangkat, versi OS, kondisi jaringan, dan jumlah sampel.
6. Simpan artefak Profiler/trace beserta tanggal dan commit Git yang diuji.
7. Ulangi setiap skenario minimal tiga kali, lalu catat median dan nilai terburuk.

## Kesimpulan

Profiling report sudah tersedia sebagai dokumentasi proses dan bukti keterbatasan lingkungan. Status **PASS runtime profiling** tetap belum tercapai sampai metrik perangkat, trace, dan artefak hasil rekaman ditambahkan.
