# Phase 0 — Verifikasi Kelayakan Teknis Cloud Sync Jurnal Kaiara

- Tanggal riset: 6 Desember 2026
- Revisi 3 (6 Desember 2026): catatan di Lampiran C.3 bahwa sketsa fungsi batch purge sudah usang, dan rujukan di C.4 lapisan 3 ke syarat trigger yang lengkap. Acuan implementasi purge adalah `docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md` (A4.1) revisi 9 §4.8. Tidak ada keputusan, batasan, atau status NEEDS TESTING lain yang diubah.
- Revisi 2 (6 Desember 2026): audit akhir Lampiran C. Pemulihan `maintenance_runs` diperketat (C.3). Default privileges skema `internal` dikoreksi, karena REVOKE per skema tidak efektif (C.4, temuan F1). Lampiran A.1 diperluas ke 28 butir, Lampiran B ditambah, dan catatan audit di C.6. Tidak ada status NEEDS TESTING yang diubah menjadi VERIFIED.
- Revisi 1 (6 Desember 2026): §10 diperbarui dengan koreksi prosedur yang disetujui, Lampiran A diperluas (A.1), Lampiran C ditambahkan (desain final pengosongan snapshot audit). Tidak ada status NEEDS TESTING yang diubah menjadi VERIFIED.
- Basis kode: commit `78b9446` (tidak ada perubahan kode, migrasi, konfigurasi Supabase, commit, atau push)
- Cakupan: verifikasi dokumentasi resmi Supabase dan PostgreSQL terhadap rancangan arsitektur final yang sudah disetujui.

---

## 0. Metodologi dan batasan bukti (WAJIB DIBACA)

| Jenis | Arti dalam laporan ini |
|---|---|
| **Fakta dokumentasi** | Pernyataan yang berasal dari halaman resmi `supabase.com/docs`, `supabase.com/pricing`, `supabase.com/kb`, `supabase.com/changelog`, `postgresql.org/docs`, atau README resmi `github.com/citusdata/pg_cron`. |
| **Hasil pengujian** | **Belum ada.** Phase 0 tidak membuat project Supabase, jadi tidak ada satu pun perilaku yang diuji langsung. |
| **Asumsi / analisis** | Ditandai jelas dengan label *Analisis* atau *Asumsi*. |

**Batasan akses yang penting:**

1. Jaringan sandbox sesi ini **memblokir `supabase.com` dan `www.postgresql.org`**. Pembacaan langsung lewat `curl` maupun WebFetch gagal (proxy 403 / DNS ENOTFOUND).
2. Fakta Supabase dan PostgreSQL di laporan ini diperoleh dari **mesin pencari yang dibatasi ke domain resmi** (`allowed_domains: supabase.com / postgresql.org`). Kutipan di bawah adalah potongan teks halaman resmi yang dikembalikan oleh hasil pencarian, **bukan hasil membaca halaman secara utuh**.
3. Satu-satunya sumber yang terbaca langsung adalah README `github.com/citusdata/pg_cron`.
4. Karena itu, status **VERIFIED** di laporan ini berarti: *dinyatakan oleh halaman resmi, terbaca lewat hasil pencarian*. Sebelum implementasi, setiap fakta bertanda ⚠ perlu dibaca ulang langsung di halamannya (lihat Lampiran B), dan semua butir NEEDS TESTING harus diuji di project staging.
5. Beberapa halaman resmi saling bertentangan (misalnya masa pemulihan project yang dijeda, dan batas email SMTP). Pertentangan itu dicatat apa adanya dan tidak dipilih secara sepihak.

---

## 1. Batas ukuran upload file pada paket Free

**Status: VERIFIED**

**Fakta dokumentasi:**
- Batas global ukuran file pada project Free tidak bisa melebihi **50 MB**. Halaman pricing juga mencantumkan *Max file upload size 50 MB* untuk Free.
- Limit per bucket (`file_size_limit`) boleh lebih kecil dari limit global, tetapi tidak boleh lebih besar.
- Pada paket Pro ke atas, limit global bisa diatur sampai **500 GB**.
- Kuota total file storage di Free adalah **1 GB**, dan berlaku **per organisasi**, bukan per project: *"The quota is applied to your entire organization, independent of how many projects you launch within that organization."*
- Kuota database Free: **500 MB per project**.

**Sumber:**
- https://supabase.com/docs/guides/storage/uploads/file-limits
- https://supabase.com/pricing
- https://supabase.com/docs/guides/platform/manage-your-usage/storage-size
- https://supabase.com/changelog/33121-relaxing-database-size-limit-on-free-plan-0-5-gb-database-size-per-project

**Dampak terhadap Jurnal Kaiara:**
- Aplikasi mengizinkan video lokal sampai **300 MB** dan foto sampai 25 MB. Di Free, **semua media di atas 50 MB tidak bisa diunggah**. Ini termasuk banyak video milestone dan dokumentasi.
- Kuota **1 GB untuk seluruh organisasi** jauh lebih kecil dari ruang yang dibutuhkan untuk video. *Analisis:* dengan foto terkompresi sekitar 0,3–0,8 MB, 1 GB setara kira-kira 1.200–3.000 foto. Satu video 45 MB memakai sekitar 4,5% kuota.
- Rancangan sudah punya status `not_uploadable` / `too_large`, jadi media besar tetap aman di perangkat. **Arsitektur tidak perlu diubah.** Konsekuensinya: video di atas 50 MB tidak terlindungi cloud dan hanya terlindungi backup ZIP.

**Rekomendasi teknis:**
- `cloud_max_file_bytes` diisi **50 MB** (≤ batas global). `file_size_limit` bucket juga 50 MB.
- `cloud_quota_bytes` default **1 GB** (batas konfigurasi aplikasi), dengan peringatan 80% di sekitar 800 MB. Teks UI harus menjelaskan bahwa kuota dipakai bersama semua project di organisasi Supabase yang sama.
- Gunakan **organisasi Supabase khusus** untuk Jurnal Kaiara, supaya kuota 1 GB dan egress tidak terbagi dengan project lain.
- **Keputusan D1 diperlukan** (lihat Kesimpulan): tetap di Free dengan media di atas 50 MB hanya lokal, atau naik ke Pro.

---

## 2. Dukungan TUS / resumable upload dan batasannya

**Status: VERIFIED** (perilaku nyata: NEEDS TESTING)

**Fakta dokumentasi:**
- Supabase Storage mengimplementasikan protokol **TUS**. Disarankan memakai **`tus-js-client`** atau **Uppy**: *"This method can be implemented using the tus-js-client library, or other client-side libraries like Uppy that support the TUS protocol."*
- URL upload berlaku **paling lama 24 jam**: *"This unique upload URL will be valid for up to 24 hours. If the upload is not completed within 24 hours, the URL will expire and you'll need to start the upload again."*
- Ukuran chunk ditetapkan **6 MB**. Contoh resmi menyebut chunk *"must be set to 6MB (for now) do not change it"*.
- Upload resumable dianjurkan untuk file **di atas 6 MB**. Upload standar bisa sampai 5 GB, tetapi untuk file di atas 6 MB upload resumable atau S3 *"more performant and reliable"*.
- Untuk menimpa file di path yang sama, header `x-upsert: true` harus dipasang.
- Ukuran maksimum tetap mengikuti limit global proyek (Free: 50 MB).

**Sumber:**
- https://supabase.com/docs/guides/storage/uploads/resumable-uploads
- https://supabase.com/docs/guides/storage/uploads/standard-uploads
- https://supabase.com/docs/guides/storage/uploads/faq

**Dampak:**
- `supabase-js` saja tidak cukup untuk TUS. Dibutuhkan dependensi tambahan, `tus-js-client`.
- Di Free, file maksimum 50 MB berarti paling banyak sekitar 9 chunk. Upload resumable tetap berguna untuk jaringan seluler yang tidak stabil.
- Status upload di `mediaLocal` perlu menyimpan URL upload TUS beserta waktu kedaluwarsanya, dan mengulang dari awal bila sudah lewat 24 jam.
- *Analisis:* PWA di iOS menghentikan JavaScript saat aplikasi ditutup. Upload dilanjutkan dari posisi terakhir saat aplikasi dibuka lagi, selama belum lewat 24 jam.

**Rekomendasi:**
- File ≤ 6 MB: upload standar (`upload()` dengan `upsert: false`).
- File > 6 MB: TUS dengan `tus-js-client`, chunk 6 MB, tanpa `x-upsert`.
- Simpan `tusUploadUrl` dan `tusStartedAt` di `mediaLocal`.

---

## 3. Apakah RLS berlaku untuk upload melalui TUS

**Status: VERIFIED** (dokumentasi). Penerapan policy rancangan kita: **NEEDS TESTING**.

**Fakta dokumentasi:**
- Storage tidak mengizinkan upload apa pun ke bucket tanpa policy RLS: *"By default Storage does not allow any uploads to buckets without RLS policies."*
- Upload biasa butuh **INSERT** pada `storage.objects`. Upsert juga butuh **SELECT dan UPDATE**: *"To allow overwriting files using the upsert functionality you will need to additionally grant SELECT and UPDATE permissions."*
- Untuk upload resumable dengan JWT pengguna, policy diperiksa ulang **pada setiap request POST, PATCH, dan DELETE, serta saat upload selesai**. Tabel di FAQ: *"Resumable | On each POST, PATCH, and DELETE request, and at completion | 24 hours"*.
- Kunci *secret* atau *service role* melewati RLS sepenuhnya: *"Bypasses Row Level Security (RLS) policies."*
- Hapus lewat API butuh **DELETE dan SELECT** pada `storage.objects`.

**Sumber:**
- https://supabase.com/docs/guides/storage/security/access-control
- https://supabase.com/docs/guides/storage/uploads/faq
- https://supabase.com/kb/troubleshooting/storage-error-403-forbidden-new-row-violates-row-level-security-policy-on-upload
- https://supabase.com/docs/reference/javascript/delete

**Dampak:**
- Rancangan sudah tepat: INSERT diizinkan hanya bila ada baris `media_objects` berstatus `pending` dengan `storage_path` yang sama; tidak ada UPDATE atau DELETE dari klien.
- **Efek samping penting:** policy diperiksa ulang di tengah upload TUS. Akibatnya:
  - bila status `media_objects` berubah dari `pending` sebelum upload selesai, chunk berikutnya ditolak. Contoh: perangkat lain sudah lebih dulu menyelesaikan dan mengonfirmasi media yang sama;
  - bila pengguna dikeluarkan dari keluarga di tengah upload, upload berhenti. Ini perilaku yang diinginkan.
- *Asumsi yang harus diuji:* upload TUS tanpa `x-upsert` mungkin tetap butuh SELECT. Pola `INSERT … ON CONFLICT … RETURNING` yang disebut di halaman KB berlaku untuk upsert. Untuk insert biasa belum terkonfirmasi. Rancangan sudah memberi SELECT kepada anggota keluarga, jadi kemungkinan besar tidak masalah.

**Rekomendasi:**
- Policy INSERT memeriksa `media_objects` lewat fungsi `security definer` yang ringan, karena policy ini dievaluasi pada setiap chunk.
- Tambahkan indeks `media_objects (storage_path)`.

---

## 4. Private bucket dan signed URL

**Status: VERIFIED**

**Fakta dokumentasi:**
- Bucket privat diakses lewat:
  - `download()` dengan JWT pengguna (endpoint `/storage/v1/object/authenticated/[bucket]/[asset]`), dievaluasi oleh RLS pada `storage.objects`;
  - **signed URL** dari `createSignedUrl(path, expiresIn)`, dengan `expiresIn` dalam **detik**.
- Membuat signed URL membutuhkan permission **SELECT** pada `storage.objects`.
- **Signed URL tidak bisa dicabut satu per satu.** Satu-satunya cara adalah menghapus, memindahkan, atau mengganti nama objeknya, atau merotasi kunci penandatanganan proyek.
- Contoh Image Transformations memakai satuan berbeda (60000). Satuan harus dicek per SDK.

**Sumber:**
- https://supabase.com/docs/guides/storage/serving/downloads
- https://supabase.com/docs/guides/storage/buckets/fundamentals
- https://supabase.com/docs/reference/javascript/file-buckets-createsignedurl

**Dampak:**
- Sesuai rancangan: foto memakai `download()` dan dijadikan Blob, jadi CSP `img-src` tidak berubah. Video memakai signed URL berumur pendek.
- Karena signed URL tidak bisa dicabut, **URL yang sudah dibuat tetap berlaku sampai kedaluwarsa** walaupun anggota sudah dikeluarkan dari keluarga.

**Rekomendasi:** `expiresIn` maksimum 300 detik. Jangan pernah menyimpan signed URL di IndexedDB atau log.

---

## 5. Mekanisme penghapusan objek Storage yang didukung resmi

**Status: VERIFIED**

**Fakta dokumentasi:**
- *"Deleting objects should always be done via the Storage API and NOT via a SQL query. Deleting objects via a SQL query will not remove the object from the bucket and will result in the object being orphaned."*
- Objek yatim (orphan) tetap ditagih: *"…your object being inaccessible, but you'll still be billed for it."*
- Supabase sekarang memasang **trigger level statement yang menolak `DELETE` langsung** pada tabel skema `storage`. Storage API memasang flag khusus agar operasinya sendiri tetap berjalan.
- `remove()` menghapus **maksimal 1.000 objek per panggilan**.
- Supabase meminta skema `storage` diperlakukan **hanya-baca**, kecuali untuk menambah indeks.
- Ukuran objek tersimpan di `storage.objects.metadata->>'size'`, bukan di kolom tersendiri. Pemilik objek ada di `owner_id`.
- Mencabut privilege pada objek `storage`, `cron`, dan `vault` **tidak berpengaruh**, karena objek-objek itu dimiliki role internal (`supabase_storage_admin`, `supabase_admin`).

**Sumber:**
- https://supabase.com/docs/guides/storage/management/delete-objects
- https://supabase.com/docs/guides/storage/schema/design
- https://supabase.com/docs/reference/javascript/delete
- https://supabase.com/kb/troubleshooting/revoking-privileges-on-storage-pg_cron-vault-and-extension-objects-has-no-effect-916576

**Dampak:**
- Rancangan sudah sesuai: Edge Function `cloud-media-cleanup` menghapus lewat Storage API `remove()` dengan service role, dan klien tidak punya policy DELETE.
- `confirm_media_upload` boleh **membaca** `storage.objects` (`metadata->>'size'`), sesuai anjuran "hanya-baca".
- Pemeriksaan "objek sudah tidak ada" sesudah `remove()` dilakukan dengan membaca `storage.objects`. *Asumsi yang harus diuji:* urutan internal penghapusan (baris metadata dulu atau file di backend dulu) tidak dijelaskan di dokumentasi.
- Rancangan tidak bergantung pada pencabutan privilege `storage` (sesuai KB). Kontrol akses tetap lewat RLS.

---

## 6. Batas egress dan dampaknya terhadap sinkronisasi foto/video

**Status: VERIFIED** (kuota). Klasifikasi *cached* atau *uncached* untuk download privat: **NEEDS TESTING**.

**Fakta dokumentasi:**
- Free: **5 GB egress uncached + 5 GB egress cached per organisasi per bulan**. Egress cached adalah lalu lintas yang dilayani dari CDN (cache hit).
- Free **tidak pernah ditagih** biaya egress. Bila kuota terlewati: email pemberitahuan, lalu masa tenggang. Bila masa tenggang habis dan pemakaian masih di atas kuota, **request API ke project organisasi mendapat HTTP 402** sampai kuota diisi ulang di siklus berikutnya. Data tidak dihapus.
- Pelanggaran berulang sebelum beberapa siklus bersih langsung kena pembatasan tanpa masa tenggang.
- Halaman billing lama masih menyebut satu kuota 5 GB. Halaman yang lebih baru memakai pembagian 5 + 5 GB.

**Sumber:**
- https://supabase.com/docs/guides/platform/manage-your-usage/egress
- https://supabase.com/kb/faqs/platform/exceed-egress-quota
- https://supabase.com/changelog/38119-3x-cheaper-egress-for-cache-hits
- https://supabase.com/docs/guides/storage/serving/bandwidth

**Dampak (analisis):**
- **Risiko utama:** pembatasan egress berlaku untuk **semua request API organisasi**, termasuk `push_changes` dan `pull_changes`. Egress dari media bisa **menghentikan sinkronisasi catatan jurnal**. Pemisahan antrean di klien tidak melindungi dari pembatasan ini di sisi server.
- Contoh beban: setiap media diunggah satu kali (ingress, tidak dihitung egress) dan diunduh satu kali per perangkat pasangan. Bila media ditampilkan dari cloud setiap kali dibuka tanpa disimpan lokal, egress berlipat. Memutar video lewat signed URL berulang kali paling boros.
- Dengan 1 GB storage, satu kali unduhan penuh semua media oleh dua perangkat ≈ 2 GB, masih di bawah 5 GB. Risiko muncul dari tampilan berulang dan pemulihan perangkat baru.

**Rekomendasi:**
- **Keputusan D3 diperlukan:** media yang diunduh dari cloud **otomatis disimpan ke `db.media`** sebagai salinan lokal, dengan pengaturan per perangkat. Rancangan sebelumnya hanya menyimpan bila pengguna memilih.
- **Anggaran egress di klien:** hitung byte unduhan per bulan per perangkat. Hentikan unduhan otomatis pada misalnya 3 GB per organisasi (dari total yang dilaporkan `storage_usage`), lalu minta konfirmasi pengguna.
- Bila server membalas 402: jangan coba ulang secara agresif, tampilkan "Kuota cloud bulan ini habis, data tetap aman di perangkat", dan pertahankan outbox.
- Uji di staging apakah `download()` terautentikasi masuk egress *cached* atau *uncached*.

---

## 7. Kondisi project Free yang otomatis dijeda (pause)

**Status: VERIFIED** (aturan dasar). Masa pemulihan: **NEEDS TESTING** (sumber resmi bertentangan).

**Fakta dokumentasi:**
- Project Free dianggap tidak aktif bila *"does not receive sufficient user database activity over the past week"*. Kunjungan dashboard dan request aplikasi dihitung sebagai aktivitas, tetapi beberapa request per hari *tidak dijamin* cukup.
- Pemilik mendapat email peringatan sekitar satu minggu sebelum project dijeda.
- Project paket berbayar tidak pernah dijeda otomatis.
- **Bertentangan:**
  - halaman docs menyebut project yang dijeda bisa dipulihkan dalam **1 tahun** lewat Studio;
  - entri changelog Juni 2024 menyebut **90 hari**.
- Project yang dijeda tidak dihitung dalam batas 2 project aktif Free.

**Sumber:**
- https://supabase.com/docs/guides/platform/free-project-pausing
- https://supabase.com/kb/faqs/platform/free-project-pausing
- https://supabase.com/pricing

**Dampak:**
- Aplikasi tetap berfungsi penuh secara lokal karena arsitekturnya local-first. Sinkronisasi gagal sampai owner memulihkan project dari dashboard.
- *Analisis:* pemakaian harian oleh dua orang tua kemungkinan besar menjaga project tetap aktif. Bila keluarga berhenti memakai aplikasi lebih dari seminggu (misalnya liburan), project bisa dijeda.
- Job `pg_cron` **tidak boleh** diandalkan untuk menjaga project tetap aktif. Dokumentasi menyebut "user database activity", dan perlakuan terhadap aktivitas internal tidak dijelaskan.

**Rekomendasi:**
- Klien mengenali respons "project paused" dan menampilkan "Cloud sedang tidak aktif. Owner perlu mengaktifkan kembali di dashboard Supabase."
- Masukkan langkah pemulihan ke runbook owner.
- Anggap masa pemulihan **90 hari** (yang lebih konservatif) sampai diverifikasi.

---

## 8. Backup database dan Point-in-Time Recovery pada Free

**Status: VERIFIED** — **tidak ada backup otomatis dan tidak ada PITR di Free.**

**Fakta dokumentasi:**
- Project Free **tidak mendapat backup otomatis**. Backup harian otomatis tersedia mulai paket Pro.
- Dianjurkan: *"regularly export their data using the Supabase CLI `db dump` command and maintain off-site backups."*
- Backup database tidak bisa diunduh di Free (Production Checklist).
- **PITR** hanya tersedia sebagai add-on untuk Pro, Team, dan Enterprise.
- Backup database **tidak mencakup objek Storage**: *"objects stored through the Storage API are not included."*

**Sumber:**
- https://supabase.com/docs/guides/platform/backups
- https://supabase.com/kb/faqs/platform/free-plan-backups
- https://supabase.com/docs/guides/deployment/going-into-prod
- https://supabase.com/docs/guides/database/overview

**Dampak:**
- Di Free, **server tidak punya backup sama sekali.** Kerusakan data di server (bug RPC, kesalahan admin) tidak bisa dipulihkan dari sisi Supabase.
- Langkah 2 runbook pemulihan owner ("snapshot sebelum perubahan") harus memakai `supabase db dump` manual. Rancangan sebelumnya sudah menyiapkan fallback ini.
- Backup ZIP lokal di setiap perangkat tetap menjadi **lapisan backup utama**, dan untuk media merupakan satu-satunya.

**Rekomendasi:**
- Pertahankan pengingat backup ZIP.
- Owner menjalankan `supabase db dump` secara berkala dari komputernya sendiri (runbook).
- **Jangan** menyimpan kredensial database di GitHub Actions hanya untuk backup otomatis, karena itu menambah permukaan kebocoran.

---

## 9. Ketersediaan ekstensi `pg_cron` pada Free

**Status: NEEDS TESTING** (tersedia di platform; dokumentasi tidak menyebut pembatasan paket)

**Fakta dokumentasi:**
- **Supabase Cron** adalah modul Postgres yang memakai `pg_cron` sebagai mesin penjadwalan dan eksekusi. Modul ini diaktifkan lewat halaman Integrations atau Extensions.
- Jadwal bisa dari setiap detik sampai setahun sekali.
- Supabase menganjurkan **maksimal 8 job berjalan bersamaan**, dan setiap job **tidak lebih dari 10 menit**.
- README `pg_cron` (dibaca langsung):
  - *"jobs are executed in the database in which the `cron.schedule` function is called with the same permissions as the current user."*
  - *"The records in the table [`cron.job_run_details`] are not cleaned automatically."*
  - `cron.timezone` default GMT.
  - Supabase tercantum sebagai layanan terkelola yang mendukung `pg_cron`.
- Tidak ditemukan pernyataan resmi yang membatasi `pg_cron` ke paket berbayar, tetapi tidak ada juga pernyataan eksplisit "tersedia di Free".

**Sumber:**
- https://supabase.com/docs/guides/cron
- https://supabase.com/docs/guides/cron/install
- https://supabase.com/docs/guides/database/extensions
- https://github.com/citusdata/pg_cron

**Dampak:** dua job harian kita (`purge_audit_snapshots`, `expire_pending_requests`) jauh di bawah batas 8 job bersamaan dan 10 menit per job.

**Rekomendasi:**
- Aktifkan `pg_cron` di project staging Free sebagai pengujian pertama Phase 0b.
- **Tambahkan job ketiga** untuk membersihkan `cron.job_run_details` yang lebih tua dari 30 hari, karena tabel itu tidak dibersihkan otomatis dan memakan kuota database 500 MB.
- Bila ternyata `pg_cron` tidak tersedia, ikuti keputusan sebelumnya: berhenti dan ajukan alternatif.

---

## 10. Stored procedure dengan COMMIT dan pemanggilan melalui pg_cron

**Status: VERIFIED dengan batasan** (aturan PostgreSQL menurut dokumentasi). Perilaku nyata lewat `pg_cron` di Supabase: **NEEDS TESTING**.
Koreksi bentuk prosedur **disetujui pemilik proyek (6 Desember 2026)** dengan empat ketentuan tambahan. Desain lengkapnya ada di **Lampiran C**. Persetujuan ini adalah keputusan desain, bukan hasil pengujian, sehingga statusnya tetap NEEDS TESTING.

### 10.1 Fakta dokumentasi PostgreSQL

- **Prosedur `SECURITY DEFINER` tidak bisa menjalankan `COMMIT`/`ROLLBACK`**: *"SECURITY DEFINER procedure cannot execute transaction control statements."* Kalimat ini terbaca di dokumentasi PG 13. Halaman versi terbaru belum terbaca utuh (⚠).
- **Prosedur dengan klausa `SET` tidak bisa menjalankan transaction control**: *"If a SET clause is attached to a procedure, then that procedure cannot execute transaction control statements."*
- Transaction control hanya berfungsi bila rantai pemanggilannya CALL/DO saja. Contoh: pada rantai `CALL proc1() → SELECT func2() → CALL proc3()`, `proc3` tidak bisa melakukan transaction control.
- **Transaksi tidak bisa diakhiri di dalam blok yang punya `EXCEPTION` handler.**
- README `pg_cron` memberi contoh job `'CALL process_updates()'`, jadi job bisa memanggil prosedur. Tidak ada pernyataan tentang COMMIT di dalam prosedur yang dipanggil job.
- README `pg_cron`: job berjalan *"with the same permissions as the current user"* yang memanggil `cron.schedule`. Secara default, `pg_cron` membuka koneksi libpq baru; mode alternatifnya background worker (`cron.use_background_workers`).

**Sumber:**
- https://www.postgresql.org/docs/current/plpgsql-transactions.html
- https://www.postgresql.org/docs/current/sql-createprocedure.html
- https://www.postgresql.org/docs/13/sql-createprocedure.html
- https://github.com/citusdata/pg_cron

**Fakta terkait Supabase:**
- Role `postgres` di Supabase **bukan superuser**; Supabase menyebutnya "admin role".
- Role internal `supabase_admin` adalah superuser dan berada di luar kendali kita.
- Pencabutan privilege pada objek milik role internal (skema `storage`, `cron`, `vault`) tidak berpengaruh.

Sumber:
- https://supabase.com/blog/postgres-roles-and-privileges (blog resmi, bukan halaman docs)
- https://supabase.com/kb/troubleshooting/cant-revoke-a-role-membership-granted-by-supabase_admin
- https://supabase.com/kb/troubleshooting/revoking-privileges-on-storage-pg_cron-vault-and-extension-objects-has-no-effect-916576

### 10.2 Mengapa rancangan awal tidak valid

Rancangan awal menulis `internal.purge_audit_snapshots` sebagai prosedur dengan `COMMIT` per batch, `set search_path = ''`, dan penanganan error yang menulis status `failed`. Bentuk itu **tidak valid** karena:
- klausa `SET search_path` pada prosedur melarang `COMMIT`;
- menangkap error dengan blok `EXCEPTION` di sekitar loop yang berisi `COMMIT` tidak diizinkan;
- bila prosedurnya dijadikan `SECURITY DEFINER`, `COMMIT` juga dilarang.

### 10.3 Bentuk yang disetujui (ringkas; detail di Lampiran C)

1. **Fungsi batch** `internal.purge_audit_snapshots_batch(p_batch_size int) returns int`:
   - `SECURITY DEFINER`, `SET search_path = ''`;
   - tanpa transaction control;
   - mengosongkan paling banyak satu batch (5.000 baris), lalu mengembalikan jumlah baris yang diubah.
2. **Prosedur pengendali** `internal.purge_audit_snapshots()`:
   - `SECURITY INVOKER`, **tanpa klausa SET**, **tanpa blok `EXCEPTION`**, semua nama objek ditulis lengkap dengan skemanya;
   - **maksimal 20 batch × 5.000 baris per pemanggilan** (ketentuan 1);
   - `COMMIT` setelah setiap batch;
   - bila masih ada baris yang memenuhi syarat setelah batas tercapai, run berstatus **`partial`**, bukan `ok`.
3. **Status `internal.maintenance_runs`**: `started`, `partial`, `ok`, `failed` (ketentuan 2). Aturan transisi dan cara melanjutkan ada di Lampiran C.3. Status final (`ok`/`partial`) di-commit bersama batch terakhir. `failed` hanya ditetapkan oleh run berikutnya yang memegang advisory lock.
4. **Hak akses**: `REVOKE EXECUTE` eksplisit untuk `PUBLIC`, `anon`, `authenticated`, dan `service_role` pada fungsi dan prosedur. `USAGE` pada skema `internal` tidak diberikan ke role klien (ketentuan 3). Detail di Lampiran C.4.
   - **Revisi 2:** `ALTER DEFAULT PRIVILEGES IN SCHEMA internal ... REVOKE ... FROM PUBLIC` **tidak efektif**, karena default privileges per skema tidak bisa mencabut default global. Perlindungan objek baru memakai lapisan D1–D6 di Lampiran C.4.
5. **Pemeriksaan `current_user`** di trigger `audit_log` dipertahankan sebagai **lapisan tambahan** (ketentuan 4). Pemeriksaan ini **bukan bukti identitas pemanggil asli**: di dalam fungsi `SECURITY DEFINER`, `current_user` selalu bernilai pemilik fungsi (`postgres`), siapa pun yang memanggil. Perlindungan sebenarnya berasal dari kombinasi lapisan di Lampiran C.4.
6. Job `pg_cron` dijadwalkan oleh role `postgres` dengan perintah **tepat satu statement**: `CALL internal.purge_audit_snapshots()`.

### 10.4 Analisis kelayakan (bukan hasil uji)

**COMMIT per batch.** Menurut aturan di 10.1, bentuk ini sah:
- `COMMIT` berada di prosedur yang dipanggil langsung oleh `CALL` tingkat atas;
- prosedur itu `SECURITY INVOKER`, tanpa klausa `SET`, dan tanpa blok `EXCEPTION`;
- fungsi batch yang dipanggil lewat `SELECT` di dalam loop tidak melakukan transaction control, jadi aturan "SELECT di tengah rantai" tidak berlaku. Aturan itu hanya melarang transaction control di dalam prosedur yang dipanggil *setelah* SELECT.

Syarat tambahan yang **wajib**:
- Perintah job harus **satu statement `CALL` saja**. Perintah berisi beberapa statement (`CALL …; SELECT 1`) dijalankan dalam satu blok transaksi implisit, dan `COMMIT` di dalam prosedur akan gagal. *(Analisis berdasarkan perilaku simple-query PostgreSQL; NEEDS TESTING.)*
- **Mode eksekusi `pg_cron` di Supabase** (koneksi libpq atau background worker) tidak ditemukan di dokumentasi. Apakah COMMIT di dalam prosedur berfungsi di mode yang dipakai Supabase: **NEEDS TESTING**.
- **`statement_timeout` kemungkinan menghitung seluruh `CALL` sebagai satu statement**, sehingga `COMMIT` internal tidak me-reset hitungannya *(asumsi; NEEDS TESTING)*. Batas 20 × 5.000 baris membatasi durasi satu pemanggilan, sejalan dengan anjuran Supabase agar job tidak lebih dari 10 menit. Bila timeout tetap terjadi, batch yang sudah di-commit tetap utuh dan run berikutnya melanjutkan (Lampiran C.3).
- Flag `set_config('app.audit_purge','on', true)` hanya berlaku sampai akhir transaksi. Karena itu flag dipasang **di dalam fungsi batch**, sehingga setiap batch memasangnya ulang setelah `COMMIT`.

**Hak akses.** PostgreSQL memberi `EXECUTE` ke `PUBLIC` secara default untuk fungsi dan prosedur baru, dan Supabase dapat memberi hak default ke `anon`, `authenticated`, dan `service_role`. Karena itu pencabutan harus ditulis eksplisit (Lampiran C.4). Hasil pencabutan di project Supabase nyata: **NEEDS TESTING**.

**Batas yang tidak bisa diatasi rancangan:**
- `postgres` sebagai pemilik tabel tetap bisa melepas trigger atau memasang flag sendiri lewat SQL Editor.
- `supabase_admin` (superuser milik Supabase) berada di luar kendali kita.

Kedua batas ini sudah dicatat di rancangan sebagai batas perlindungan terhadap administrator.

---

## 11. Ketersediaan region Singapore

**Status: VERIFIED**

**Fakta dokumentasi:**
- Daftar region resmi memuat **Southeast Asia (Singapore) `ap-southeast-1`**. Ada juga region umum "APAC Southeast Asia (Singapore)".
- Region **tidak bisa diubah** setelah project dibuat. Pindah region berarti migrasi ke project baru.
- Edge Functions mendukung *regional invocation* di `ap-southeast-1`.

**Sumber:**
- https://supabase.com/docs/guides/platform/regions
- https://supabase.com/docs/guides/functions/regional-invocation

**Rekomendasi:** pilih region spesifik `ap-southeast-1`, bukan region umum, supaya lokasi data pasti. Catat di teks privasi bahwa data disimpan di Singapura.

---

## 12. Batas Realtime dan Auth pada Free

**Status: VERIFIED** (angka utama). Batas email SMTP kustom: **NEEDS TESTING** (sumber bertentangan).

**Realtime, fakta dokumentasi (Free):**
- 200 koneksi bersamaan, 100 pesan per detik, 100 channel join per detik, payload maksimum 256 KB, dan kuota 2 juta pesan per bulan.
- Melewati batas pesan per detik membuat koneksi diputus. `supabase-js` menyambung ulang otomatis.
- Pelanggaran jauh di atas batas dapat membuat project **disuspensi**.
- Sumber:
  - https://supabase.com/docs/guides/realtime/limits
  - https://supabase.com/docs/guides/realtime/pricing
  - https://supabase.com/kb/troubleshooting/realtime-project-suspended-for-exceeding-quotas

**Auth, fakta dokumentasi:**
- Layanan email bawaan: **2 email per jam per project**, dan angka ini bisa berubah tanpa pemberitahuan. Bila terlewati, Auth membalas `429 over_email_send_rate_limit`.
- Batas email hanya bisa diubah setelah memakai **SMTP kustom**. Default untuk SMTP kustom disebut **30 per jam** di panduan SMTP, sedangkan konfigurasi CLI menyebut default 2. Sumbernya bertentangan.
- Pengiriman OTP: default 360 per jam. Jeda antar-permintaan OTP atau magic link untuk pengguna yang sama: 60 detik.
- MAU Free: 50.000.
- Edge Functions Free:
  - 500.000 invocation per bulan;
  - wall clock **150 detik**;
  - CPU 2 detik;
  - memori 256 MB.

  `EdgeRuntime.waitUntil()` tidak memperpanjang batas wall clock.
- Sumber:
  - https://supabase.com/docs/guides/auth/rate-limits
  - https://supabase.com/docs/guides/auth/auth-smtp
  - https://supabase.com/docs/guides/deployment/going-into-prod
  - https://supabase.com/docs/guides/platform/manage-your-usage/monthly-active-users
  - https://supabase.com/docs/guides/functions/limits
  - https://supabase.com/docs/guides/functions/pricing

**Dampak:**
- **Realtime:** dua sampai empat perangkat yang hanya memakai Realtime sebagai sinyal "ada perubahan" jauh di bawah batas. Rancangan aman. Hindari *reconnect loop* agar project tidak disuspensi; gunakan backoff.
- **Auth:** login dengan kode OTP memakai email. Dengan **2 email per jam**, salah ketik kode atau login dari beberapa perangkat bisa cepat mentok. *Analisis:* untuk pemakaian nyata, **SMTP kustom praktis wajib**. Konsekuensinya, alamat email Ayah dan Ibu dikirim ke penyedia SMTP pihak ketiga (**keputusan D5**).
- **Edge Function pembersihan:** batas 150 detik mendukung rancangan "kelompok kecil, bisa dijalankan ulang". Satu panggilan sebaiknya memproses paling banyak sekitar 50 objek, lalu klien owner memanggil lagi untuk sisanya.
- *Belum terverifikasi:* cara menampilkan kode 6 digit di template email (`{{ .Token }}`) dan masa berlaku OTP. Halaman `auth-email-passwordless` tidak muncul di hasil pencarian. Harus diuji (⚠).

---

## Risiko A — Pengalihan owner vs pembersihan yang sedang berjalan

**Fakta yang relevan:**
- Penghapusan objek **hanya** bisa lewat Storage API, yaitu request HTTP terpisah (§5). Penghapusan ini **tidak ikut** transaksi PostgreSQL mana pun.
- Edge Function dihentikan paksa setelah 150 detik di Free (§12).
- Signed URL dan request yang sudah terkirim tidak bisa dibatalkan dari database.

**Analisis rancangan `owner_epoch`:**

Urutan satu kelompok item di Edge Function:

```
T1: [DB] cek owner_epoch == approved_epoch  → commit
    [HTTP] storage.remove([...])            ← di luar transaksi apa pun
T2: [DB] verifikasi objek hilang, isi cloud_deleted_at, audit → commit
```

- Bila `accept_owner_transfer` ter-commit **di antara T1 dan selesainya `remove()`**, objek dalam kelompok itu **tetap terhapus** setelah owner berganti. `owner_epoch` hanya mencegah kelompok *berikutnya* dimulai.
- Kasus yang lebih buruk: Edge Function dihentikan paksa (batas 150 detik) atau koneksinya putus saat request `remove()` masih diproses server Storage. Penghapusan bisa selesai **setelah** fungsi mati, dan setelah lock database apa pun dilepas.
- **Kesimpulan:** `owner_epoch` **tidak** sepenuhnya menyelesaikan race condition. Ia hanya **membatasi** jendela risiko menjadi paling banyak satu kelompok item yang sedang diproses. Tidak bisa diklaim tuntas, karena penghapusan Storage tidak bisa dimasukkan ke transaksi yang sama dengan perubahan peran.

**Batas yang bisa dijamin:**
1. Tidak ada kelompok **baru** yang dimulai setelah pengalihan owner ter-commit.
2. Setiap objek yang terhapus termasuk dalam batch yang **sah disetujui** oleh owner yang aktif saat persetujuan diberikan.
3. Bila `remove()` selesai tetapi pencatatan di T2 gagal, `cloud_deleted_at` tetap kosong. Eksekusi ulang mendeteksi objek sudah hilang dan menandainya `deleted` (rekonsiliasi). Di antara kedua kejadian itu, perangkat lain sementara menampilkan "Media tidak tersedia" saat mencoba mengunduh.

**Alternatif penguatan (perlu diputuskan, D7):**

| Opsi | Mekanisme | Jaminan | Biaya |
|---|---|---|---|
| **A1. Terima jendela terbatas** | Seperti rancangan sekarang, kelompok kecil (≤ 20 objek) | Paling banyak 20 objek yang sudah disetujui terhapus setelah pengalihan | Paling sederhana |
| **A2. Lease yang menahan pengalihan** *(rekomendasi)* | `cleanup_batches.lease_until = now() + 5 menit`, diperbarui per kelompok (5 menit > 150 detik ditambah margin). `accept_owner_transfer` menolak dengan kode `cleanup_running` selama ada lease aktif, dan UI meminta pengguna mencoba lagi. `admin_recover_owner` mengabaikan lease, tetapi mencatat peringatan di audit. | Praktis tidak ada penghapusan setelah pengalihan, karena lease lebih lama dari umur maksimum Edge Function ditambah margin request. Tetap **tidak absolut**, karena bergantung pada asumsi bahwa server Storage tidak memproses request lebih dari 5 menit setelah fungsi mati. | Pengalihan owner bisa tertunda paling lama sekitar 5 menit |
| A3. Lock database selama HTTP | Edge Function memakai koneksi Postgres langsung dan menahan `FOR SHARE` saat memanggil `remove()` | Lemah: lock dilepas saat koneksi putus atau fungsi dihentikan, sementara request Storage bisa tetap selesai | Lebih rumit, dan butuh kredensial koneksi database di Edge Function. **Tidak disarankan.** |

---

## Risiko B — Pertumbuhan `applied_mutations`

**Fakta yang relevan:** kuota database Free 500 MB per project (§1). Tabel `cron.job_run_details` juga tidak dibersihkan otomatis (§9).

**Estimasi (analisis, belum diukur):**
- Pemakaian keluarga sekitar 40–80 mutasi per hari (popok, tidur, makan, edit) ≈ 15.000–30.000 per tahun.
- Satu baris (`family_id`, `mutation_id`, `device_id`, `applied_at`, hasil ringkas) ≈ 100–150 byte data, ditambah indeks PK ≈ 50–70 byte. Totalnya sekitar **3–6 MB per tahun**.
- Unggahan awal data lama (sekali per keluarga) menambah beberapa ribu baris.
- **Pembanding:** `audit_log` dengan snapshot `before`/`after` (0,5–2 KB per entri) tumbuh sekitar **10–50 MB per tahun** sebelum dikosongkan. Jadi `audit_log` dan `cron.job_run_details` lebih mendesak dipantau daripada `applied_mutations`.

**Rekomendasi (idempotensi perangkat yang lama offline tetap terjaga):**
1. **Skema ramping:**
   - `result jsonb` diganti dengan kolom `status smallint, version bigint, seq bigint`;
   - kolom `user_id` dihapus, karena sudah ada di `audit_log`;
   - `device_id` dipertahankan.
2. **Indeks:** cukup PK `(family_id, mutation_id)`, tanpa indeks tambahan. Agar lebih ringkas, klien membuat `mutation_id` dalam format **UUIDv7**: berurutan waktu, sehingga sisipan B-tree lebih rapat dibanding UUIDv4 acak. Karena `crypto.randomUUID()` menghasilkan v4, perlu generator kecil di klien.
3. **Watermark per perangkat (D8, perlu diputuskan):**
   - Setiap mutasi membawa `(device_id, client_seq)`, dengan `client_seq` naik monoton per perangkat (`syncOutbox.seq`).
   - Server menyimpan `devices.applied_client_seq` (nilai maksimum yang sudah diproses).
   - Outbox diproses **berurutan**: mutasi yang konflik atau ditolak tetap dianggap "terpakai", dan penyelesaiannya dikirim sebagai mutasi baru.
   - Dengan aturan ini, mutasi dengan `client_seq ≤ watermark` **selalu** dikenali sebagai duplikat, berapa pun lamanya perangkat offline. Baris lama di `applied_mutations` lalu bisa dipadatkan (misalnya setelah 12 bulan) **tanpa** kehilangan idempotensi.
   - Rekomendasi: tambahkan kolom `client_seq` sejak awal walaupun pemadatan belum diaktifkan. Menambahkannya belakangan berarti migrasi protokol.
4. **Monitoring:**
   - RPC `storage_usage` diperluas menjadi `usage_report` (baca saja, owner dan member): `pg_total_relation_size` untuk `records`, `audit_log`, `applied_mutations`, dan `cron.job_run_details`, dibandingkan dengan 500 MB.
   - Peringatan di halaman "Cloud & media" pada **70%** kuota database.
   - Job harian membersihkan `cron.job_run_details` yang lebih tua dari 30 hari (§9).
5. Partisi atau arsip tabel **tidak diperlukan** pada skala ini.

---

## Kesimpulan

| Komponen | Bisa diimplementasikan? | Batasan | Tindakan |
|---|---|---|---|
| Auth (OTP email, undangan keluarga) | Ya | Email bawaan hanya 2 per jam. SMTP kustom praktis wajib | **D5:** pilih penyedia SMTP. Uji template kode 6 digit |
| Postgres: records, RPC, RLS, audit | Ya | DB 500 MB per project. Tidak ada backup otomatis atau PITR di Free | Monitoring ukuran DB, `db dump` manual oleh owner, backup ZIP tetap utama |
| Storage privat, upload standar dan TUS | Ya | **Maksimal 50 MB per file. Total 1 GB per organisasi.** URL TUS berlaku 24 jam. RLS dicek per chunk | **D1:** media > 50 MB hanya lokal, atau paket Pro. Tambah `tus-js-client` |
| Signed URL dan `download()` | Ya | Signed URL tidak bisa dicabut | Masa berlaku ≤ 300 detik, tidak disimpan |
| Penghapusan objek (Edge Function) | Ya | Hanya lewat Storage API, 1.000 objek per panggilan, Edge Function 150 detik | Kelompok kecil, bisa dijalankan ulang |
| Egress | Ya, dengan risiko | 5 GB + 5 GB per bulan. **Pembatasan (402) menghentikan juga sinkronisasi catatan** | **D3:** simpan unduhan ke perangkat secara default, anggaran egress di klien |
| Pause project Free | Ya | Dijeda setelah sekitar 1 minggu tidak aktif. Masa pemulihan tidak konsisten (90 hari vs 1 tahun) | UI "cloud tidak aktif" dan runbook owner |
| `pg_cron` | Kemungkinan besar | Ketersediaan di Free belum dinyatakan eksplisit. Maksimal 8 job bersamaan, 10 menit per job | Uji pertama di staging. Tambah job pembersih `job_run_details` |
| Prosedur dengan COMMIT | Kemungkinan besar (NEEDS TESTING) | Tidak boleh `SECURITY DEFINER`, tidak boleh klausa `SET`, tidak boleh `EXCEPTION` di sekitar `COMMIT`, perintah job satu statement, maksimal 20 × 5.000 baris per pemanggilan | **D6 disetujui** dengan 4 ketentuan (§10, Lampiran C). Uji Lampiran A.1 |
| Region Singapura | Ya | Tidak bisa diubah setelah project dibuat | Pilih `ap-southeast-1` |
| Realtime | Ya | 200 koneksi, 100 pesan per detik | Hanya sebagai sinyal, backoff saat reconnect |
| Pengalihan owner vs pembersihan | Ya, tidak absolut | Penghapusan Storage di luar transaksi | **D7:** pilih A1 atau A2 (rekomendasi A2) |
| `applied_mutations` | Ya | Tumbuh sekitar 3–6 MB per tahun | **D8:** setujui `client_seq` dan watermark sejak awal |

### Keputusan: **CONDITIONAL GO**

Tidak ditemukan hambatan teknis mendasar. Semua komponen inti (Auth, RPC/RLS, Storage privat, TUS dengan RLS, penghapusan lewat API, `pg_cron`, region Singapura) didukung secara resmi. Arsitektur dapat dilanjutkan dengan syarat berikut diputuskan dan diuji lebih dulu. Tidak ada perubahan arsitektur yang saya lakukan secara sepihak.

| # | Keputusan yang diperlukan | Rekomendasi |
|---|---|---|
| D1 | Media > 50 MB di paket Free | Tetap di Free; media > 50 MB berstatus `too_large` dan hanya disimpan lokal (sudah didukung rancangan). Evaluasi Pro bila video penting di cloud |
| D2 | Kuota total 1 GB per organisasi | Organisasi Supabase khusus, `cloud_quota_bytes` = 1 GB, peringatan 80% |
| D3 | Egress yang bisa memblokir sinkronisasi catatan | Media hasil unduhan otomatis disimpan ke perangkat (pengaturan per perangkat, default aktif), plus anggaran egress |
| D4 | Tidak ada backup server di Free | Backup ZIP tetap utama, `supabase db dump` manual oleh owner. Tidak ada kredensial DB di CI |
| D5 | SMTP kustom untuk OTP | Pilih penyedia SMTP. Catat di teks privasi bahwa alamat email diproses pihak tersebut |
| D6 | Koreksi bentuk prosedur pengosongan snapshot | **Disetujui 6 Desember 2026** dengan 4 ketentuan tambahan (§10.3, Lampiran C). Status tetap NEEDS TESTING |
| D7 | Race pengalihan owner vs pembersihan | Opsi A2 (lease 5 menit) |
| D8 | `client_seq` dan watermark per perangkat | Tambahkan sejak awal; pemadatan diaktifkan belakangan bila perlu |

---

## Lampiran A — Daftar pengujian nyata yang masih diperlukan (Phase 0b, project staging)

Semua butir di lampiran ini berstatus **NEEDS TESTING**. Belum ada yang diuji di project Supabase nyata.

### A.1 Pengosongan snapshot audit dan `pg_cron` (§10, Lampiran C)

**Eksekusi dan transaksi**
1. Mengaktifkan `pg_cron` di project **Free**.
2. Job `CALL internal.purge_audit_snapshots()` berjalan sebagai `postgres` dan melakukan `COMMIT` per batch. Mode eksekusi `pg_cron` di Supabase (libpq atau background worker) dicatat.
3. Perintah job berisi lebih dari satu statement gagal melakukan `COMMIT`. Tes negatif ini untuk memastikan syarat "satu statement" benar-benar perlu.
4. Fungsi batch `SECURITY DEFINER` dipanggil dari prosedur `SECURITY INVOKER` tanpa klausa SET: `COMMIT` di prosedur berhasil.
5. Kontrol negatif: prosedur dengan klausa `SET search_path` dan prosedur `SECURITY DEFINER` gagal saat `COMMIT` dengan error *invalid transaction termination*.
6. Nilai `statement_timeout` untuk `postgres` saat dijalankan oleh `pg_cron`, dan apakah hitungannya mencakup seluruh `CALL`.

**Batas, status, dan pemulihan**

7. Dengan lebih dari 100.000 baris yang memenuhi syarat: tepat 20 batch × 5.000 baris diproses, status `partial` di-commit bersama batch ke-20, dan run berikutnya melanjutkan sampai `ok`.
8. Dengan baris yang memenuhi syarat ≤ 100.000: status `ok` di-commit bersama batch terakhir, dan `rows_purged` sama dengan jumlah baris yang berubah. Tidak ada baris `started` yang tersisa.
9. Error buatan di batch ke-k:
   - batch 1..k−1 ter-commit, batch ke-k tidak berubah;
   - baris run tetap `started` dengan penghitung = k−1 batch, lalu menjadi `failed` pada rekonsiliasi run berikutnya;
   - detail error ada di `cron.job_run_details`.
10. Koneksi job diputus paksa (`pg_terminate_backend`) di tengah run:
    - lock sesi lepas;
    - kueri deteksi admin (C.3) menandai baris `started` sebagai terhenti;
    - run berikutnya menandainya `failed` dan melanjutkan sisa pekerjaan.
11. Run kedua saat run pertama masih aktif:
    - run kedua gagal dengan pesan lock dan tercatat di `cron.job_run_details`;
    - baris `started` milik run pertama **tidak** berubah;
    - run pertama selesai normal.
12. Run berstatus `partial` dan `ok` tidak pernah diubah oleh rekonsiliasi.
13. Kunci advisory dua-`int` tidak bentrok dengan kunci keluarga di `push_changes` yang berjalan bersamaan.
14. Lock tertahan setelah `CALL` manual yang gagal di sesi yang bertahan:
    - run terjadwal gagal secara terlihat;
    - langkah runbook (`pg_terminate_backend` pemegang lock) memulihkan jadwal.
15. Run ulang setelah `ok`: 0 baris berubah, dan `snapshot_purged_at` yang sudah ada tidak berubah.
16. Batas umur: entri berumur 12 bulan kurang 1 hari tidak dikosongkan; entri 12 bulan lebih 1 hari dikosongkan.
17. Isolasi: jumlah baris dan checksum `records` (termasuk tombstone), `media_objects`, `storage.objects`, dan `applied_mutations` sama sebelum dan sesudah run. Metadata `audit_log` (`at`, `actor`, `actor_kind`, `op`, `entity`, `record_id`, `version`, `note`) tidak berubah.

**Keamanan: objek yang sudah ada**

18. Role `anon`, `authenticated` (termasuk JWT owner), dan `service_role` **tidak bisa memanggil** `internal.purge_audit_snapshots_batch`, `internal.purge_audit_snapshots`, `internal.expire_pending_requests`, dan `internal.admin_recover_owner`. Pengujian dilakukan:
    - lewat SQL dengan `set role`;
    - lewat `/rest/v1/rpc/...`, termasuk dengan header `Accept-Profile: internal` dan `Content-Profile: internal`.
19. Role klien dan `service_role` **tidak bisa mengubah `audit_log`**:
    - `UPDATE`, `DELETE`, dan `TRUNCATE` ditolak;
    - mencoba `set_config('app.audit_purge','on', true)` lalu `UPDATE` juga ditolak.
20. Trigger menolak, bahkan ketika dijalankan sebagai `postgres`:
    - `UPDATE` tanpa flag;
    - `UPDATE` yang mengubah kolom metadata;
    - pengosongan entri yang umurnya kurang dari 12 bulan;
    - `DELETE`;
    - `TRUNCATE` (lewat trigger statement).
21. Role klien **tidak bisa menjadwalkan, mengubah, atau menghapus cron job**:
    - `cron.schedule`, `cron.alter_job`, dan `cron.unschedule` ditolak untuk `anon`, `authenticated`, dan `service_role`;
    - skema `cron` tidak terekspos di Data API;
    - pencabutan hak pada objek `cron` tidak berpengaruh (KB Supabase), sehingga yang diuji adalah keadaan hak bawaannya.

**Keamanan: objek baru dan default privileges (C.4)**

22. **Inventaris default privileges:** isi `pg_default_acl` untuk semua role pembuat (`postgres`, `supabase_admin`), global maupun per skema, untuk jenis objek fungsi (`f`), tabel (`r`), dan skema (`n`) dicatat di laporan uji. Dari sini diputuskan perlu tidaknya `REVOKE` global ke `anon`/`authenticated`/`service_role` (D2).
23. **Uji kanari objek baru:**
    - setelah lapisan D1–D2 diterapkan, `postgres` membuat fungsi **dan** prosedur baru di `internal` **tanpa** `REVOKE` per objek;
    - `has_function_privilege` untuk `PUBLIC`, `anon`, `authenticated`, dan `service_role` dicatat;
    - pemanggilan lewat `set role` dan REST harus gagal;
    - diulang dengan tabel baru di `internal`.

    Tes ini membuktikan bahwa D1 dan D2 melindungi objek yang belum dibuat. Objek kanari dihapus setelah tes.
24. **Kontrol negatif F1:** di project staging, terapkan **hanya** `alter default privileges in schema internal revoke execute on functions from public`, lalu buat fungsi baru. Hasilnya dicatat: diharapkan `PUBLIC` tetap punya `EXECUTE`, sesuai dokumentasi.
25. **Pemindaian katalog (dijalankan untuk setiap migration baru):**
    - semua objek di `internal` dimiliki `postgres`;
    - tidak ada `USAGE` pada `internal` untuk role klien;
    - tidak ada `EXECUTE`/`SELECT`/`UPDATE` untuk role klien pada objek `internal` mana pun.
26. **Jalur tidak langsung:**
    - daftar fungsi `SECURITY DEFINER` di `public` dan `graphql_public` yang bisa dieksekusi `anon`/`authenticated` sesuai allowlist;
    - tidak ada yang merujuk objek pengosongan atau pemulihan admin di `internal`. Dicek dari teks definisi dan dependensi.
27. **API lain:**
    - introspeksi GraphQL tidak memuat objek `internal`;
    - `audit_log` dan tabel `internal` tidak ada di `pg_publication_tables` untuk `supabase_realtime`;
    - daftar "Exposed schemas" di pengaturan Data API hanya `public` dan `graphql_public`;
    - status perubahan "tabel tidak otomatis terekspos" (diberlakukan 30 Oktober 2026 menurut changelog) dikonfirmasi.
28. Dokumentasi pengujian mencatat bahwa pemeriksaan `current_user` **tidak** dipakai sebagai bukti identitas pemanggil. Ada uji yang menunjukkan bahwa di dalam fungsi `SECURITY DEFINER`, `current_user = 'postgres'` untuk pemanggil mana pun.

### A.2 Pengujian lainnya

1. Upload standar dengan `upsert: false` dan upload TUS tanpa `x-upsert`: permission minimum yang dibutuhkan (apakah SELECT wajib).
2. Policy INSERT yang bergantung pada `media_objects.upload_state = 'pending'`, diperiksa ulang di setiap chunk TUS. Termasuk perilaku saat status berubah di tengah upload.
3. Upload TUS yang dilanjutkan setelah PWA iOS ditutup lalu dibuka lagi (< 24 jam), dan yang kedaluwarsa (> 24 jam).
4. Penolakan file > 50 MB oleh limit global dan limit bucket: kode error yang diterima klien.
5. `confirm_media_upload` membaca `storage.objects.metadata->>'size'` dari fungsi `security definer`.
6. Urutan dan atomisitas `remove()`: apakah baris `storage.objects` langsung hilang, dan apa yang terjadi bila backend gagal.
7. Klasifikasi egress `download()` terautentikasi dan signed URL: cached atau uncached.
8. Respons API saat kuota egress atau storage habis (402) dan saat project dijeda. Cara klien membedakannya.
9. Masa pemulihan project Free yang dijeda (90 hari vs 1 tahun), dikonfirmasi di dashboard atau ke support.
10. Batas email aktual di dashboard **Rate Limits**, dengan SMTP bawaan dan kustom.
11. Template email OTP dengan kode 6 digit (`{{ .Token }}`), masa berlaku OTP, dan login di **PWA standalone iOS** pada perangkat nyata.
12. Paparan fungsi RPC lewat Data API setelah perubahan Supabase *"Tables not exposed to Data and GraphQL API automatically"* (https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically): grant yang diperlukan untuk skema `public` dan jaminan skema `internal` tidak terekspos.
13. Edge Function pembersihan: berapa objek per panggilan yang aman dalam 150 detik dan CPU 2 detik.
14. Uji race pengalihan owner selama pembersihan berjalan, untuk opsi yang dipilih di D7.
15. Pengukuran nyata ukuran baris dan indeks `applied_mutations`, `audit_log`, dan `records` setelah impor data contoh.
16. Realtime: perilaku reconnect dengan backoff, dan pemutusan saat melewati batas.

## Lampiran B — Fakta yang harus dibaca ulang langsung (⚠)

Sesi ini tidak bisa mengakses `supabase.com` dan `postgresql.org` secara langsung. Sebelum Phase 1 dimulai, baca ulang halaman berikut di browser dan cocokkan dengan laporan ini:

- https://supabase.com/docs/guides/storage/uploads/file-limits (50 MB Free, 500 GB Pro)
- https://supabase.com/docs/guides/storage/uploads/resumable-uploads (6 MB chunk, 24 jam)
- https://supabase.com/docs/guides/storage/security/access-control dan https://supabase.com/docs/guides/storage/uploads/faq (RLS per request TUS)
- https://supabase.com/pricing dan https://supabase.com/docs/guides/platform/manage-your-usage/egress (5 + 5 GB, 1 GB storage, 500 MB DB)
- https://supabase.com/docs/guides/platform/free-project-pausing (masa pemulihan)
- https://supabase.com/docs/guides/platform/backups (Free tanpa backup otomatis)
- https://supabase.com/docs/guides/cron (ketersediaan di Free)
- https://www.postgresql.org/docs/current/sql-createprocedure.html (pembatasan `SECURITY DEFINER` di versi terbaru)
- https://supabase.com/docs/guides/auth/rate-limits dan https://supabase.com/docs/guides/auth/auth-smtp (angka email)
- https://supabase.com/docs/guides/auth/auth-email-passwordless (template OTP; belum terbaca sama sekali)
- https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html (default privileges per skema vs global; `FOR ROLE`; `ON FUNCTIONS` mencakup prosedur)
- https://www.postgresql.org/docs/current/ddl-priv.html (hak bawaan `PUBLIC` per jenis objek, termasuk skema baru)
- https://www.postgresql.org/docs/current/explicit-locking.html (lock advisory sesi tidak lepas oleh rollback; ruang kunci `bigint` vs dua `int`)
- https://supabase.com/docs/guides/api/using-custom-schemas dan https://supabase.com/docs/guides/api/securing-your-api (skema terekspos, default privileges Supabase)
- https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically (status pemberlakuan per 30 Oktober 2026)

## Lampiran C — Desain final pengosongan snapshot audit (revisi 6 Desember 2026)

Lampiran ini **menggantikan** bagian "Jadwal dan mekanisme pengosongan snapshot audit" pada rancangan final sebelumnya. Rancangan itu disampaikan di percakapan dan belum berupa file. Isinya desain, **bukan migration**. Potongan SQL di bawah hanya sketsa untuk ditinjau, dan semua perilakunya masih **NEEDS TESTING**.

### C.1 Kebijakan yang tidak berubah

- Snapshot `before` dan `after` dikosongkan otomatis setelah berumur **12 bulan** (`at < now() - interval '12 months'`), dan `snapshot_purged_at` diisi.
- Metadata audit, tombstone, data jurnal aktif, dan objek Storage tidak disentuh.
- Pengguna biasa maupun owner tidak bisa memicu, menjadwalkan, atau mengubah proses ini.
- Proses bersifat idempoten dan aman dijalankan ulang.

### C.2 Objek dan batas

| Objek | Jenis | Atribut | Tugas |
|---|---|---|---|
| `internal.purge_audit_snapshots_batch(p_batch_size int)` | Fungsi, `returns int` | `SECURITY DEFINER`, `SET search_path = ''`, pemilik `postgres` | Memasang flag lokal dan mengosongkan ≤ `p_batch_size` baris. Tidak melakukan transaction control |
| `internal.purge_audit_snapshots()` | Prosedur | `SECURITY INVOKER`, tanpa klausa SET, tanpa `EXCEPTION`, pemilik `postgres` | Mengendalikan loop, `COMMIT` per batch, dan status run |
| `internal.maintenance_runs` | Tabel | Tanpa grant untuk role klien | Riwayat run |

Konstanta: **`BATCH_SIZE = 5000`**, **`MAX_BATCHES = 20`**, jadi paling banyak 100.000 baris per pemanggilan.

*Analisis kapasitas:* estimasi pertumbuhan `audit_log` keluarga sekitar 15.000–30.000 entri per tahun. Satu pemanggilan per hari jauh melebihi kebutuhan. Status `partial` hanya diperkirakan muncul setelah impor data besar atau bila job tertunda lama.

### C.3 Status `maintenance_runs` dan cara melanjutkan (revisi 2)

```text
maintenance_runs(id bigserial pk, job text not null, started_at timestamptz not null,
                 finished_at timestamptz,
                 status text not null check (status in ('started','partial','ok','failed')),
                 batches_done int not null default 0, rows_purged bigint not null default 0,
                 error text)
```

| Status | Arti | Siapa yang menulis | Final? |
|---|---|---|---|
| `started` | Run sedang berjalan. Bila sesi pemegang lock sudah berakhir, run itu terhenti | Run itu sendiri, di awal run | Tidak |
| `ok` | Tidak ada lagi baris yang memenuhi syarat | Run itu sendiri, **dalam transaksi yang sama dengan batch terakhirnya** | Ya |
| `partial` | Batas 20 batch tercapai dan masih ada baris yang memenuhi syarat | Run itu sendiri, dalam transaksi yang sama dengan batch ke-20 | Ya |
| `failed` | Run terhenti sebelum mencapai status final (error, timeout, koneksi putus) | **Run berikutnya**, saat rekonsiliasi sambil memegang lock | Ya |

Status final tidak pernah berubah lagi. Rekonsiliasi hanya menyentuh baris berstatus `started`, jadi run `partial` atau `ok` **tidak mungkin** ditandai `failed`.

Prosedur tidak bisa menangkap error-nya sendiri, karena blok `EXCEPTION` di sekitar `COMMIT` dilarang (§10.1). Karena itu `failed` hanya bisa ditetapkan oleh run berikutnya.

**Kunci advisory.** Dipakai bentuk dua bilangan, `(APP_NS int, JOB_PURGE int)`, dengan konstanta tetap yang didokumentasikan. Menurut dokumentasi PostgreSQL, bentuk satu `bigint` dan bentuk dua `int` tidak saling bertabrakan. Jadi kunci ini tidak bentrok dengan kunci keluarga `pg_advisory_xact_lock(hashtextextended(...))` di `push_changes`.

**Alur satu pemanggilan:**
1. **Ambil lock sesi.** Panggil `pg_try_advisory_lock(APP_NS, JOB_PURGE)`.
   - Bila gagal, langsung `RAISE EXCEPTION 'purge_audit_snapshots: lock dipegang sesi lain'`, sebelum ada penulisan apa pun.
   - Akibatnya, kegagalan mendapatkan lock **tercatat sebagai `failed` di `cron.job_run_details`**. Tanpa ini, run yang dilewati tidak meninggalkan jejak sama sekali. `maintenance_runs` tidak berubah, dan lock yang tidak didapat tidak perlu dilepas.
   - Lock level transaksi tidak bisa dipakai karena lepas pada `COMMIT` pertama.
2. **Rekonsiliasi.** Ubah semua baris `started` milik job ini menjadi `failed`, isi `finished_at = now()` dan `error = 'terhenti sebelum status final; lihat cron.job_run_details sekitar started_at'`, lalu `COMMIT`.
   - **Mengapa aman:**
     - setiap run menyisipkan baris `started` hanya setelah memegang lock;
     - lock sesi baru lepas saat sesi berakhir atau saat `pg_advisory_unlock` di langkah 5, dan langkah 5 terjadi **setelah** status final di-commit;
     - jadi selama run ini memegang lock, setiap baris `started` pasti milik sesi yang sudah berakhir.
3. **Mulai run.** Sisipkan baris `started`, lalu `COMMIT`.
4. **Loop paling banyak 20 kali.** Pada iterasi ke-i, semua langkah berikut berada dalam satu transaksi:
   - `n := internal.purge_audit_snapshots_batch(5000)`;
   - `sisa := exists(baris yang memenuhi syarat)`;
   - perbarui baris run: `batches_done = batches_done + 1` dan `rows_purged = rows_purged + n`;
   - bila tidak ada sisa, set `status = 'ok', finished_at = now()`. Bila masih ada sisa dan `i = 20`, set `status = 'partial', finished_at = now()`;
   - `COMMIT`. Keluar dari loop bila status sudah final.

   Dengan cara ini **tidak ada jendela** antara batch terakhir dan pencatatan status final. Pada rancangan revisi 1, crash di antara keduanya meninggalkan `started` untuk run yang sebenarnya sudah selesai.
5. **Lepas lock.** Panggil `pg_advisory_unlock(APP_NS, JOB_PURGE)`.
   - Bila langkah ini tidak tercapai karena error, lock sesi **tidak** lepas oleh rollback (fakta dokumentasi PostgreSQL). Lock baru lepas saat sesi job berakhir.
   - Di `pg_cron`, sesi job diharapkan berakhir setelah job selesai, baik di mode koneksi libpq maupun background worker. Ini **NEEDS TESTING**.

**Mendeteksi run `started` yang koneksinya terputus:**
- **Otomatis:** rekonsiliasi pada run berikutnya. Jeda deteksi paling lama sampai jadwal berikutnya, sekitar 24 jam.
- **Manual oleh admin (kueri baca saja, ditulis di runbook):** baris `started` dianggap terhenti bila tidak ada sesi yang memegang lock:

  ```sql
  -- SKETSA, belum diuji
  select r.* from internal.maintenance_runs r
  where r.status = 'started'
    and not exists (select 1 from pg_catalog.pg_locks l
                    where l.locktype = 'advisory' and l.granted
                      and l.classid = <APP_NS> and l.objid = <JOB_PURGE> and l.objsubid = 2);
  ```
- **Jejak tambahan:** `cron.job_run_details` mencatat status `failed` beserta pesan error untuk run yang error, dan untuk run yang tidak mendapat lock.

**Pemulihan setelah kegagalan:**
1. Run berikutnya mendapat lock, karena sesi run yang gagal sudah berakhir.
2. Run itu mengubah baris `started` lama menjadi `failed`. Penghitung di baris itu hanya mencerminkan batch yang sudah ter-commit, karena penghitung di-commit bersama batch-nya.
3. Run itu membuat baris baru dan memproses **sisa** baris. Filter `snapshot_purged_at is null` memastikan batch yang sudah di-commit tidak pernah diproses ulang, dan `snapshot_purged_at` lama tidak pernah ditimpa.
4. Bila sisa lebih dari 100.000 baris, run berakhir `partial` dan dilanjutkan oleh jadwal harian berikutnya. Tidak ada pemicu dari klien.

**Pemanggilan manual tidak didukung.** `CALL` dari SQL Editor berisiko:
- dibungkus blok transaksi, sehingga `COMMIT` gagal;
- dijalankan di sesi yang bertahan atau di-pool, sehingga lock sesi tertahan setelah error.

Bila lock tertahan, run terjadwal berikutnya **gagal secara terlihat** (langkah 1), bukan diam-diam. Pemulihannya di runbook: cari `pid` pemegang lock di `pg_locks`, lalu `pg_terminate_backend(pid)`. Butuh pengujian (Lampiran A.1).

**Retensi:** baris `maintenance_runs` yang lebih tua dari 400 hari dihapus oleh job pembersih yang sama dengan `cron.job_run_details`. Ini hanya log pemeliharaan, bukan data keluarga.

> **⚠ USANG — jangan dipakai sebagai implementasi (revisi 3, 6 Desember 2026).**
> Sketsa di bawah memilih baris hanya dengan `snapshot_purged_at is null` dan `at < ...`. Filter itu juga memilih baris yang memang tidak punya snapshot (misalnya `invite_accept_failed`). Trigger append-only `audit_log` menolak UPDATE pada baris seperti itu, sehingga seluruh batch gagal.
>
> **Acuan yang berlaku:** A4.1 revisi 9 §4.8 (`docs/cloud-sync/PHASE-1-DATABASE-DESIGN.md`), yaitu trigger append-only `BEFORE UPDATE OR DELETE` dengan syarat 1–8 dan index purge `(id) where before is not null or after is not null`. Bila sketsa ini berbeda dengan §4.8, yang berlaku §4.8.
>
> **Filter wajib** untuk kueri batch, juga untuk "baris yang memenuhi syarat" pada pemeriksaan sisa di langkah 4 dan untuk pemulihan di atas:
>
> ```sql
> where (before is not null or after is not null)
>   and snapshot_purged_at is null
>   and at < now() - interval '12 months'
> ```
>
> Selain filter ini, alur C.3 (lock, rekonsiliasi, status `maintenance_runs`, batas batch, jadwal) tidak berubah.

**Sketsa fungsi batch (bukan migration; usang, lihat peringatan di atas):**

```sql
-- SKETSA, belum diuji
create function internal.purge_audit_snapshots_batch(p_batch_size int)
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  perform pg_catalog.set_config('app.audit_purge', 'on', true);  -- hanya transaksi ini
  update public.audit_log a
     set before = null, after = null, snapshot_purged_at = pg_catalog.now()
   where a.id in (select id from public.audit_log
                   where at < pg_catalog.now() - interval '12 months'
                     and snapshot_purged_at is null
                   order by id limit p_batch_size
                   for update skip locked);
  get diagnostics n = row_count;
  return n;
end $$;
```

Prosedur pengendali ditulis tanpa `SET` dan tanpa `EXCEPTION`, dengan nama skema lengkap, mengikuti langkah 1–5 di atas.

**Jadwal:**
- `cron.schedule('purge-audit-snapshots', '17 19 * * *', 'CALL internal.purge_audit_snapshots()')`, dibuat oleh `postgres`. Satu statement saja. Pukul 19:17 UTC = 02:17 WIB.
- Job pendamping:
  - `expire_pending_requests` pukul 19:47 UTC;
  - pembersihan `cron.job_run_details` yang lebih tua dari 30 hari dan `maintenance_runs` yang lebih tua dari 400 hari (§9).

### C.4 Hak akses, default privileges, dan lapisan perlindungan (revisi 2)

**Fakta dokumentasi:**
- **Default privileges per skema hanya menambah, tidak mengurangi.** Default privileges yang ditetapkan per skema ditambahkan ke default global. Hak yang diberikan secara global, termasuk default bawaan `EXECUTE` untuk `PUBLIC` pada fungsi, **tidak bisa dicabut dengan perintah yang dibatasi satu skema**. `REVOKE` per skema hanya membatalkan `GRANT` per skema sebelumnya. Cara yang benar adalah `REVOKE` global dengan `FOR ROLE`:
  - https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html
  - https://www.postgresql.org/docs/current/ddl-priv.html
- **Default privileges hanya berlaku untuk objek yang dibuat oleh role target** (`FOR ROLE`; bila tidak disebut, role yang menjalankan perintah).
- **Di Supabase:**
  - default privileges berbeda per project, tergantung kapan project dibuat dan pengaturan Data API-nya;
  - Supabase memberi default privileges fungsi baru ke `anon`, `authenticated`, dan `service_role`;
  - `postgres` **tidak bisa** mengubah default privileges milik `supabase_admin`;
  - Data API hanya melayani skema yang terdaftar, secara default `public` dan `graphql_public`. Skema kustom butuh `GRANT USAGE` dan pendaftaran eksplisit;
  - changelog menyebut opsi "tabel tidak otomatis terekspos" menjadi default project baru sejak 30 Mei 2026 dan diberlakukan untuk semua project sejak 30 Oktober 2026. Status saat ini belum dikonfirmasi di dashboard (⚠).

  Sumber:
  - https://supabase.com/docs/guides/api/using-custom-schemas
  - https://supabase.com/docs/guides/api/securing-your-api
  - https://supabase.com/kb/troubleshooting/cant-change-the-default-privileges-of-supabase_admin-in-the-public-schema
  - https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically

**Masalah pada revisi 1:** baris berikut tidak berefek terhadap `PUBLIC`, karena `EXECUTE` untuk `PUBLIC` adalah default global. Baris ini juga tidak berefek terhadap hak `anon`, `authenticated`, atau `service_role` bila Supabase memberikannya secara global:

```sql
alter default privileges in schema internal revoke execute on routines from public, ...;  -- TIDAK EFEKTIF
```

Akibatnya, fungsi atau prosedur **baru** di `internal` tetap mendapat `EXECUTE` untuk `PUBLIC`. Pengujian revisi 1 hanya memeriksa objek yang sudah ada, jadi celah ini tidak akan tertangkap.

**Desain revisi 2: perlindungan objek baru berlapis.** Tidak ada satu lapisan pun yang diandalkan sendirian.

| # | Lapisan | Sketsa (bukan migration) | Melindungi objek baru? |
|---|---|---|---|
| D1 | **Tanpa `USAGE` pada skema `internal`** untuk `PUBLIC`, `anon`, `authenticated`, `service_role`. Tanpa `USAGE`, objek di skema itu tidak bisa dirujuk walaupun ada `EXECUTE` | `revoke all on schema internal from public, anon, authenticated, service_role;` | **Ya, lapisan utama.** Berlaku untuk semua objek di skema, kapan pun dibuat. Prasyarat: tidak ada default privileges global `ON SCHEMAS` yang memberi `USAGE` (diperiksa di `pg_default_acl`) |
| D2 | **`REVOKE` default global untuk role pembuat** | `alter default privileges for role postgres revoke execute on functions from public;`, lalu bila `pg_default_acl` menunjukkan grant global ke `anon`/`authenticated`/`service_role`, `alter default privileges for role postgres revoke execute on functions from anon, authenticated, service_role;` | Ya, untuk objek yang dibuat `postgres` di **semua** skema. *Konsekuensi:* RPC di `public` juga tidak lagi otomatis bisa dieksekusi `PUBLIC`, sehingga setiap RPC publik harus diberi `GRANT EXECUTE ... TO authenticated` secara eksplisit. Ini sejalan dengan prinsip "tolak secara default" di rancangan. Grant per skema `public` milik Supabase tetap berlaku untuk `public`, tidak untuk `internal` |
| D3 | **`REVOKE` eksplisit per objek** di migration yang sama dengan pembuatan objek | `revoke all on function internal.<nama>(...) from public, anon, authenticated, service_role;` (sama untuk prosedur dan tabel) | Ya, bila aturan "setiap objek baru disertai REVOKE" dipatuhi. Ditegakkan oleh tes katalog D6 |
| D4 | **Aturan role pembuat:** semua objek `internal` dibuat oleh `postgres` lewat migration, tidak pernah lewat UI dashboard atau role lain | Kebijakan dan tes `proowner`/`relowner` | Mencegah objek milik `supabase_admin`, yang default privileges-nya tidak bisa kita ubah |
| D5 | **Tidak ada jalur tidak langsung:** fungsi `SECURITY DEFINER` di skema yang diekspos (`public`, `graphql_public`) tidak boleh memanggil objek `internal` pengosongan atau pemulihan admin | Allowlist fungsi `SECURITY DEFINER` di skema terekspos, diperiksa tes | Ya, mencegah "pembungkus" yang melewati D1 |
| D6 | **Tes katalog yang mencakup objek baru** | Lihat Lampiran A.1, butir 22–27 | Mendeteksi pelanggaran D1–D5 setiap kali migration berubah |

**Jalur REST dan API lain:**

| Jalur | Desain | Pengujian |
|---|---|---|
| PostgREST `/rest/v1/...` dan `/rest/v1/rpc/...` | `internal` **tidak** didaftarkan sebagai skema terekspos | Panggilan `rpc/purge_audit_snapshots` dan `rpc/admin_recover_owner` ditolak, termasuk dengan header `Accept-Profile: internal` / `Content-Profile: internal` |
| GraphQL `/graphql/v1` | `internal` tidak terekspos, dan tanpa `USAGE` tidak terlihat oleh role klien | Introspeksi tidak memuat objek `internal` |
| Realtime | `audit_log` dan tabel `internal` **tidak** dimasukkan ke publikasi `supabase_realtime` | Daftar tabel di `pg_publication_tables` |
| Edge Function | Hanya memakai `supabase-js` (REST) dengan `service_role`. **Tidak** diberi string koneksi database langsung | `service_role` tetap ditolak di D1–D3 |
| Pengaturan "Exposed schemas" di dashboard | Bisa diubah oleh admin project | Batas perlindungan terhadap admin yang sudah dicatat. Konfigurasi dicek sebagai bagian checklist rilis |

**Pencabutan pada objek yang sudah ada (sketsa, revisi 1 dipertahankan tanpa baris yang tidak efektif):**

```sql
-- SKETSA, belum diuji
revoke all on schema internal from public, anon, authenticated, service_role;
revoke all on function  internal.purge_audit_snapshots_batch(int) from public, anon, authenticated, service_role;
revoke all on procedure internal.purge_audit_snapshots()          from public, anon, authenticated, service_role;
revoke all on table     internal.maintenance_runs                 from public, anon, authenticated, service_role;
revoke update, delete, truncate on public.audit_log               from anon, authenticated, service_role;
alter default privileges for role postgres revoke execute on functions from public;   -- global, D2
```

**Lapisan perlindungan terhadap pengubahan `audit_log`:**

| Lapisan | Melindungi dari | Catatan |
|---|---|---|
| 1. D1–D6 di atas | Pemanggilan fungsi atau prosedur pengosongan oleh role klien dan `service_role` | Lapisan utama |
| 2. Tidak ada grant `UPDATE/DELETE/TRUNCATE` pada `audit_log` | Pengubahan langsung oleh role klien dan `service_role` | `service_role` melewati RLS, tetapi **tidak** melewati grant tabel |
| 3. Trigger `BEFORE UPDATE OR DELETE` per baris | Penghapusan baris dan update yang tidak sesuai aturan | `UPDATE` hanya diterima bila: flag `app.audit_purge = 'on'`, umur ≥ 12 bulan, `snapshot_purged_at` sebelumnya kosong, dan hanya `before`/`after`/`snapshot_purged_at` yang berubah. **[Revisi 3]** Ringkasan ini tidak lengkap; acuan implementasi adalah syarat 1–8 di A4.1 revisi 9 §4.8, termasuk snapshot yang masih ada dan `before`/`after` yang keduanya dikosongkan |
| 4. Trigger `BEFORE TRUNCATE` per statement | `TRUNCATE` | Trigger per baris tidak menangkap `TRUNCATE` |
| 5. Pemeriksaan `current_user = 'postgres'` di trigger | `UPDATE` langsung oleh role lain di luar fungsi | **Lapisan tambahan saja.** Di dalam fungsi `SECURITY DEFINER`, `current_user` selalu pemilik fungsi, bukan pemanggil asli, sehingga pemeriksaan ini **tidak membuktikan identitas pemanggil** |

- Flag `app.audit_purge` bukan rahasia; role mana pun bisa memasangnya lewat `set_config`. Flag hanya berarti bila digabung dengan lapisan lain.
- **Batas yang diterima:** `postgres` (pemilik tabel, akses SQL Editor) dan `supabase_admin` dapat melewati semua lapisan, sesuai batas perlindungan terhadap administrator yang sudah disetujui.

### C.5 Perilaku bila gagal (revisi 2)

| Kejadian | Hasil |
|---|---|
| Error di batch ke-k | Batch ke-k di-rollback, batch 1..k−1 utuh. Baris run tetap `started`, menjadi `failed` pada rekonsiliasi run berikutnya. Detail error ada di `cron.job_run_details` |
| `statement_timeout` atau koneksi job terputus | Sama seperti di atas. Lock sesi lepas saat sesi berakhir (NEEDS TESTING untuk mode `pg_cron` di Supabase) |
| Crash setelah batch terakhir, sebelum status final | **Tidak mungkin lagi.** Status final di-commit dalam transaksi yang sama dengan batch terakhir |
| Run lain masih memegang lock | Run baru gagal dengan pesan lock, tercatat `failed` di `cron.job_run_details`. `maintenance_runs` tidak berubah, run aktif tidak ditandai `failed` |
| Lock tertahan oleh sesi manual atau sesi yang di-pool | Setiap run terjadwal gagal secara terlihat, sampai admin menghentikan sesi pemegang lock (runbook). Data tidak berubah |
| `pg_cron` tidak tersedia di Free | Implementasi bagian ini berhenti, dan alternatif diajukan untuk diputuskan (keputusan sebelumnya) |

### C.6 Catatan audit akhir (revisi 2, 6 Desember 2026)

| # | Temuan | Tingkat | Tindakan di dokumen |
|---|---|---|---|
| F1 | `ALTER DEFAULT PRIVILEGES IN SCHEMA internal REVOKE ... FROM PUBLIC` tidak berefek, karena `EXECUTE` untuk `PUBLIC` adalah default global. Fungsi baru di `internal` tetap bisa dieksekusi `PUBLIC` | **Tinggi** | Diganti dengan D1–D6 (C.4) |
| F2 | Default privileges hanya berlaku untuk role pembuat; objek milik `supabase_admin` tidak terpengaruh | Sedang | Aturan D4 dan tes pemilik objek |
| F3 | Pengujian revisi 1 hanya mencakup objek yang sudah ada | Sedang | Tes kanari objek baru dan pemindaian katalog (A.1, butir 22–27) |
| F4 | Crash di antara batch terakhir dan pencatatan status final meninggalkan `started` untuk run yang sebenarnya sudah selesai | Rendah (data tetap benar) | Status final digabung ke transaksi batch terakhir (C.3 langkah 4) |
| F5 | Run yang tidak mendapat lock selesai diam-diam, sehingga lock yang tertahan bisa menghentikan pengosongan tanpa terlihat | Sedang | `RAISE EXCEPTION` saat lock gagal didapat (C.3 langkah 1) |
| F6 | Lock sesi tidak lepas oleh rollback. Pemanggilan manual di sesi yang bertahan bisa menahannya | Sedang | Pemanggilan manual tidak didukung, plus runbook pelepasan lock (C.3) |
| F7 | Kunci advisory bisa bertabrakan dengan kunci keluarga | Rendah | Dipakai bentuk dua `int` dengan namespace tetap (C.3) |
| F8 | Jalur tidak langsung lewat fungsi `SECURITY DEFINER` di `public`, GraphQL, dan Realtime belum tercakup | Sedang | D5 dan tabel jalur API (C.4) |
