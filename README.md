# Jurnal Kaiara

Jurnal pribadi tumbuh kembang anak: pertumbuhan, MPASI, kesehatan, vaksinasi, milestone, dokumentasi,
tidur & wake window, dan jurnal BAB.
Progressive Web App (PWA) **local-first & offline-first** — tanpa akun, tanpa server, tanpa cloud.
Semua data (termasuk foto & video) tersimpan hanya di browser perangkat (IndexedDB).

> Aplikasi ini bukan perangkat medis dan tidak memberikan diagnosis.

## Menjalankan

```bash
npm install
npm run dev          # server pengembangan
npm run typecheck    # pemeriksaan TypeScript
npm test             # unit test (Vitest + fake-indexeddb)
npm run build        # build produksi ke dist/ (termasuk service worker)
npm run preview      # menjalankan hasil build
```

### Deploy ke GitHub Pages
Workflow `.github/workflows/deploy-pages.yml` berjalan setiap push ke `main` (atau manual): `npm ci` → typecheck →
unit test → build dengan `BASE_PATH=/<nama-repo>/` → publikasi `dist/` ke GitHub Pages.
Syarat sekali saja: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
Alamat: `https://<owner>.github.io/jurnal-kaiara/`.

`dist/` adalah situs statis. Hosting di layanan statis apa pun dengan **HTTPS** (wajib untuk service worker & instalasi PWA).
Routing memakai hash (`#/…`) dan `base: './'`, sehingga dapat dipasang di sub-path (mis. GitHub Pages).

### Memasang di Android
Buka situs di Chrome → menu ⋮ → **Tambahkan ke layar utama / Instal aplikasi**
(atau tombol **Pasang** di menu *Lainnya*). Setelah aset termuat sekali, aplikasi dapat dipakai sepenuhnya offline.

### Memasang di iPhone/iPad

iOS tidak menampilkan tombol pasang otomatis. Di Safari: **Bagikan → Tambahkan ke Layar Utama → Tambahkan**.
Aplikasi menampilkan panduan ini (Dashboard & menu Lainnya) hanya di iPhone/iPad yang belum membukanya dari
Layar Utama — termasuk iPadOS yang mengaku "Macintosh". Penting: **data di Safari dan aplikasi Home Screen
tersimpan terpisah**; pasang dulu sebelum mencatat, atau pindahkan data lewat backup → restore.

## Teknologi

React 19 · TypeScript · Vite · Tailwind CSS 4 · Dexie (IndexedDB) · Recharts · date-fns · JSZip · Lucide ·
vite-plugin-pwa (Workbox). Tambahan: **jsPDF + jspdf-autotable** untuk laporan PDF yang dibuat di perangkat
(dimuat *lazy* hanya saat ekspor).

## Struktur

```
src/
  components/   ui/ (Button, Field, Modal, …), layout/ (AppShell, BottomNav, …), media/ (picker, viewer)
  db/           schema.ts (Dexie), seed.ts (profil awal), repo.ts (operasi atomik + media), media.ts, settings.ts
  features/
    dashboard/ profile/ growth/ (who/: data & z-score) mpasi/ health/ vaccination/
    milestones/ documentation/ backup/ reports/ (csv, json, pdf) settings/ more/
    sleep/ (logic.ts murni: rolling 24 jam, wake window, target AASM; repo.ts transaksi) stool/
  hooks/        useNow, useForm, useProfile, useObjectUrl, useStorageInfo, useOnlineStatus, useInstallPrompt
  lib/          dates, format, validation, storage, image, download, constants, id
  types/        tipe entitas
scripts/        generate-who-data.mjs, generate-icons.mjs
tests/unit/     z-score, tanggal, validasi, backup/restore, CSV, tidur, BAB, migrasi & backup v2
```

## Design system

Token warna terpusat di `src/styles/index.css` (mode terang & gelap). Enam warna merek, masing-masing satu peran:

| Warna | Hex | Peran |
|---|---|---|
| Deep Forest (= Green) | `#0F3D3A` | Identitas: teks utama, navigasi, hero, tombol primer |
| Warm Sand | `#F2E6D6` | Fondasi: latar aplikasi, garis, badge netral |
| Cream | `#F5DABF` | Fondasi: permukaan sekunder (tile), teks di atas Deep Forest |
| Golden Hour | `#F4B13B` | Aksen interaktif: pilihan aktif, navigasi aktif, fokus (teks di atasnya selalu Deep Forest) |
| Terracotta Clay | `#E0745E` | Aksen hangat: label kecil, tautan, penanda, garis data anak di grafik |
| Bordo | `#6C151E` | Aksen kontras, selektif: hanya tindakan berisiko & peringatan |

Komponen memakai token semantik (`ink`, `muted`, `canvas`, `paper`, `tile`, `strong`, `primary`, `on-gold`,
`danger`, `danger-soft`, …). Kontras teks ≥ 4,5:1 di kedua mode. Mode tampilan (sistem/terang/gelap) dipilih di
Pengaturan dan hanya disimpan di `localStorage` perangkat. Font Fraunces & Plus Jakarta Sans dibundel lokal.

## Standar pertumbuhan WHO

- **Sumber**: WHO Child Growth Standards (2006), 0–5 tahun — tabel LMS resmi dari paket R WHO
  [`anthro`](https://github.com/WorldHealthOrganization/anthro) (`data-raw/growthstandards/*.txt`),
  versi paket `1.1.0.9000`, commit `b776d8a12b1c97369c748b561159fd2ec4f4db58`.
- File `src/features/growth/who/who-lms.json` dihasilkan **tanpa perubahan nilai** oleh
  `node scripts/generate-who-data.mjs <path-clone-anthro>`.
- Indikator: BB/U, PB/TB/U, BB/PB (atau BB/TB ≥ 24 bulan), LK/U, LiLA/U (mulai 3 bulan).
- Metode z-score diporting dari kode R `anthro`: rumus LMS, *restricted application* di luar ±3 SD untuk indikator
  berbasis berat & LiLA, koreksi 0,7 cm berbaring/berdiri, interpolasi BB/PB, hanya usia < 60 bulan.
- Unit test membandingkan hasil dengan tabel ringkas WHO yang dipublikasikan.
- Interpretasi ditampilkan netral (posisi terhadap −3/−2/+2/+3 SD) tanpa label diagnosis.

## Backup & restore

File: `jurnal-kaiara-backup-YYYYMMDD-HHmm.zip`

```
manifest.json      format "jurnal-kaiara-backup", formatVersion, appVersion, dbVersion, createdAt,
                   counts per tabel, dan SHA-256 setiap file di dalam ZIP
data/<tabel>.json  profile, growth, meals, recipes, health, vaccines, milestones, documents,
                   sleep, stools (sejak format v2), settings
data/media.json    metadata media (id, jenis, MIME, nama, ukuran, path file)
media/<id>.<ext>   isi asli foto/video
```

Restore:
1. ZIP dibuka dan **seluruhnya divalidasi di memori**: format, versi (backup dari versi lebih baru ditolak),
   keberadaan & checksum setiap file, skema setiap record, ID ganda, dan referensi media.
2. Pengguna melihat ringkasan isi, lalu memilih secara eksplisit **Ganti semua data** atau **Gabungkan**
   (hanya menambah record baru, data yang ada tidak diubah), dengan opsi mengunduh backup data saat ini lebih dulu.
3. Data ditulis dalam **satu transaksi IndexedDB** — bila gagal, database lama tetap utuh.

Menyimpan file (backup & ekspor): file dibuat lebih dulu, lalu disimpan lewat tombol terpisah.
Di iPhone/iPad tombol utamanya **Simpan / Bagikan** (Web Share API, dicek dengan `navigator.canShare({ files })`
dan dipanggil langsung dari ketukan), dengan unduhan biasa sebagai alternatif. Browser lain memakai unduhan biasa.
Status "Backup terakhir" hanya diperbarui setelah pengguna **mengonfirmasi** file sudah tersimpan — menutup
lembar Bagikan atau memulai unduhan bukan bukti file tersimpan.

Kompatibilitas: format backup sekarang **v2** (menambah `sleep` dan `stools`). Backup v1 tetap bisa dipulihkan —
tabel yang belum ada di format lama dianggap kosong. Backup yang berisi lebih dari satu sesi tidur aktif ditolak, dan
mode Gabungkan tidak menambahkan sesi aktif bila perangkat sudah punya sesi aktif.

## Tidur & wake window

- Tombol **Mulai Tidur / Bangun** menyimpan timestamp nyata (ISO UTC), bukan timer. Durasi selalu dihitung ulang dari
  timestamp, sehingga tetap benar saat aplikasi ditutup, HP dimatikan, offline, atau melewati tengah malam.
- Hanya boleh ada satu sesi aktif; sesi yang bertabrakan ditolak. Sesi aktif > 16 jam diberi tanda "mungkin lupa
  menekan Bangun" dengan tombol perbaikan.
- **Rolling 24 jam** = rentang [sekarang − 24 jam, sekarang]. Sesi dipotong secara matematis di kedua batas; bukan per tanggal kalender.
- Wake window = jeda antara bangun dan tidur berikutnya, dihitung terpisah dari durasi tidur. Jeda > 12 jam
  (kemungkinan tidur tidak tercatat) tidak dimasukkan ke rata-rata.
- Target mengikuti rekomendasi AASM (Paruthi dkk., 2016) sesuai usia; default titik tengah kelompok usia
  (4–12 bulan: 12–16 jam → 14 jam). Orang tua dapat memakai target pribadi (4–20 jam). Persentase tidak dibatasi 100%.

## Jurnal BAB

Warna (dengan contoh warna), tekstur (dengan ilustrasi), volume, lendir, darah, bau, mengejan, kesulitan, foto
(Blob di IndexedDB, tidak pernah dikirim ke mana pun), dan catatan. Warna putih/pucat, hitam, merah, atau adanya
darah memunculkan saran netral untuk menghubungi tenaga kesehatan — tanpa diagnosis. Tab MPASI menampilkan pola
BAB 3 hari sebelum vs. sesudah makanan baru pertama kali diberikan sebagai **korelasi waktu**, bukan sebab-akibat.

## Ekspor

CSV pengukuran (standar atau format Excel Indonesia; dilindungi dari injeksi formula), JSON terstruktur,
PDF laporan pertumbuhan (tabel + grafik vektor dengan kurva WHO), PDF kesehatan & vaksinasi,
PDF ringkasan perkembangan per periode.

## Privasi & keamanan

- Tidak ada backend, analitik, atau pengiriman data ke AI/pihak ketiga. CSP `connect-src 'self'` memblokir permintaan eksternal.
- Service worker hanya mem-*precache* aset aplikasi (kode, gaya, ikon, tabel WHO). Data pribadi berada di IndexedDB
  dan tidak pernah melewati cache service worker. Tidak ada *runtime caching*.
- Tidak ada `console.log` data pribadi. Semua input divalidasi (formulir & restore).
- Foto/video disimpan sebagai **Blob** di IndexedDB (bukan Base64). Foto dapat diperkecil otomatis (opsional).
- Aplikasi memantau kuota penyimpanan, memperingatkan bila > 80 %, meminta *persistent storage*,
  dan mengingatkan backup berkala.
- `.gitignore` mencegah file backup (`*.zip`) ikut ter-commit. Jangan menyimpan foto anak atau database di repo ini.
