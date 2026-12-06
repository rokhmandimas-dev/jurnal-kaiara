# Migration database — Jurnal Kaiara Cloud Sync

## Prinsip

1. **File SQL di `supabase/migrations/` adalah satu-satunya sumber kebenaran** untuk perubahan
   schema, fungsi, policy, grant, dan extension.
2. Perubahan seperti itu **tidak boleh** dilakukan lewat SQL Editor dashboard, Table Editor,
   atau `execute_sql`. `execute_sql` hanya untuk `SELECT` (pemeriksaan). Pengecualian:
   prosedur pemulihan darurat admin dari runbook. Setiap perubahan darurat wajib disusul
   migration yang mencatat hasil akhirnya.
3. Migration hanya bergerak maju. File yang sudah diterapkan **tidak diedit**. Koreksi dibuat
   sebagai migration baru.
4. Pengaturan platform (SMTP, template email, rate limit Auth, limit Storage global) tidak
   termasuk migration. Pengaturan ini diatur di dashboard dan dicatat di laporan uji.

## Target

| Lingkungan | Project ref | Status |
|---|---|---|
| Staging | `qndvbiwooqaqbsfixrqi` (`jurnal-kaiara-staging`, ap-southeast-1) | **Satu-satunya target migration saat ini** |
| Production | — | Belum dibuat. Tidak boleh disentuh sampai butir C1 disetujui. |

## 1. Membuat file migration

- Nama file: `<YYYYMMDDHHMMSS>_<nama_snake_case>.sql`, dengan timestamp dalam UTC, misalnya
  `20261207010000_security_baseline.sql`.
- Satu tujuan per file. Urutan penerapan mengikuti urutan timestamp.
- Isi file berupa SQL murni, tanpa password, token, service role key, atau URL database.
- Setiap objek baru di schema `internal` disertai `REVOKE` eksplisit di file yang sama
  (Lampiran C.4, lapisan D3).

## 2. Memeriksa sebelum diterapkan

File baru berada di working tree dan **belum di-commit** sampai owner selesai memeriksanya.
Daftar periksa:

- [ ] `git diff` / `git status` hanya memuat file migration yang dimaksud.
- [ ] Tidak ada rahasia:
      `grep -nEi "password|secret|service_role_key|eyJhbGci|postgres(ql)?://" supabase/migrations/*.sql`
      harus kosong.
- [ ] Tidak ada operasi yang tidak diminta (`DROP`, `TRUNCATE`, `DELETE`, `ALTER ROLE`).
- [ ] Objek `internal` mendapat `REVOKE`, tabel baru `ENABLE ROW LEVEL SECURITY`, dan GRANT ke
      `anon`/`authenticated` hanya yang memang diperlukan.
- [ ] Hasil yang diharapkan sudah ditulis sebagai query `SELECT` (lihat §5): objek apa yang
      harus ada, siapa pemiliknya, hak akses apa yang boleh dan tidak boleh ada.
- [ ] Hash file dicatat: `sha256sum supabase/migrations/<file>.sql`.
- [ ] Owner menyetujui isi file **dan** hash tersebut secara eksplisit.

## 3. Menerapkan hanya ke staging

**Jalur utama: Supabase MCP**, tanpa kredensial database di mesin mana pun.

Langkah 1–2 diulang **sebelum setiap penerapan**, tidak hanya sekali per sesi.

1. Pastikan target dengan `get_project("qndvbiwooqaqbsfixrqi")`: `id` harus
   `qndvbiwooqaqbsfixrqi` dan `name` harus `jurnal-kaiara-staging`. Jika salah satu tidak
   cocok, berhenti.
2. Jalankan `list_migrations` dan pastikan riwayatnya cocok dengan repository (§4) **sebelum**
   menerapkan migration baru.
3. Pastikan query yang akan dikirim identik dengan file lokal:
   - hitung ulang `sha256sum supabase/migrations/<file>.sql`; hasilnya harus sama dengan hash
     yang disetujui owner di §2. Jika berbeda, file sudah berubah sejak diperiksa: berhenti dan
     periksa ulang;
   - isi `query` diambil dengan membaca file itu apa adanya, tanpa diketik ulang, diringkas,
     dirapikan, atau digabung dengan SQL lain;
   - catat hash tersebut di laporan penerapan dan di pesan commit.
4. Jalankan `apply_migration` dengan:
   - `project_id`: `qndvbiwooqaqbsfixrqi` (ditulis literal, tidak pernah diambil dari variabel
     atau daftar project);
   - `name`: bagian nama file setelah timestamp;
   - `query`: isi file dari langkah 3.
5. `apply_migration` memberi nomor versi dari server (waktu penerapan). Jika versi itu berbeda
   dari timestamp nama file, ganti nama file lokal (`git mv`) agar sama dengan versi di server.
   Isi file tetap tidak berubah, jadi hash-nya juga tetap sama. Langkah ini menjaga riwayat
   repository identik dengan `supabase_migrations.schema_migrations`.
6. Bandingkan isi yang tersimpan di server dengan file lokal (§4, bagian "Kesamaan isi").
7. Verifikasi hasil perubahan schema (§5).
8. Setelah semua cocok, baru commit dan push file migration.

Jika langkah 6 atau 7 gagal, migration tidak dianggap selesai. Jangan menerapkan migration
berikutnya. Perbaikan dibuat sebagai migration baru setelah owner memutuskan.

**Jalur alternatif: Supabase CLI**, dari komputer owner, bila MCP tidak tersedia.
Butuh Node dan password database staging. Password **dimasukkan saat diminta, tidak
disimpan** di file atau di repository.

```bash
npx supabase@latest link --project-ref qndvbiwooqaqbsfixrqi   # minta password DB
npx supabase@latest migration list                             # bandingkan lokal vs remote
npx supabase@latest db push --dry-run                          # tampilkan yang akan diterapkan
npx supabase@latest db push                                    # terapkan
```

- `link` membuat `supabase/.temp/`. Folder ini diabaikan oleh `.gitignore`.
- CLI mungkin meminta `supabase/config.toml`. Jika ya, jalankan `npx supabase@latest init`
  sekali, lalu periksa file yang dihasilkan sebelum di-commit.
- Jalur CLI memakai timestamp nama file sebagai versi, jadi langkah 5 jalur MCP (ganti nama file) tidak
  diperlukan.
- Jangan pernah menjalankan `link` ke project selain staging sebelum C1 disetujui.

## 4. Memeriksa kecocokan repository dengan staging

### Riwayat

`list_migrations` hanya menampilkan **versi dan nama** migration yang tercatat. Hasilnya
membuktikan bahwa riwayat penerapan sama, **bukan** bahwa isi SQL yang dijalankan sama dengan
isi file di repository. File yang diedit setelah diterapkan tetap terlihat "cocok" di
`list_migrations`.

```bash
ls supabase/migrations/*.sql | xargs -n1 basename | sed 's/\.sql$//'
```

Bandingkan dengan hasil `list_migrations` (format `version` + `name`). Syarat cocok:

- jumlah entri sama;
- setiap `<version>_<name>` di staging punya file yang sama persis namanya, dalam urutan yang
  sama.

Jika staging memuat migration yang tidak ada di repository, atau sebaliknya, **berhenti**.
Jangan menerapkan apa pun sampai penyebab perbedaannya ditemukan dan diputuskan owner.

### Kesamaan isi

Kesamaan isi dibuktikan dengan dua lapis:

1. **Hash file lokal** (langkah 3 §3): `sha256sum` sebelum penerapan sama dengan hash yang
   disetujui, dan tercatat di pesan commit. Perubahan file sesudahnya terlihat dari `git log`
   dan dari hash yang tidak lagi cocok.
2. **Isi yang tersimpan di server**, dibaca dengan query read-only:

   ```sql
   select version, name, statements
   from supabase_migrations.schema_migrations
   where version = '<versi>';
   ```

   Gabungkan `statements` lalu bandingkan dengan isi file lokal. Status: **perlu dipastikan
   pada migration pertama.** Belum diketahui apakah penerapan lewat MCP mengisi kolom
   `statements`, dan dalam format apa (utuh atau dipecah per statement). Jika kolom kosong atau
   formatnya tidak bisa dibandingkan, lapis 1 menjadi satu-satunya bukti. Catat keterbatasan
   ini di laporan penerapan.

## 5. Verifikasi hasil perubahan schema

Riwayat yang cocok tidak membuktikan bahwa database berada dalam keadaan yang diharapkan.
Setelah setiap penerapan:

1. Jalankan query `SELECT` hasil yang diharapkan, yang ditulis saat pemeriksaan (§2). Contoh
   jenis pemeriksaan:
   - objek ada dan pemiliknya benar (`pg_namespace`, `pg_proc.proowner`, `pg_class.relowner`);
   - RLS aktif (`pg_class.relrowsecurity`) dan policy sesuai (`pg_policies`);
   - hak akses: `has_function_privilege`, `has_table_privilege`, dan `has_schema_privilege`
     untuk `PUBLIC`, `anon`, `authenticated`, `service_role`;
   - default privileges (`pg_default_acl`) dan extension (`pg_extension`).
2. Jalankan pemindaian katalog umum: semua objek `internal` milik `postgres`, tidak ada
   `USAGE`/`EXECUTE`/`SELECT` untuk role klien di `internal`, dan daftar fungsi `SECURITY
   DEFINER` yang bisa dieksekusi klien sesuai allowlist.
3. Jalankan `get_issues` (atau `get_advisors` security dan performance). Peringatan baru yang
   muncul akibat migration ini harus dijelaskan atau diperbaiki.
4. Catat di laporan penerapan: hasil setiap query dibandingkan dengan hasil yang diharapkan.
   Hasil yang tidak diuji ditulis "belum diuji", bukan "lulus".

Semua query di bagian ini hanya `SELECT`. Tidak ada perbaikan langsung lewat `execute_sql`.

## 6. Production

Production belum dibuat. **Tidak ada migration, `link`, atau perubahan apa pun ke project
production sebelum butir C1 disetujui owner.** Setelah C1 disetujui, production menerima file
migration yang sama dalam urutan yang sama, dengan pemeriksaan §3–§5 yang memakai ref dan nama
project production. Prosedur itu disetujui terpisah.
