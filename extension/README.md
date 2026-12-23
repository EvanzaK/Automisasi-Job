# Temu Autofill Companion v2.0 (Chrome Extension)

Ekstensi Chrome Manifest V3 untuk memindai daftar lowongan di Glints/LinkedIn/web loker dan mengisi formulir lamaran secara penuh (termasuk upload PDF CV & jawaban pertanyaan AI) dengan tetap aman (Anda sendiri yang menekan tombol Submit).

## Cara Memasang / Memperbarui (30 Detik)
1. Buka Google Chrome, ketik di kolom alamat: `chrome://extensions`
2. Nyalakan sakelar **Developer mode** (pojok kanan atas).
3. Jika baru pertama kali: klik **Load unpacked** → pilih folder `extension`.
   Jika sudah terpasang sebelumnya: cukup klik ikon **Reload (↻)** pada kartu **Temu Autofill Companion**.
4. Klik ikon **Temu Companion** → masukkan kata sandi **Mode Pribadi** Anda.

## Fitur v2.0
- **1-Klik Isi Form Penuh + Auto-Upload PDF CV + Jawab AI:**
  - Otomatis mengisi Nama, Email, HP, Domisili, LinkedIn, GitHub, Portofolio, Ekspektasi Gaji, Ketersediaan, Surat Pengantar, `<select>` dropdown (Negara/Pendidikan/Pola kerja), dan pilihan radio.
  - Otomatis mengunduh **file PDF CV asli** dari Temu dan melampirkannya ke `<input type="file">`.
  - Otomatis memindai semua pertanyaan custom kosong di halaman, menjawabnya lewat Bank Jawaban & Workers AI, lalu mengisinya langsung ke form.
- **1-Klik Pindai Daftar Loker di Halaman Ini:** saat membuka halaman pencarian Glints, LinkedIn, atau web loker, tangkap banyak lowongan sekaligus untuk langsung difilter otomatis oleh Temu.
- **1-Klik Tandai Sudah Dilamar:** catat langsung ke riwayat lamaran Temu setelah Anda menekan tombol Submit di situs.
