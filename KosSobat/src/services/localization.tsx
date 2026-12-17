import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { Alert, type AlertButton, type AlertOptions } from 'react-native';

export type AppLanguage = 'id' | 'en';

const LANGUAGE_STORAGE_KEY = '@kossobat/language';

const ENGLISH_TRANSLATIONS: Record<string, string> = {
  'Kembali': 'Back',
  'Beranda': 'Home',
  'Jelajahi': 'Explore',
  'Pesan': 'Messages',
  'Profil': 'Profile',
  'Ubah Profil': 'Edit Profile',
  'Informasi Pribadi': 'Personal Information',
  'Informasi Kos': 'Boarding House Information',
  'Kelola Penghuni Kos': 'Manage Boarding House Residents',
  'Ganti Kata Sandi': 'Change Password',
  'Bantuan & Tanya Jawab': 'Help & FAQ',
  'Keluar': 'Log Out',
  'Tutup': 'Close',
  'Halo,': 'Hello,',
  'Masuk!': 'Welcome!',
  'Masuk': 'Sign In',
  'Cari dan kelola hunian kos impianmu dengan mudah': 'Find and manage your ideal boarding house with ease',
  'Penghuni': 'Resident',
  'Pemilik Kos': 'Boarding House Owner',
  'Nomor Telepon atau Alamat Surel': 'Phone Number or Email Address',
  'nomor telepon atau alamat surel': 'phone number or email address',
  'Kata Sandi': 'Password',
  'Lupa kata sandi?': 'Forgot password?',
  'Belum punya akun?': "Don't have an account?",
  'Daftar': 'Register',
  'Akses khusus akun pemilik kos terdaftar': 'Access is limited to registered boarding house owners',
  'Memuat Data KosSobat...': 'Loading KosSobat...',
  'Mengambil data kamar, tagihan sewa, dan pengumuman dari server': 'Loading room details, rent bills, and announcements from the server',
  'Gagal Mengambil Data': 'Failed to Load Data',
  'Coba Lagi': 'Try Again',
  'Tidak dapat menghubungi server — menampilkan data terakhir tersimpan': 'Unable to reach the server — showing the most recently saved data',
  'Selamat datang': 'Welcome',
  'Penghuni Kamar': 'Resident of Room',
  'Data kamar belum tersedia': 'Room details are not available',
  'KEUANGAN': 'FINANCES',
  'Tagihan Kos': 'Boarding House Bill',
  'Belum ada tagihan': 'No bills yet',
  'Total Perlu Dibayar': 'Total Due',
  'Lihat Detail ➔': 'View Details ➔',
  'Pembayaran': 'Payments',
  'Tagihan & Riwayat Sewa': 'Bills & Rent History',
  'Lapor Kerusakan': 'Report a Problem',
  'Komplain Cepat 24 Jam': 'Report an Issue 24/7',
  'Pengumuman': 'Announcements',
  '& Agenda Kegiatan': '& Activities',
  'Lokasi & Sensor': 'Location & Sensors',
  'GPS dan gerakan ponsel': 'GPS and phone movement',
  'Kamar & Penghuni': 'Rooms & Residents',
  'Data Unit & Profil Warga': 'Room Details & Resident Profiles',
  'Pengumuman & Agenda': 'Announcements & Activities',
  'Lihat Semua': 'View All',
  'Penting': 'Important',
  'Info': 'Information',
  'Agenda': 'Activities',
  'Catatan Pengelola:': 'Manager Note:',
  'Tidak ada pengumuman baru.': 'There are no new announcements.',
  'Status Pembayaran Terkini': 'Latest Payment Status',
  'Riwayat': 'History',
  'Lunas': 'Paid',
  'Menunggu\nVerifikasi': 'Pending\nVerification',
  'Belum\nBayar': 'Unpaid',
  'Kosong': 'None',
  'Buat Pengumuman': 'Create Announcement',
  'Hapus pengumuman': 'Delete announcement',
  'Menghapus pengumuman ini': 'Delete this announcement',
  'Hapus pengumuman?': 'Delete announcement?',
  'Pengumuman ini akan dihapus permanen.': 'This announcement will be permanently deleted.',
  'Hapus': 'Delete',
  'Pengumuman dihapus': 'Announcement deleted',
  'Pengumuman berhasil dihapus.': 'Announcement deleted successfully.',
  'Pengumuman gagal dihapus': 'Could not delete announcement',
  'Pengumuman tidak ditemukan atau Anda tidak memiliki izin untuk menghapusnya.': 'Announcement not found or you do not have permission to delete it.',
  'Kategori': 'Category',
  'Judul': 'Title',
  'Isi Pengumuman': 'Announcement',
  'Batal': 'Cancel',
  'Terbitkan': 'Publish',
  'Pengumuman dari pengelola dan penghuni kos': 'Announcements from the manager and residents',
  'Memuat pengumuman...': 'Loading announcements...',
  'Pengumuman tidak dapat dimuat': 'Announcements could not be loaded',
  'Coba lagi': 'Try Again',
  'Belum ada pengumuman': 'No announcements yet',
  'Pengumuman dari pengelola dan penghuni kos akan muncul di sini.': 'Announcements from the manager and residents will appear here.',
  'Catatan pengelola:': 'Manager note:',
  'Contoh: Pengajian malam ini': 'Example: Evening gathering',
  'Tulis informasi untuk penghuni kos...': 'Write an announcement for residents...',
  'Kenali penghuni lain di KosSobat': 'Get to know other KosSobat residents',
  'Memuat data penghuni...': 'Loading resident details...',
  'Belum ada penghuni lain': 'No other residents yet',
  'Data penghuni lain akan muncul di sini setelah mereka mendaftar.': 'Other residents will appear here after they register.',
  'Cari nama, kamar, atau instansi...': 'Search by name, room, or organization...',
  'Daftar penghuni (': 'Resident List (',
  'Penghuni tidak ditemukan': 'No residents found',
  'Coba nama, kamar, atau kata kunci lain.': 'Try another name, room, or keyword.',
  'Alamat:': 'Address:',
  'Kampus / tempat kerja:': 'School / workplace:',
  'Pesan & Forum': 'Messages & Forum',
  'Forum Pengelola': 'Manager Forum',
  'Grup penghuni & pemilik': 'Resident & owner group',
  'Pesan penghuni': 'Message residents',
  'Pesan pemilik': 'Message the owner',
  'Pilih': 'Select',
  'pemilik kos': 'boarding house owner',
  'penghuni': 'resident',
  'Belum ada akun': 'No account',
  'yang tersedia.': 'is available.',
  'Ruang bersama': 'Group conversation',
  'Berbagi pesan dengan penghuni dan pemilik kos.': 'Share messages with residents and the boarding house owner.',
  'Percakapan pribadi': 'Private conversation',
  'Belum ada pesan': 'No messages yet',
  'Pesan yang dikirim akan muncul di percakapan ini.': 'Sent messages will appear in this conversation.',
  'Tulis pesan untuk penghuni dan pemilik...': 'Write a message to residents and the owner...',
  'Tulis pesan...': 'Write a message...',
  'Kirim pesan': 'Send message',
  'Laporan Penghuni': 'Resident Reports',
  'Laporan untuk properti Anda': 'Reports for your property',
  'Laporan kerusakan ke pemilik kos': 'Problem report for the boarding house owner',
  'Dokumentasi foto (opsional)': 'Photo evidence (optional)',
  'Ambil foto': 'Take Photo',
  'Menyiapkan kamera...': 'Preparing camera...',
  'Pilih foto': 'Choose Photo',
  'Foto kerusakan': 'Problem Photo',
  'Kirim laporan': 'Send Report',
  'Cari laporan...': 'Search reports...',
  'Cari laporan': 'Search reports',
  'Laporan masuk': 'Incoming Reports',
  'Riwayat laporan': 'Report History',
  'Belum ada laporan': 'No reports yet',
  'Laporan dari penghuni kos Anda akan muncul di sini.': 'Reports from your residents will appear here.',
  'Laporan yang Anda kirim akan tercatat di sini.': 'Reports you send will appear here.',
  'Laporan tidak ditemukan': 'No reports found',
  'Coba kata kunci atau kategori lain.': 'Try another keyword or category.',
  'Baru': 'New',
  'Semua': 'All',
  'Sedang Diproses': 'In Progress',
  'Sedang diproses': 'In Progress',
  'Tandai diproses': 'Mark as in progress',
  'Tandai selesai': 'Mark as completed',
  'Laporan untuk penghuni': 'Resident reports',
  'Buat laporan kerusakan': 'Create a Problem Report',
  'Notifikasi': 'Notifications',
  'Memuat notifikasi...': 'Loading notifications...',
  'Notifikasi tidak dapat dimuat': 'Notifications could not be loaded',
  'Belum ada notifikasi dari penghuni': 'No notifications from residents yet',
  'Laporan kerusakan dan konfirmasi pembayaran penghuni akan muncul di sini.': 'Resident problem reports and payment confirmations will appear here.',
  'Belum ada notifikasi': 'No notifications yet',
  'Pengumuman pemilik dan laporan kerusakan akan muncul di sini.': 'Owner announcements and problem reports will appear here.',
  'KOSSOBAT · PENGELOLA': 'KOSSOBAT · MANAGER',
  'SELAMAT DATANG': 'WELCOME',
  'Pantau aktivitas dan kebutuhan kosmu dari satu tempat.': 'Keep track of your boarding house from one place.',
  'PEMASUKAN': 'INCOME',
  'Pembayaran penghuni': 'Resident payments',
  'Total pemasukan': 'Total income',
  'Lihat Detail': 'View Details',
  'Pengingat tagihan ·': 'Bill reminder ·',
  'penghuni belum melakukan pembayaran bulan ini.': 'residents have not paid this month.',
  'penghuni lainnya': 'other residents',
  'Beri Info / Kelola Tagihan': 'Send Reminder / Manage Bills',
  'Kamar terdaftar': 'Registered rooms',
  'Kamar terisi': 'Occupied rooms',
  'Kamar kosong': 'Vacant rooms',
  'Lantai': 'Floor',
  'Kamar': 'Room',
  '· Lantai': '· Floor',
  'Kelola kegiatan kos': 'Manage boarding house activities',
  'Menu utama': 'Main menu',
  'Properti belum tersedia': 'Property not available',
  'Akun Anda belum terhubung dengan properti kos.': 'Your account is not linked to a boarding house property.',
  'Data properti belum ditemukan di akun ini.': 'No property was found for this account.',
  'Beranda aktif': 'Home, selected',
  'Pesan aktif': 'Messages, selected',
  'Pengingat otomatis ·': 'Automatic reminder ·',
  'penghuni belum menyelesaikan pembayaran bulan ini.': 'residents have not completed payment this month.',
  'Tagihan akan dikirim ke akun penghuni yang dipilih.': 'The bill will be sent to the selected resident.',
  'Belum ada penghuni': 'No residents yet',
  'Penghuni akan muncul setelah mendaftar ke kos Anda.': 'Residents will appear after registering at your boarding house.',
  'Buat tagihan': 'Create Bill',
  'Ingatkan': 'Remind',
  'Ingatkan semua yang belum bayar (': 'Remind all residents with unpaid bills (',
  'Tagihan diterbitkan (': 'Issued Bills (',
  'Tagihan yang dibuat akan tampil di sini dan di akun penghuni.': 'Created bills will appear here and in the resident account.',
  'Jatuh tempo': 'Due date',
  'Bukti pembayaran penghuni': 'Resident payment receipt',
  'Dikirim': 'Sent',
  '. Ketuk untuk memperbesar.': '. Tap to enlarge.',
  'Konfirmasi dikirim': 'Confirmation sent',
  ' (tanpa lampiran foto).': ' (no photo attached).',
  'Konfirmasi lunas': 'Confirm as paid',
  'Ubah tagihan': 'Edit Bill',
  'Periode, contoh: Desember 2026': 'Period, e.g. December 2026',
  'Nominal, contoh: 750000': 'Amount, e.g. 750000',
  'Jatuh tempo: YYYY-MM-DD': 'Due date: YYYY-MM-DD',
  'Profil Pemilik': 'Owner Profile',
  'Pemilik kos': 'Boarding house owner',
  'Properti terdaftar': 'Registered Property',
  'Belum ada properti yang terhubung.': 'No property is connected yet.',
  'Keluar dari akun': 'Sign Out',
  'Tagihan Penghuni': 'Resident Bills',
  'Terbitkan tagihan dan periksa pembayaran': 'Issue bills and check payments',
  'Pengingat otomatis': 'Automatic reminder',
  'Daftar penghuni': 'Resident List',
  'Tagihan diterbitkan': 'Bill issued',
  'Belum dibuatkan tagihan': 'No bill has been created',
  'Belum bayar': 'Unpaid',
  'Menunggu verifikasi pembayaran': 'Awaiting payment verification',
  'Bukti pembayaran': 'Payment receipt',
  'Konfirmasi pembayaran': 'Payment confirmation',
  'Pilih dari galeri': 'Choose from gallery',
  'Foto bukti': 'Receipt photo',
  'Kirim bukti & konfirmasi bayar': 'Send receipt & payment confirmation',
  'Bukti pembayaran terkirim:': 'Payment receipt sent:',
  'Menunggu pemeriksaan bukti pembayaran oleh pengelola.': 'Waiting for the manager to review the payment receipt.',
  'Pembayaran telah dicatat lunas.': 'Payment has been recorded as paid.',
  'Alamat surel belum tersedia': 'Email address not available',
  'Alamat surel belum diisi': 'Email address not provided',
  'belum diisi': 'not provided',
  'Alamat surel': 'Email address',
  'Nama lengkap': 'Full name',
  'Nomor telepon': 'Phone number',
  'Alamat Asal': 'Home Address',
  'Alamat asal': 'Home address',
  'Jalan / No. Rumah': 'Street / House number',
  'Desa / Kelurahan': 'Village / Subdistrict',
  'Kecamatan': 'District',
  'Kabupaten / Kota': 'City / Regency',
  'Provinsi': 'Province',
  'Kode Pos (opsional)': 'Postal Code (optional)',
  'Kode Pos': 'Postal Code',
  'Pekerjaan': 'Occupation',
  'Instansi': 'Organization',
  'Memuat informasi penghuni...': 'Loading resident information...',
  'Ubah foto profil': 'Change profile photo',
  'Foto Profil': 'Profile Photo',
  'Pilih kamera untuk mengambil foto atau galeri untuk memilih foto yang sudah ada.': 'Use the camera to take a photo or the gallery to choose an existing one.',
  'Ambil foto dengan kamera': 'Take a photo with the camera',
  'Profil diperbarui': 'Profile updated',
  'Profil gagal disimpan. Silakan coba lagi.': 'Could not save profile. Please try again.',
  'Bergabung dengan hunian kos': 'Join a boarding house',
  'Identitas Diri': 'Personal Details',
  'Nama Lengkap': 'Full Name',
  'Nomor Telepon Aktif': 'Active Phone Number',
  'Alamat surel aktif': 'Active Email Address',
  'Tulis pekerjaan Anda': 'Enter your occupation',
  'Instansi / Keterangan': 'Organization / Details',
  '(Opsional)': '(Optional)',
  'Informasi Hunian': 'Boarding House Information',
  'Data hunian Anda akan langsung terhubung ke akun pengelola kos utama.': 'Your housing details will be linked to the main boarding house manager account.',
  'Nama Kos': 'Boarding House Name',
  'Kosongkan untuk otomatis ke kos utama': 'Leave blank to join the main boarding house automatically',
  'Jika dikosongkan, akun otomatis terhubung ke properti pemilik kos.': 'If left blank, your account will be linked to the owner’s property automatically.',
  'Nomor Kamar': 'Room Number',
  'Keamanan Akun': 'Account Security',
  'Kata Sandi Baru': 'New Password',
  'Minimal 8 karakter': 'At least 8 characters',
  'Konfirmasi Kata Sandi': 'Confirm Password',
  'Ulangi kata sandi baru': 'Re-enter the new password',
  'Saya menyetujui': 'I agree to the',
  'Syarat & Ketentuan': 'Terms & Conditions',
  'serta': 'and',
  'Tata Tertib Kos': 'Boarding House Rules',
  'yang berlaku untuk kenyamanan bersama.': 'for everyone’s comfort.',
  'Sudah punya akun?': 'Already have an account?',
  'Lokasi perangkat': 'Device Location',
  'Ambil posisi GPS saat ini, lalu buka titik tersebut di Google Maps. Lokasi hanya diambil saat kamu menekan tombol atau menggoyangkan ponsel dengan sensor aktif.': 'Get your current GPS location and open it in Google Maps. Location is only accessed when you tap the button or shake your phone while the sensor is active.',
  'Koordinat saat ini': 'Current Coordinates',
  'Lintang:': 'Latitude:',
  'Bujur:': 'Longitude:',
  'Ketelitian sekitar': 'Accuracy about',
  'meter': 'meters',
  'Lihat di Google Maps': 'View in Google Maps',
  'Sensor akselerometer': 'Accelerometer Sensor',
  'Aktifkan deteksi gerakan, lalu goyangkan ponsel untuk mengambil atau memperbarui posisi GPS.': 'Enable motion detection, then shake your phone to get or update your GPS location.',
  'Gerakan terakhir terdeteksi pukul': 'Last movement detected at',
  'Aplikasi hanya memakai lokasi saat fitur ini dibuka. Pelacakan lokasi latar belakang tidak digunakan.': 'The app only accesses location while this feature is open. Background location tracking is not used.',
  'Data profil gagal dimuat.': 'Could not load profile.',
  'Gagal keluar': 'Could not sign out',
  'Silakan coba lagi.': 'Please try again.',
  'Data belum lengkap': 'Missing information',
  'Isi judul dan isi pengumuman terlebih dahulu.': 'Enter an announcement title and message first.',
  'Akun pemilik belum terhubung dengan properti kos.': 'The owner account is not linked to a boarding house.',
  'Izin kamera diperlukan': 'Camera permission required',
  'Izinkan KosSobat menggunakan kamera untuk memotret kerusakan.': 'Allow KosSobat to use the camera to photograph the problem.',
  'Aktifkan izin kamera KosSobat melalui pengaturan perangkat atau browser.': 'Enable KosSobat camera access in your device or browser settings.',
  'Izinkan KosSobat memakai kamera untuk memotret bukti transfer.': 'Allow KosSobat to use the camera to photograph the payment receipt.',
  'Aktifkan izin kamera KosSobat melalui Pengaturan perangkat.': 'Enable KosSobat camera access in your device settings.',
  'Peta tidak dapat dibuka': 'Could not open map',
  'Memuat ringkasan kos...': 'Loading boarding house summary...',
  'Data belum dapat dimuat': 'Data could not be loaded',
  'Pengumuman diterbitkan': 'Announcement published',
  'Pengumuman berhasil dikirim kepada penghuni kos.': 'The announcement was sent to residents.',
  'Periksa data tagihan': 'Check bill details',
  'Isi periode, nominal lebih dari nol, dan tanggal jatuh tempo dengan format tahun-bulan-tanggal.': 'Enter the period, an amount greater than zero, and a due date in year-month-day format.',
  'Tagihan diperbarui': 'Bill updated',
  'Tagihan gagal dibuat': 'Could not create bill',
  'Tagihan gagal diperbarui': 'Could not update bill',
  'Foto atau pilih bukti transfer/pembayaran terlebih dahulu sebelum mengirim konfirmasi.': 'Take or choose a payment receipt before sending your confirmation.',
  'Bukti pembayaran disimpan di perangkat dan akan dikirim otomatis saat koneksi kembali.': 'The payment receipt was saved on your device and will be sent automatically when you reconnect.',
  'Bukti pembayaran sudah dikirim untuk diperiksa pemilik kos.': 'The payment receipt was sent to the boarding house owner for review.',
  'Informasi tagihan bulan ini telah dikirim kepada penghuni.': 'This month’s bill information was sent to the residents.',
  'Status tagihan gagal diperbarui': 'Could not update bill status',
  'Pengingat terkirim': 'Reminder sent',
  'Gagal mengirim pengingat': 'Could not send reminder',
  'Sebagian pengingat gagal dikirim': 'Some reminders could not be sent',
  'Foto tidak dapat dipilih': 'Could not choose photo',
  'Kamera tidak dapat dibuka': 'Could not open camera',
  'Foto tidak dapat diambil': 'Could not take photo',
  'Isi judul dan detail laporan terlebih dahulu.': 'Enter a report title and details first.',
  'Laporan terkirim': 'Report sent',
  'Pemilik kos dapat melihat laporan ini sekarang.': 'The boarding house owner can now view this report.',
  'Gagal mengirim laporan': 'Could not send report',
  'Status tidak dapat diperbarui': 'Could not update status',
  'Bukti pembayaran diperlukan': 'Payment receipt required',
  'Konfirmasi disimpan sementara': 'Confirmation saved temporarily',
  'Bukti & konfirmasi terkirim': 'Receipt & confirmation sent',
  'Gagal mengirim konfirmasi': 'Could not send confirmation',
  'Gagal membuka peta': 'Could not open map',
  'Alamat surel tidak tersedia': 'Email address not available',
  'Alamat surel akun tidak dapat ditemukan untuk mengirim tautan pengaturan ulang.': 'The account email address could not be found to send a password reset link.',
  'Surel terkirim': 'Email sent',
  'Tautan pengaturan ulang kata sandi dikirim ke': 'A password reset link was sent to',
  'Gagal mengirim surel': 'Could not send email',
  'Bahasa yang digunakan saat ini: Bahasa Indonesia.': 'Current language: English.',
  '1. Jam Malam: Gerbang dikunci pkl 22.00.\n2. Pembayaran sewa paling lambat tgl 15 tiap bulan.\n3. Kendala fasilitas laporkan via menu Lapor Kerusakan.': '1. Quiet hours: the gate is locked at 10:00 PM.\n2. Rent is due by the 15th of each month.\n3. Report facility problems using the Report a Problem menu.',
  'Alamat asal belum diisi': 'Home address not provided',
  'Email belum diisi': 'Email address not provided',
  'Nomor telepon belum diisi': 'Phone number not provided',
  'Pekerjaan belum diisi': 'Occupation not provided',
  'Penghuni akan muncul di sini setelah mendaftar dengan nama kos yang sama.': 'Residents will appear here after registering under the same boarding house name.',
  'Data penghuni gagal dimuat.': 'Could not load residents.',
  'Data properti gagal dimuat.': 'Could not load property details.',
  'Data tagihan gagal dimuat.': 'Could not load bills.',
  'Notifikasi gagal dimuat.': 'Could not load notifications.',
  'Tagihan gagal dimuat.': 'Could not load bills.',
  'Coba lagi saat perangkat memiliki koneksi internet.': 'Try again when your device has an internet connection.',
  'Lokasi tidak dapat diambil. Periksa izin dan GPS perangkat.': 'Could not get your location. Check your device permissions and GPS.',
  'Izin sensor gerak tidak diberikan.': 'Motion sensor permission was not granted.',
  'Akselerometer tidak tersedia pada perangkat ini.': 'The accelerometer is not available on this device.',
  'Pengingat tagihan bulan': 'Bill reminder for',
  'melalui pesan dan notifikasi.': 'via messages and notifications.',
  'Konfirmasi pembayaran akan dikirim saat perangkat terhubung kembali ke internet.': 'Payment confirmation will be sent when your device reconnects to the internet.',
  'Tanggal jatuh tempo': 'Due date',
  'Periksa izin dan GPS perangkat.': 'Check your device permissions and GPS.',
  'Sensor gerak tidak dapat diaktifkan.': 'Could not activate the motion sensor.',
  'Tidak ada koneksi internet.': 'No internet connection.',
  'Sambungkan internet lalu coba lagi.': 'Connect to the internet and try again.',
  'Keterangan (opsional)': 'Notes (optional)',
  'Pratinjau bukti': 'Receipt preview',
  'Tutup pratinjau bukti': 'Close receipt preview',
  'Hapus bukti': 'Remove receipt',
  'Hapus foto': 'Remove photo',
  'Cari penghuni': 'Search residents',
  'Hapus pencarian': 'Clear search',
  'Cari nama, kamar, atau kontak...': 'Search by name, room, or contact...',
  'Kamar Kosong': 'Vacant Rooms',
  'Kamar Terisi': 'Occupied Rooms',
  'Total Kamar': 'Total Rooms',
  'Perbarui lokasi saya': 'Update my location',
  'Ambil lokasi saya': 'Get my location',
  'Sensor gerak aktif. Goyangkan ponsel untuk mengambil lokasi.': 'Motion sensor is active. Shake your phone to get your location.',
  'Tampilkan kata sandi': 'Show password',
  'Sembunyikan kata sandi': 'Hide password',
  'Mengirim surel...': 'Sending email...',
  'Kirim ulang surel konfirmasi': 'Resend confirmation email',
  'Pendaftaran berhasil. Verifikasi alamat surel Anda terlebih dahulu, lalu masuk dengan akun baru.': 'Registration successful. Verify your email address, then sign in with your new account.',
  'Silakan periksa alamat surel/nomor telepon dan kata sandi Anda.': 'Check your email address or phone number and password.',
  'Alamat surel belum dikonfirmasi. Buka surel konfirmasi dari Supabase sebelum masuk.': 'Your email address is not confirmed. Open the confirmation email from Supabase before signing in.',
  'Surel konfirmasi dikirim ulang. Periksa kotak masuk dan folder sampah.': 'Confirmation email resent. Check your inbox and spam folder.',
  'Gagal mengirim ulang surel konfirmasi.': 'Could not resend confirmation email.',
  'Masukkan alamat surel yang digunakan saat mendaftar.': 'Enter the email address used to register.',
  'Masukkan alamat surel terdaftar terlebih dahulu untuk mengirim tautan pengaturan ulang kata sandi.': 'Enter your registered email address to receive a password reset link.',
  'Tautan pengaturan ulang kata sandi telah dikirim ke': 'A password reset link was sent to',
  'Gagal mengirim surel pengaturan ulang kata sandi.': 'Could not send the password reset email.',
  'Pilih bahasa aplikasi': 'Select the app language',
  'Selesai': 'Done',
  'Bahasa gagal diubah': 'Could not change language',
  'Bahasa & Wilayah': 'Language & Region',
  'Pilihan bahasa tidak dapat disimpan.': 'The language preference could not be saved.',
  'Kos': 'Boarding house',
  'Belum terhubung': 'Not connected',
  'Belum ditentukan': 'Not specified',
  'Perubahan informasi kos hanya dapat dilakukan oleh pemilik/admin.': 'Only the owner or administrator can change boarding house information.',
  'Belum diisi': 'Not provided',
  'Muat ulang daftar penghuni': 'Refresh resident list',
  'Laporan': 'Reports',
  'Rincian tagihan belum tersedia': 'Bill details are not available',
  'Kos belum terhubung': 'Boarding house not connected',
  'Mengirim tautan...': 'Sending link...',
  'Posisi perangkat dan gerakan ponsel': 'Device location and phone movement',
  'Aktifkan deteksi goyangan': 'Enable shake detection',
  'Matikan deteksi goyangan': 'Disable shake detection',
  'Gerakan terdeteksi, sedang memperbarui posisi GPS...': 'Movement detected, updating GPS location...',
  'Sensor aktif. Goyangkan ponsel untuk mengambil atau memperbarui lokasi.': 'Sensor is active. Shake your phone to get or update your location.',
  'Laporan kerusakan dan konfirmasi pembayaran': 'Problem reports and payment confirmations',
  'Pengumuman pemilik dan laporan kerusakan': 'Owner announcements and problem reports',
  'pembayaran': 'payment',
  'LAPORAN PENGHUNI': 'RESIDENT REPORT',
  'pengingat': 'reminder',
  'BELUM BAYAR BULAN INI': 'UNPAID THIS MONTH',
  'PEMBAYARAN PENGHUNI': 'RESIDENT PAYMENT',
  'laporan': 'report',
  'LAPORAN KERUSAKAN': 'PROBLEM REPORT',
  'penting': 'important',
  'PENGUMUMAN PENTING': 'IMPORTANT ANNOUNCEMENT',
  'agenda': 'activity',
  'AGENDA': 'ACTIVITY',
  'PENGUMUMAN': 'ANNOUNCEMENT',
  'lunas': 'paid',
  'belum bayar': 'unpaid',
  'belum dibuatkan tagihan': 'bill not created yet',
  'Belum dibuatkan tagihan bulan ini': 'No bill has been created this month',
  '· Jatuh tempo': '· Due date',
  '(tanpa lampiran foto).': '(no photo attached).',
  'Belum dibayar': 'Unpaid',
  'Alamat belum diisi': 'Address not provided',
  'kamar ·': 'rooms ·',
  'lantai': 'floors',
  'Profil aktif': 'Profile, selected',
  ' | Tekan untuk menelepon': ' | Tap to call',
  'Belum ada penghuni terdaftar': 'No registered residents yet',
  'Tagihan & Pembayaran': 'Bills & Payments',
  '. Konfirmasi pembayaran akan dikirim saat perangkat terhubung kembali ke internet.': '. Payment confirmation will be sent when your device reconnects to the internet.',
  'Tanpa koneksi internet. Menampilkan data tersimpan': 'No internet connection. Showing saved data',
  'Tagihan yang diterbitkan pengelola akan tampil di sini.': 'Bills issued by the manager will appear here.',
  'Bukti pembayaran (foto / struk transfer)': 'Payment receipt (photo / transfer receipt)',
  'Pratinjau bukti pembayaran': 'Payment receipt preview',
  'Bukti pembayaran terkirim': 'Payment receipt sent',
  'Menyimpan...': 'Saving...',
  'Simpan': 'Save',
  'Daftar,\nAkun Penghuni!': 'Register,\nResident Account!',
  'Nama kampus & jurusan, perusahaan, dll.': 'School and major, company, etc.',
  'Provinsi, misal: Jawa Timur': 'Province, e.g. East Java',
  'Daftar ➔': 'Register ➔',
  'Mendaftarkan akun...': 'Creating account...',
  'Pemilik': 'Owner',
  'pemilik': 'owner',
  'Tutup kamera': 'Close camera',
  'Muat ulang': 'Refresh',
  'Jelaskan kerusakan dan lokasinya...': 'Describe the problem and its location...',
  'Pratinjau foto kerusakan': 'Problem photo preview',
  'Google Maps': 'Google Maps',
  'Panduan': 'Guide',
  'English': 'English',
  'INFO': 'INFO',
  'PENTING': 'IMPORTANT',
  'KOSKU': 'MY BOARDING HOUSE',
  'Perubahan tagihan berhasil disimpan.': 'Bill changes were saved.',
  'Tagihan sudah tersedia di halaman pembayaran penghuni.': 'The bill is now available on the resident payment page.',
  'Bukti pembayaran terkirim untuk diperiksa pemilik kos.': 'The payment receipt was sent to the boarding house owner for review.',
};

type LanguageContextValue = {
  language: AppLanguage;
  changeLanguage: (language: AppLanguage) => Promise<void>;
};

const LanguageContext = createContext<LanguageContextValue>({
  language: 'id',
  changeLanguage: async () => { },
});

export function translateText(text: string, language: AppLanguage): string {
  if (language === 'id') return text;

  const exactTranslation = ENGLISH_TRANSLATIONS[text.trim()];
  if (exactTranslation) {
    const leadingSpace = text.match(/^\s*/)?.[0] ?? '';
    const trailingSpace = text.match(/\s*$/)?.[0] ?? '';
    return `${leadingSpace}${exactTranslation}${trailingSpace}`;
  }

  const residentCount = text.match(/^Daftar penghuni \((\d+)\)$/);
  if (residentCount) return `Resident List (${residentCount[1]})`;

  const issuedBillsCount = text.match(/^Tagihan diterbitkan \((\d+)\)$/);
  if (issuedBillsCount) return `Issued Bills (${issuedBillsCount[1]})`;

  const roomAndFloor = text.match(/^Kamar (.+) · Lantai (.+)$/);
  if (roomAndFloor) return `Room ${roomAndFloor[1]} · Floor ${roomAndFloor[2]}`;

  const phoneResident = text.match(/^Telepon (.+)$/);
  if (phoneResident) return `Call ${phoneResident[1]}`;

  const reportPhoto = text.match(/^Foto dokumentasi (.+)$/);
  if (reportPhoto) return `Photo documentation for ${reportPhoto[1]}`;

  const paymentReceipt = text.match(/^Bukti pembayaran (.+)$/);
  if (paymentReceipt) return `Payment receipt for ${paymentReceipt[1]}`;

  const welcome = text.match(/^Selamat datang(, .+)?!$/);
  if (welcome) return `Welcome${welcome[1] ?? ''}!`;

  const emailResetSent = text.match(/^Tautan pengaturan ulang kata sandi (?:telah )?dikirim ke (.+)\. Periksa kotak masuk (?:atau )?folder sampah(?: Anda)?\.?$/);
  if (emailResetSent) return `A password reset link was sent to ${emailResetSent[1]}. Check your inbox or spam folder.`;

  const reminder = text.match(/^Informasi tagihan bulan (.+) telah dikirim ke (.+) melalui pesan dan notifikasi\.$/);
  if (reminder) return `The bill reminder for ${translateText(reminder[1], language)} was sent to ${reminder[2]} via messages and notifications.`;

  const billUpdated = text.match(/^Perubahan tagihan (.+) berhasil disimpan\.$/);
  if (billUpdated) return `Changes to ${billUpdated[1]}'s bill have been saved.`;

  const billPublished = text.match(/^Tagihan untuk (.+) sudah tersedia di halaman pembayaran penghuni\.$/);
  if (billPublished) return `The bill for ${billPublished[1]} is now available on the resident payment page.`;

  const remindersSent = text.match(/^Pesan pengingat pembayaran (.+) berhasil dikirim ke (\d+) penghuni\.$/);
  if (remindersSent) return `Payment reminders for ${translateText(remindersSent[1], language)} were sent to ${remindersSent[2]} residents.`;

  const simpleEmailResetSent = text.match(/^Tautan pengaturan ulang kata sandi dikirim ke (.+)\.$/);
  if (simpleEmailResetSent) return `A password reset link was sent to ${simpleEmailResetSent[1]}.`;

  const example = text.match(/^Contoh: (.+)$/);
  if (example) return `Example: ${example[1]}`;

  const monthAndYear = text.match(/^(Januari|Februari|Maret|April|Mei|Juni|Juli|Agustus|September|Oktober|November|Desember) (\d{4})$/);
  if (monthAndYear) {
    const englishMonths: Record<string, string> = {
      Januari: 'January',
      Februari: 'February',
      Maret: 'March',
      April: 'April',
      Mei: 'May',
      Juni: 'June',
      Juli: 'July',
      Agustus: 'August',
      September: 'September',
      Oktober: 'October',
      November: 'November',
      Desember: 'December',
    };
    return `${englishMonths[monthAndYear[1]]} ${monthAndYear[2]}`;
  }

  return text;
}

export function formatLocalizedDate(
  value: Date | string | number,
  language: AppLanguage,
  options: Intl.DateTimeFormatOptions,
) {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(language === 'id' ? 'id-ID' : 'en-US', options).format(date);
}

export function LanguageProvider({ children }: PropsWithChildren) {
  const [language, setLanguage] = useState<AppLanguage>('id');

  useEffect(() => {
    void AsyncStorage.getItem(LANGUAGE_STORAGE_KEY)
      .then((storedLanguage) => {
        if (storedLanguage === 'id' || storedLanguage === 'en') setLanguage(storedLanguage);
      })
      .catch((error) => console.error('Gagal memuat pilihan bahasa:', error));
  }, []);

  const changeLanguage = useCallback(async (nextLanguage: AppLanguage) => {
    await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, nextLanguage);
    setLanguage(nextLanguage);
  }, []);

  const value = useMemo(() => ({ language, changeLanguage }), [changeLanguage, language]);

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function useLocalizedAlert() {
  const { language } = useLanguage();

  return useCallback((
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: AlertOptions,
  ) => {
    Alert.alert(
      translateText(title, language),
      message ? translateText(message, language) : undefined,
      buttons?.map((button) => ({
        ...button,
        text: button.text ? translateText(button.text, language) : undefined,
      })),
      options,
    );
  }, [language]);
}
