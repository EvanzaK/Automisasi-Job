# Temu - Asisten Pencarian dan Pelamaran Kerja

Implementasi full-stack berdasarkan PRD v1.0 Final dan desain `Temu.figcraft`.

## Fitur Utama

- **Dashboard responsif 1:1 sesuai `Temu.figcraft`**: 5 halaman (`Ringkasan`, `Lowongan`, `Lamaran`, `Analitik`, `Otomasi`) dan seluruh 15 dialog interaktif (Desktop & Mobile).
- **Mode Simulasi (Demo) & Mode Pribadi terisolasi (`FR-17`, `FR-31`)**:
  - Mode Simulasi langsung dapat dibuka untuk demo portofolio dengan tombol **Atur ulang demo**.
  - Mode Pribadi dilindungi sesi pemilik (`HttpOnly` cookie + verifikasi kata sandi; bawaan lokal `temu2026`).
- **Mesin Keputusan 8 Langkah (`shared/engine.ts`)**:
  - Deduplikasi lintas sumber (`sourceJobId`, `companyJobId`, URL tujuan, serta dugaan duplikat kemiripan judul).
  - Evaluasi syarat wajib, toleransi pengalaman (bulan), kebijakan gaji kosong (`skip`/`review`/`continue`), remote tanpa bukti Indonesia, konflik paket antar aturan, serta batas posisi per perusahaan (*rolling window*).
  - Perhitungan skor 4 komponen (`Skill utama 35`, `Proyek/Pengalaman 30`, `Level 20`, `Preferensi 15`) dengan rentang ketidakpastian (`scoreMin`-`scoreMax`) untuk data belum lengkap.
- **Tinjauan Wajib Tulisan AI & Anti-Halusinasi (`FR-12`, `FR-14`, `FR-22`, `FR-24`)**:
  - Seluruh CV turunan, surat pengantar, dan jawaban AI wajib ditinjau dan disetujui per item sebelum ekspor PDF atau melamar.
  - Perubahan CV utama membuka kembali tinjauan draf aktif tanpa mengubah riwayat terkirim.
  - Ekspor PDF menghasilkan teks bersih ATS-friendly via cetak browser.
- **Target Biaya Rp0**:
  - Cloudflare Workers + Hono + Cloudflare D1 (Drizzle ORM) + Cron Triggers (`*/15 * * * *`) untuk pemulihan antrean + Workers AI (`Llama 3.3 70B Instruct FP8 Fast`, kuota gratis 10.000 Neurons/hari dengan fallback lokal otomatis) + Google Apps Script (`scripts/gmail-importer.gs`).

## Menjalankan Secara Lokal (Node 18+)

```powershell
npm install
npm run dev
```

- Frontend: `http://127.0.0.1:5173`
- API lokal (D1-compatible SQLite persisten di `.data/temu.sqlite`): `http://127.0.0.1:8787`
- Kata sandi Mode Pribadi lokal: `temu2026` (ubah lewat env `OWNER_PASSWORD`)

## Pengujian Otomatis

```powershell
npm test
npm run build
```

## Deploy ke Cloudflare Workers (Rp0)

1. Buat database D1 dan perbarui `database_id` di `wrangler.toml`:
   ```powershell
   npx wrangler d1 create temu-db
   npx wrangler d1 migrations apply temu-db --remote
   ```
2. Atur secret produksi:
   ```powershell
   npx wrangler secret put OWNER_PASSWORD
   npx wrangler secret put SESSION_SECRET
   npx wrangler secret put IMPORT_WEBHOOK_SECRET
   ```
3. Build dan deploy:
   ```powershell
   npm run cf:deploy
   ```
4. Pasang `scripts/gmail-importer.gs` di Google Apps Script dengan trigger setiap 15 menit.
