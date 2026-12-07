# Phase 1 — Rancangan Database Cloud Sync (A4.1)

| | |
|---|---|
| Tanggal | 6 Desember 2026 |
| Status | **FINAL (revisi 9) — K1–K20 dan Q1–Q4 sudah diputuskan (§14). Revisi 3–8 memperbaiki spesifikasi teknis (§14.4–§14.9). Revisi 9 menerapkan amendemen AMD-1 sampai AMD-13 dari `docs/cloud-sync/M3-SYNC-STORAGE-DESIGN.md` revisi 3 (§14.10), berdasarkan keputusan owner atas review M3. M1 dan M2 sudah diterapkan di staging; M3 belum dibuat. Finalisasi revisi 9 (§14.11): pemetaan `owner_recovery` → `owner_transfer` diputuskan owner, metadata repository dan migration dicocokkan dengan repository dan staging, dan P0V Lampiran C.3 diberi catatan usang. A4.1 revisi 9 adalah spesifikasi database utama dan dasar penyusunan SQL M3; M3 revisi 3 adalah desain turunannya. SQL M3 tetap melalui prosedur persetujuan `supabase/README.md`.** |
| Revisi 9 | 6 Desember 2026, amendemen dari review M3 (M3 revisi 3 §14.1, AMD-1–AMD-13):<br>• `records`: UNIQUE `(family_id, seq)`, batas ukuran `octet_length(data::text)`, CHECK identitas null-safe, nama constraint sebagai kontrak (§4.7);<br>• `audit_log`: CHECK pasangan `(op, entity)`, index dan syarat purge diperketat, lapisan `current_user` (§4.8);<br>• `applied_mutations`: FK `family_id`, kode `not_found`, `version = 0`, **`noop_identical` dihapus** (menyimpang dari RF-B §5) (§4.9);<br>• `push_changes`: validasi bentuk, `unknown_device`, handler `check_violation` → `record_constraint`, tabel keputusan lengkap untuk record yang tidak ada (§7.2–§7.2.2);<br>• invarian seq I1–I5 (§7.1) dan protokol `pull_changes` dengan high-water mark, `cursor_ahead`, dan lubang seq (§7.3);<br>• `write_audit` dengan `p_device_id`/`p_mutation_id` (§9); `mutation_hash_v1` `STABLE` (§7.2.3);<br>• penghapusan permanen keluarga di luar Phase 1 |
| Finalisasi revisi 9 | 6 Desember 2026, keputusan owner setelah pemeriksaan silang revisi 9 (`docs/cloud-sync/PHASE-1-REVISION-9-CROSSCHECK.md`), tanpa mengubah AMD-1–AMD-13:<br>• pemetaan `owner_recovery` → entity `owner_transfer` menjadi keputusan owner (§4.8);<br>• metadata basis repository dan daftar migration diperbarui sesuai `list_migrations` staging (header, §11 M2);<br>• `docs/cloud-sync/PHASE-0-VERIFICATION.md` revisi 3: sketsa purge Lampiran C.3 dinyatakan usang dan ringkasan trigger C.4 lapisan 3 merujuk ke §4.8 (§0, §4.8).<br>Rincian di §14.11 |
| Revisi 8 | 6 Desember 2026, hasil review revisi 7:<br>• vektor emas divalidasi terhadap oracle independen, yaitu ekspresi kontrak langsung, sebelum disimpan (§7.2.3 aturan 8);<br>• urutan guard dan istilah "hash kanari" vs "hash mutasi" ditegaskan (§7.2 langkah 1, §7.2.3 aturan 7);<br>• seluruh himpunan vektor M8 dicocokkan dengan file Git lewat `vector_id` dan digest himpunan (§7.2.3 aturan 8, §11 M8);<br>• tindak lanjut: format byte digest himpunan dikunci, validasi tripel V1–V10 dilengkapi, dan urutan residual R26 dirapikan |
| Revisi 7 | 6 Desember 2026, hasil review revisi 6:<br>• guard kompatibilitas hash di dalam `push_changes` yang memblokir penulisan otomatis setelah upgrade PostgreSQL apa pun, termasuk yang tanpa pemberitahuan (§7.2.3 aturan 6–7, R26);<br>• urutan pembuatan, penyimpanan, dan verifikasi vektor emas diselaraskan dengan M3/M8 (§7.2.3 aturan 8, §11) |
| Revisi 6 | 6 Desember 2026, hasil review revisi 5:<br>• kontrak hash versi 1 dikunci pada perilaku PostgreSQL 17.12, dengan implementasi kompatibilitas dan penghentian sinkronisasi bila kompatibilitas tidak terjamin (§7.2.3, R26);<br>• handler `unique_violation` memeriksa nama constraint, dan hanya `one_active_sleep` yang menjadi `invariant` (§7.2 langkah 3.4) |
| Revisi 5 | 6 Desember 2026, hasil review revisi 4:<br>• `stored` pada `mutation_id_reused` memuat hasil inti lengkap (§7.2.1);<br>• bentuk respons `conflict` pertama dan retry diselaraskan (§7.2.2);<br>• versi kanonisasi hash `payload_hash_version` (§7.2.3);<br>• rollback seluruh batch pada error tak terduga (§7.2 langkah 4) |
| Revisi 4 | 6 Desember 2026, hasil review revisi 3:<br>• kolom hasil `applied_mutations` cukup untuk merekonstruksi respons setiap status (§4.9);<br>• pengiriman ulang divalidasi dengan `payload_hash`, dan watermark tidak lagi diubah oleh duplikat (§7.2) |
| Revisi 3 | 6 Desember 2026, hasil review A4.1 revisi 2:<br>• urutan pemeriksaan undangan dan serialisasi (§4.3.2);<br>• `invited_email` NOT NULL, dengan normalisasi dan email terverifikasi dari sesi Auth (§4.3);<br>• definisi cooldown eksplisit (§4.3.1);<br>• UNIQUE `(family_id, device_id, client_seq)` dan aturan `client_seq` yang dipakai ulang (§4.9, §7.2) |
| Revisi 2 | 6 Desember 2026, keputusan final Q1–Q4:<br>• Q1 K20 disetujui;<br>• Q2 penegakan K3 disetujui, dengan jalur perubahan keanggotaan dirinci (§4.2.1);<br>• Q3 `device_id` baru dan idempotensi lewat `mutation_id` (§4.5.1, §7.2);<br>• Q4-A undangan tidak dicabut otomatis, diganti rate limit, cooldown, dan audit percobaan (§4.3.1, §6);<br>• Q4-B header `pull_changes` minimum (§7.3) |
| Revisi 1 | 6 Desember 2026, mengikuti keputusan pemilik proyek atas A4.1:<br>• K9 dirinci menjadi templat privilege per tabel (§3.2);<br>• keamanan `is_member`/`is_owner` didokumentasikan, termasuk analisis RLS recursion (§3.3);<br>• K20 dikoreksi: setiap operasi memakai JWT pengguna yang sedang login (§3.5);<br>• model identitas perangkat ditambahkan (§4.5.1);<br>• K3 diperkuat dengan constraint database (§4.2);<br>• audit akhir konsistensi (§15).<br>Rincian perubahan ada di §14.3 |
| Basis repository | Branch `feat/cloud-sync-phase-1`, HEAD `59862fe` (M2). Revisi 1–8 disusun di atas commit `27082ab` (main); revisi 8 di-commit sebagai `dbf8516`. Revisi 9 dan finalisasinya belum di-commit |
| Target | Supabase staging `jurnal-kaiara-staging` (`qndvbiwooqaqbsfixrqi`), PostgreSQL 17.12 |
| Migration yang sudah ada | Riwayat staging (`list_migrations`, 6 Desember 2026) sama persis dengan `supabase/migrations/`, 3 entri berurutan:<br>• `20261206091344_security_baseline.sql` (A3): schema `internal`, revoke global `EXECUTE` dari `PUBLIC`, revoke `rls_auto_enable()`; verifikasi `supabase/verification/20261206084847_security_baseline.sql`;<br>• `20261206122403_family_core.sql` (M1, berdasarkan revisi 8): tabel inti keluarga, `is_member`/`is_owner`, `lock_family`, `next_seq`; verifikasi `supabase/verification/20261206122403_family_core.sql`;<br>• `20261206131020_family_invitations.sql` (M2, berdasarkan revisi 8): tabel undangan di `internal`; verifikasi `supabase/verification/20261206131020_family_invitations.sql`.<br>M3 dan seterusnya belum ada |
| Sifat dokumen | Desain saja. Tidak ada perubahan schema Supabase, migration, kode aplikasi, atau data. SQL di dokumen ini adalah **sketsa** untuk ditinjau, bukan migration. |

## 0. Sumber dan cara membaca dokumen ini

Dokumen ini disusun dari sumber berikut. Bila ringkasan tugas A4 berbeda dengan sumber yang lebih rinci, sumber yang lebih rinci diikuti dan perbedaannya dicatat di §12.

| Kode | Sumber | Isi yang dipakai |
|---|---|---|
| **RF-A** | Rancangan arsitektur final (percakapan, sebelum Phase 0; belum berupa file) | Skema awal, RPC, RLS, Storage, alur sinkronisasi, Dexie v4 |
| **RF-B** | Revisi keputusan final (backup v2/v3, retensi tombstone/audit, hak pengaturan, persetujuan pembersihan) | Tombstone tanpa isi, `restore` membawa data, `applied_mutations` tanpa isi, hak owner/member |
| **RF-C** | Rancangan final pengalihan owner dan pengosongan snapshot | `owner_epoch`, `owner_transfers`, `admin_recover_owner`, constraint satu owner, `actor_kind` |
| **P0V** | `docs/cloud-sync/PHASE-0-VERIFICATION.md` | Batas Free, D1–D8, Risiko A/B, Lampiran C (purge, D1–D6 hak akses). Sketsa purge C.3 usang sejak P0V revisi 3; acuan purge adalah §4.8 |
| **P0S** | `docs/cloud-sync/PHASE-0-STAGING-AUDIT.md` | Kondisi nyata staging, timeout 8 s, default privileges, undangan in-app |
| **A3** | `supabase/migrations/20261206091344_security_baseline.sql` | Lapisan D1/D2 sudah aktif di staging |
| **KODE** | `src/db/*`, `src/types/index.ts`, `src/lib/validation.ts`, `src/lib/id.ts`, `src/features/*/repo.ts` | Bentuk data Dexie yang harus dicerminkan server |

Penanda yang dipakai:

- **[DISETUJUI]**: berasal dari keputusan yang sudah disetujui (RF-A/B/C, D1–D8).
- **[USULAN]**: rincian baru dari dokumen ini yang tidak mengubah keputusan, tetapi tetap perlu ditinjau.
- **[PERLU KEPUTUSAN Kx]**: menyimpang dari, atau melengkapi, keputusan yang sudah ada. Daftar lengkapnya di §12.

---

## 1. Temuan audit repository yang memengaruhi desain

| # | Temuan (bukti) | Dampak ke desain |
|---|---|---|
| T1 | Dexie v3 punya 12 tabel data (`profile`, `growth`, `meals`, `recipes`, `health`, `vaccines`, `milestones`, `documents`, `sleep`, `stools`, `diapers`, `settings`) ditambah `media` (`src/db/schema.ts`). | `records.entity` memakai 11 nama tabel data ditambah `setting` (RF-A). Tabel `settings` lokal **tidak** disinkronkan utuh; hanya `sleepTargetHours` dan `sleepUseAgeRecommendation`. |
| T2 | ID record dibuat klien dengan `crypto.randomUUID()` (`src/lib/id.ts`). Validator menerima `^[A-Za-z0-9_-]{1,64}$` (`validation.ts:121`). Profil memakai ID tetap `'main'`. | `records.id text` dengan CHECK regex yang sama. Profil adalah singleton `id = 'main'`. |
| T3 | Penulisan data tersebar di luar `src/db/repo.ts`, antara lain `GrowthPage.tsx`, `DocDetail.tsx`, `features/sleep/repo.ts`, `features/diaper/repo.ts`, `backup.ts`. | Server tidak bergantung pada jalur penulisan klien; semua tetap divalidasi di `push_changes`. Pemindahan ke `mutate()` adalah pekerjaan Tahap 1 klien (RF-A §3), di luar A4. |
| T4 | `deleteRecord`/`saveRecord` menghapus Blob media lokal saat record dihapus atau lampiran dilepas oleh pengguna (`src/db/repo.ts`). | Ini tindakan pengguna, bukan penghapusan otomatis, jadi tidak bertentangan dengan "tidak ada penghapusan otomatis media lokal". Penerapan tombstone dari server **tidak** menyentuh `db.media` (RF-A §4b). Tombstone record **tidak** mengubah `media_objects`. |
| T5 | `validateMediaMeta` menerima `name` sampai **255** karakter dan `size` **≥ 0** (`validation.ts:401–402`). `prepareMedia` memotong nama menjadi 200 karakter. RF-A menulis `CHECK (char_length(name) <= 200)` dan `size > 0`. | Media dari backup lama bisa ditolak server. **[PERLU KEPUTUSAN K8]** |
| T6 | Invarian tidur di klien: hanya satu sesi aktif, dan sesi tidak boleh bertabrakan (`features/sleep/repo.ts`). | Server hanya menegakkan "satu sesi aktif" lewat unique index (RF-A). Larangan tabrakan antarsesi tidak ditegakkan di server. **[PERLU KEPUTUSAN K11]** |
| T7 | Batas teks klien: `TEXT_MAX = 2000`, `SHORT_MAX = 200`; resep `steps` ≤ 4000. | Dipakai oleh `internal.validate_record`, dengan fixture bersama klien–server (RF-A). |
| T8 | Staging: default privileges `postgres` di `public` memberi `anon`/`authenticated`/`service_role` hak **MAINTAIN, REFERENCES, TRIGGER, TRUNCATE** pada setiap tabel baru (V2b A3; P0S 7.3). | `TRUNCATE` tidak tunduk pada RLS. Setiap tabel baru wajib `REVOKE ALL` dari ketiga role sebelum grant yang dibutuhkan (§3.2, aturan G1). |
| T9 | Staging: `authenticated` punya `statement_timeout` 8 s, `anon` 3 s (P0S 7.6). | `push_changes` ≤ 200 mutasi / 1 MB, dan batch klien adaptif (P0S). |
| T10 | Event trigger `ensure_rls` hanya memaksa RLS pada schema yang di-*enforce*; log staging menunjukkan `supabase_migrations` dilewati (Tahap 3 A3). | Untuk tabel di `internal`, migration wajib `ENABLE ROW LEVEL SECURITY` secara eksplisit. Jangan bergantung pada `ensure_rls`. |
| T11 | Setelah A3, fungsi baru milik `postgres` tidak lagi bisa dieksekusi `PUBLIC`. | Setiap RPC publik wajib `GRANT EXECUTE ... TO authenticated` secara eksplisit (A3, konsekuensi D2). |

---

## 2. Diagram relasi tabel

```mermaid
erDiagram
    AUTH_USERS ||--o{ FAMILY_MEMBERS : "user_id"
    AUTH_USERS ||--o{ DEVICES : "user_id"
    FAMILIES ||--o{ FAMILY_MEMBERS : "family_id"
    FAMILIES ||--o{ FAMILY_INVITATIONS : "family_id"
    FAMILY_INVITATIONS ||--o{ INVITATION_ATTEMPTS : "invitation_id (opsional)"
    AUTH_USERS ||--o| INVITATION_USER_STATE : "user_id (tanpa FK)"
    FAMILIES ||--o{ OWNER_TRANSFERS : "family_id"
    FAMILIES ||--o{ DEVICES : "family_id"
    FAMILIES ||--|| FAMILY_SETTINGS : "family_id"
    FAMILIES ||--o{ RECORDS : "family_id"
    FAMILIES ||--o{ MEDIA_OBJECTS : "family_id"
    FAMILIES ||--o{ AUDIT_LOG : "family_id"
    FAMILIES ||--o{ APPLIED_MUTATIONS : "family_id"
    DEVICES ||--o{ APPLIED_MUTATIONS : "device_id (tanpa FK, AMD-1)"
    FAMILIES ||--o{ CLEANUP_BATCHES : "family_id"
    CLEANUP_BATCHES ||--o{ CLEANUP_ITEMS : "batch_id"
    DEVICES ||--o{ DEVICE_MEDIA_INVENTORY : "device_id"

    FAMILIES {
      uuid id PK
      text status "active | archived"
      bigint last_seq "penghitung seq"
      bigint owner_epoch
    }
    FAMILY_MEMBERS {
      uuid family_id PK
      uuid user_id PK
      text role "owner | member"
      timestamptz removed_at
      bigint seq
    }
    FAMILY_INVITATIONS {
      uuid id PK
      text code_hash UK
      text invited_email "NOT NULL, ternormalisasi"
      timestamptz expires_at
      smallint mismatch_count
      timestamptz cooldown_until
    }
    INVITATION_USER_STATE {
      uuid user_id PK
      smallint fail_count
      timestamptz cooldown_until
    }
    OWNER_TRANSFERS {
      uuid id PK
      uuid from_user
      uuid to_user
      bigint owner_epoch
      text status
    }
    DEVICES {
      uuid id PK
      uuid family_id FK
      uuid user_id FK
      bigint applied_client_seq "watermark D8"
      bigint seq
    }
    RECORDS {
      uuid family_id PK
      text entity PK
      text id PK
      jsonb data "NULL = tombstone"
      bigint version
      bigint seq
    }
    MEDIA_OBJECTS {
      uuid family_id PK
      text media_id PK
      text upload_state
      int upload_gen
      text storage_path UK
      bigint version
      bigint seq
    }
    AUDIT_LOG {
      bigint id PK
      uuid family_id
      text op
      jsonb before
      jsonb after
      timestamptz snapshot_purged_at
    }
    APPLIED_MUTATIONS {
      uuid family_id PK
      uuid mutation_id PK
      uuid device_id
      bigint client_seq
      smallint status
    }
```

Tabel `CLEANUP_*` dan `DEVICE_MEDIA_INVENTORY` ditampilkan hanya untuk menunjukkan relasinya. Keduanya **di luar cakupan A4.2** (§11).

**Lokasi schema [USULAN, K4/K5]:**

| Schema | Tabel | Alasan |
|---|---|---|
| `public` (terekspos Data API, akses dibatasi RLS dan grant) | `families`, `family_members`, `devices`, `family_settings`, `owner_transfers`, `records`, `media_objects` | Dibaca langsung oleh klien (`SELECT` dengan RLS `is_member`) dan menjadi sumber `pull_changes` |
| `public`, tanpa grant apa pun ke klien | `audit_log` | Lampiran C merujuk `public.audit_log`. Pembacaan lewat RPC (K5) |
| `internal` (tanpa `USAGE` untuk klien, lapisan D1) | `family_invitations`, `invitation_attempts`, `invitation_user_state`, `applied_mutations`, `maintenance_runs` (nanti) | Tidak pernah dibaca klien secara langsung. Di `internal`, objek ini tidak bisa dirujuk walaupun grant terlewat |

---

## 3. Prinsip keamanan yang berlaku untuk semua tabel

### 3.1 Prinsip yang sudah disetujui

1. **Semua penulisan lewat RPC** `SECURITY DEFINER`, `SET search_path = ''`, dengan nama objek ditulis lengkap. Tidak ada policy `INSERT`/`UPDATE`/`DELETE` untuk klien di tabel mana pun. [DISETUJUI RF-A]
2. **RLS aktif di setiap tabel**, termasuk tabel di `internal`. Tanpa policy berarti semua ditolak. [DISETUJUI]
3. Peran tidak disimpan di JWT. `is_member`/`is_owner` selalu membaca `family_members` saat itu juga. [DISETUJUI RF-C]
4. Keluarga `archived`: data masih bisa dibaca, semua RPC penulisan menolak (`family_archived`). [DISETUJUI RF-A]
5. `service_role` tidak pernah ada di frontend. Ia hanya dipakai Edge Function (Storage `remove()`), dan tetap ditolak oleh lapisan D1–D3. [DISETUJUI]

### 3.2 Aturan grant untuk setiap objek baru [K9 DISETUJUI dengan syarat; wajib karena T8/T11]

**Prinsip: RLS tidak menggantikan privilege SQL.** Keduanya lapisan terpisah, dan keduanya wajib:

| Lapisan | Yang diatur | Yang tidak diatur |
|---|---|---|
| **Privilege SQL** (`GRANT`/`REVOKE`) | Boleh tidaknya sebuah role menjalankan perintah pada tabel: `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `TRIGGER`, `REFERENCES`, `MAINTAIN` | Baris mana yang terlihat |
| **RLS** (policy) | Baris mana yang terlihat atau boleh diubah, untuk perintah yang privilege-nya ada | `TRUNCATE` (tidak tunduk pada RLS), `REFERENCES`, `TRIGGER`, `MAINTAIN`; role ber-`BYPASSRLS`; pemilik tabel tanpa `FORCE` |

Privilege yang tidak diberikan tidak bisa diperbaiki oleh policy. Sebaliknya, privilege yang terlanjur diberikan (misalnya `TRUNCATE` dari default privileges staging, T8) tidak bisa dibatasi oleh policy. Karena itu templat di bawah selalu dimulai dengan `REVOKE ALL`.

**Templat wajib untuk setiap tabel baru (sketsa, bukan migration):**

```sql
-- (1) Cabut SEMUA privilege bawaan, termasuk TRUNCATE/TRIGGER/REFERENCES/MAINTAIN dari default privileges
revoke all on table <schema>.<tabel> from public, anon, authenticated, service_role;
-- (2) RLS diaktifkan eksplisit (jangan bergantung pada event trigger ensure_rls, T10)
alter table <schema>.<tabel> enable row level security;
-- (3) HANYA untuk tabel yang dibaca langsung lewat Data API (§5): SELECT saja, kolom penuh
grant select on table public.<tabel> to authenticated;
-- (4) Policy SELECT berbasis keanggotaan, hanya untuk role authenticated
create policy <tabel>_select_member on public.<tabel>
  for select to authenticated
  using (public.is_member(family_id));      -- families: is_member(id)
-- (5) TIDAK ADA policy INSERT/UPDATE/DELETE dan TIDAK ADA grant tulis untuk klien
-- (6) Kolom identity/sequence (mis. audit_log.id): revoke all on sequence ... from public, anon, authenticated, service_role
```

| Aturan | Isi |
|---|---|
| **G1** | Templat di atas berlaku untuk **setiap** tabel baru, di `public` maupun `internal`. Langkah (1) dan (2) selalu ada. Langkah (3) dan (4) hanya untuk tabel bertanda "baca langsung" di §5. **Tidak ada grant apa pun untuk `anon`.** `service_role` tidak mendapat grant tabel (§3.5). Tes katalog setelah setiap migration memastikan, untuk `anon`, `authenticated`, dan `service_role`: tidak ada `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE`, `TRIGGER`, `REFERENCES`, atau `MAINTAIN` di tabel mana pun; `SELECT` hanya ada pada tabel di daftar §5; `relrowsecurity = true` di semua tabel |
| **G2** | Setiap fungsi RPC publik: `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, service_role;` lalu `GRANT EXECUTE ... TO authenticated`. Pencabutan dari `PUBLIC` sudah default berkat A3, tetapi tetap ditulis eksplisit (D3). |
| **G3** | Setiap objek di `internal`: `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role` (D3). Pemilik `postgres` (D4). |
| **G4** | Fungsi `SECURITY DEFINER` yang dapat dieksekusi klien hanya yang ada di allowlist §3.4. Tes katalog V5a (format A3) diperluas untuk memeriksanya. |
| **G5** | Setiap migration disertai file `supabase/verification/<versi>_<nama>.sql` (SELECT saja), mengikuti pola A3. |
| **G6** | Tidak ada tabel yang dimasukkan ke publikasi `supabase_realtime` di A4 (K14). |

### 3.3 Fungsi bantu RLS [DISETUJUI RF-A/RF-B; lokasi USULAN K12]

```sql
-- SKETSA
create function public.is_member(fid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members m
                 where m.family_id = fid and m.user_id = (select auth.uid())
                   and m.removed_at is null);
$$;
-- public.is_owner(fid): sama, ditambah m.role = 'owner'
```

**Ketentuan keamanan [K12 DISETUJUI dengan syarat]:**

| Syarat | Ketentuan |
|---|---|
| **Identitas pengguna** | Selalu dari `auth.uid()`, yang dibaca dari klaim JWT sesi saat ini. Fungsi **tidak menerima parameter user**. Untuk `anon`, `auth.uid()` bernilai `NULL`, sehingga hasilnya selalu `false`. |
| **Parameter klien bukan bukti otorisasi** | `fid` hanya menyatakan keluarga mana yang ditanyakan. Hasilnya `true` hanya bila *pemilik sesi* adalah anggota aktif `fid`. Mengirim `fid` keluarga lain menghasilkan `false`, bukan akses. Tidak ada RPC yang menerima `user_id`, `role`, atau `is_owner` dari klien sebagai dasar keputusan. |
| **`search_path` dikunci** | `SET search_path = ''` pada definisi fungsi. Semua objek ditulis lengkap: `public.family_members`, `auth.uid()`, `pg_catalog.*`. |
| **Sifat fungsi** | `LANGUAGE sql`, `STABLE`, `SECURITY DEFINER`, pemilik `postgres`. Tanpa efek samping dan tanpa SQL dinamis. `auth.uid()` dibungkus `(select auth.uid())` agar dievaluasi sekali per query. |
| **Privilege EXECUTE** | `REVOKE ALL ON FUNCTION public.is_member(uuid), public.is_owner(uuid) FROM PUBLIC, anon, service_role;` lalu `GRANT EXECUTE ... TO authenticated;`. `authenticated` butuh EXECUTE karena policy RLS dievaluasi dengan role pemanggil. Ini satu-satunya grant pada kedua fungsi. |
| **Paparan lewat `/rest/v1/rpc/is_member`** | Diterima. Pemanggil hanya mengetahui keanggotaannya sendiri, yang memang sudah bisa ia ketahui dari `family_members`. Kedua fungsi masuk allowlist G4. |
| **Lokasi** | Di `public`, karena evaluasi policy RLS membutuhkan `USAGE` pada schema fungsi, sedangkan `internal` sengaja tanpa `USAGE` (D1). |

**Analisis RLS recursion:**
- Policy `SELECT` pada `family_members` memanggil `is_member`, dan `is_member` membaca `family_members`. Jika `is_member` dibuat `SECURITY INVOKER`, pembacaan di dalamnya akan dievaluasi lagi oleh policy yang sama. Hasilnya rekursi tak berujung (`infinite recursion detected in policy`).
- Desain ini mencegahnya lewat dua fakta:
  1. `is_member` adalah `SECURITY DEFINER` milik `postgres`, sehingga query di dalamnya berjalan sebagai `postgres`;
  2. `postgres` adalah pemilik tabel dan punya `rolbypassrls = true` (fakta staging, P0S 2.3), sehingga policy tidak dievaluasi untuk query itu.
- **Aturan:** tabel yang dibaca oleh fungsi bantu RLS tidak boleh diberi `FORCE ROW LEVEL SECURITY`, dan fungsi bantu tidak boleh diubah menjadi `SECURITY INVOKER`.
- Tes M1 memastikannya: sebagai `authenticated`, `select * from public.family_members` harus berhasil tanpa error recursion dan hanya mengembalikan baris keluarga pemanggil.
- Policy di tabel lain hanya memanggil `is_member`. Tidak ada policy yang membaca tabel lain secara langsung lewat subquery, sehingga tidak ada rantai policy → tabel → policy.

**Di dalam RPC:** RPC `SECURITY DEFINER` tetap membaca `auth.uid()` milik pemanggil asli, karena nilainya berasal dari klaim JWT di setting sesi, bukan dari `current_user`. Pemeriksaan `is_member`/`is_owner` di dalam RPC karena itu tetap berlaku untuk pengguna yang sedang login.

### 3.4 Allowlist fungsi `SECURITY DEFINER` yang dapat dieksekusi `authenticated`

| Kelompok | Fungsi |
|---|---|
| Bantu RLS | `is_member`, `is_owner` |
| Keluarga | `create_family`, `create_invitation`, `list_invitations`, `revoke_invitation`, `accept_invitation`, `remove_member`, `leave_family`, `update_member_display_name` |
| Perangkat | `register_device`, `retire_device` |
| Pengalihan owner | `request_owner_transfer`, `cancel_owner_transfer`, `decline_owner_transfer`, `accept_owner_transfer` |
| Sinkronisasi | `push_changes`, `pull_changes`, `get_deleted_snapshot`, `list_audit` (K5) |
| Pengaturan | `update_family_settings` |
| Arsip keluarga (migration penggantian keluarga, bukan A4.2) | `archive_family` |
| Media (migration terpisah) | `register_media`, `begin_media_upload`, `confirm_media_upload`, `mark_media_not_uploadable`, `storage_usage` |

Fungsi implementasi di `internal` tidak bisa dipanggil klien (lihat juga §3.5): `internal.validate_record`, `internal.next_seq`, `internal.write_audit`, `internal.lock_family`, serta trigger function. RPC publik boleh memanggil fungsi `internal` ini. Batasan D5 hanya melarang RPC publik memanggil objek pengosongan snapshot dan pemulihan admin, dan aturan itu tetap dipegang.

### 3.5 Konteks JWT, otorisasi, dan Edge Function [K20 — dikoreksi pada revisi 1]

**Koreksi.** Rumusan K20 di versi awal ("Edge Function memanggil RPC dengan JWT owner") bisa terbaca seolah JWT owner dipakai mewakili semua anggota. Itu salah dan dicabut. Rumusan yang berlaku:

1. **Setiap operasi memakai JWT pengguna yang sedang login di perangkat itu.** Klien memanggil RPC dengan sesi Supabase Auth miliknya sendiri (Ayah dengan JWT Ayah, Ibu dengan JWT Ibu). Ini berlaku untuk semua operasi jurnal (`push_changes`, `pull_changes`, `get_deleted_snapshot`), keanggotaan, perangkat, dan media. Operasi jurnal **tidak pernah** lewat Edge Function.
2. **RPC menentukan identitas dan peran dari sesi, bukan dari parameter.** `auth.uid()` memberi identitas. `is_member(family_id)` dan `is_owner(family_id)` dibaca saat itu juga dari `family_members`. `family_id` di parameter hanya target yang divalidasi (§3.3).
3. **Operasi khusus owner diperiksa di server.** Pemeriksaannya `is_owner(family_id)` di dalam RPC, untuk:
   - `update_family_settings`;
   - RPC undangan;
   - `remove_member`;
   - pensiun perangkat anggota lain;
   - permintaan dan pembatalan pengalihan;
   - persetujuan pembersihan.

   UI yang menyembunyikan tombol hanya kenyamanan, bukan kontrol akses.
4. **Edge Function tidak boleh memakai JWT owner untuk mewakili anggota lain**, tidak boleh menyimpan JWT siapa pun, dan tidak boleh memakai satu identitas tetap untuk banyak pengguna.
5. **Edge Function pembersihan media** (`cloud-media-cleanup`, M10) hanya dipanggil oleh owner yang sedang login:
   - Fungsi meneruskan header `Authorization` pemanggil (JWT owner itu sendiri) ke client `supabase-js` untuk semua pembacaan dan penulisan database lewat RPC. Akibatnya RPC melihat `auth.uid()` = owner pemanggil, dan RLS serta pemeriksaan `is_owner` tetap berlaku.
   - Bila pemanggil bukan owner aktif saat itu, RPC menolak dan Edge Function berhenti sebelum menyentuh Storage.
6. **`service_role` hanya untuk operasi Storage administratif** yang memang tidak tersedia bagi klien, yaitu `storage.from('family-media').remove([...])` dalam pembersihan yang sudah disetujui. `service_role`:
   - tidak mendapat grant tabel atau EXECUTE pada RPC `public` mana pun (G1/G2), dan tidak punya `USAGE` pada `internal` (D1);
   - **tidak dipakai untuk membaca atau menulis tabel jurnal**, dan tidak dipakai untuk melewati RLS pada operasi apa pun. Walaupun `service_role` ber-`BYPASSRLS`, tanpa grant tabel ia tetap ditolak di lapisan privilege SQL (§3.2);
   - hanya ada sebagai secret Edge Function, tidak pernah di frontend, repository, atau workflow Pages.
7. **Tidak ada RPC yang menerima identitas pengganti** (`acting_user`, `as_owner`, atau semacamnya).

---

## 4. Data dictionary

Konvensi: semua waktu `timestamptz` diisi server (`now()`), **kecuali** field di dalam `records.data`, yang tetap berasal dari perangkat seperti sekarang. ID pengguna (`*_by`, `user_id`) selalu diambil dari `auth.uid()` di dalam RPC, tidak pernah dari parameter klien.

### 4.1 `public.families`

**Tujuan:** satu baris per keluarga, sekaligus penghitung `seq` dan `owner_epoch`. [DISETUJUI RF-A/RF-C]

| Kolom | Tipe | Null | Default / CHECK | Keterangan |
|---|---|---|---|---|
| `id` | `uuid` | tidak | `gen_random_uuid()` | PK |
| `name` | `text` | tidak | `char_length between 1 and 80` | Nama keluarga |
| `status` | `text` | tidak | `'active'`, `in ('active','archived')` | |
| `archived_at` | `timestamptz` | ya | CHECK `(status = 'archived') = (archived_at is not null)` | |
| `replaced_by` | `uuid` | ya | FK → `families(id)` | Prosedur penggantian keluarga (RF-A §5) |
| `last_seq` | `bigint` | tidak | `0`, `>= 0` | Seq terakhir yang sudah dialokasikan |
| `owner_epoch` | `bigint` | tidak | `1`, `>= 1` | Naik setiap owner berganti (RF-C) |
| `created_by` | `uuid` | tidak | FK → `auth.users(id)` (K19) | |
| `created_at` | `timestamptz` | tidak | `now()` | |

- **Index:** PK saja.
- **Relasi:** induk dari semua tabel lain.
- **RLS:** `SELECT using (public.is_member(id))`. Tanpa policy tulis.
- **Grant:** `SELECT` untuk `authenticated` (G1).
- **Akses:** dibaca langsung, ditulis lewat `create_family`, `archive_family` (nanti), dan RPC yang mengalokasikan seq.

### 4.2 `public.family_members`

**Tujuan:** keanggotaan dan peran. Hanya dibuat lewat `create_family` (owner) atau `accept_invitation` (member). [DISETUJUI]

| Kolom | Tipe | Null | Default / CHECK | Keterangan |
|---|---|---|---|---|
| `family_id` | `uuid` | tidak | FK → `families(id)` | PK (1) |
| `user_id` | `uuid` | tidak | FK → `auth.users(id)` (K19) | PK (2) |
| `role` | `text` | tidak | `in ('owner','member')` | |
| `display_name` | `text` | tidak | `char_length between 1 and 40` | "Ayah", "Ibu" |
| `joined_at` | `timestamptz` | tidak | `now()` | |
| `removed_at` | `timestamptz` | ya | | Diisi saat dikeluarkan atau keluar sendiri |
| `removed_by` | `uuid` | ya | | [USULAN] |
| `seq` | `bigint` | tidak | | Dibawa `pull_changes` (RF-A) |
| `updated_at` | `timestamptz` | tidak | `now()` | [USULAN] |

- **Constraint:**
  - PK `(family_id, user_id)`. Anggota yang dikeluarkan lalu diundang lagi akan **mengaktifkan ulang baris yang sama** (`removed_at = null`), bukan menambah baris baru. [USULAN]
  - CHECK `not (role = 'owner' and removed_at is not null)`: owner tidak bisa berstatus dikeluarkan. [USULAN]
  - **Unique partial index** `one_active_owner on (family_id) where role = 'owner' and removed_at is null`. [DISETUJUI RF-C]
  - **Constraint trigger** `DEFERRABLE INITIALLY DEFERRED` (fungsi di `internal`): saat COMMIT, setiap keluarga `active` yang tersentuh transaksi harus punya **tepat satu** owner aktif. [DISETUJUI RF-C]
  - Pembagian tugas ketiga lapisan:
    - unique index menolak owner **kedua** seketika;
    - constraint trigger menolak keluarga **tanpa** owner saat COMMIT;
    - CHECK menolak owner yang berstatus dikeluarkan.
  - Karena unique index langsung berlaku, setiap perubahan owner (pengalihan, pemulihan admin) wajib **menurunkan owner lama lebih dulu**, baru menaikkan owner baru dalam transaksi yang sama.
  - Constraint trigger menguji baris keluarga yang tersentuh. Pembacaan dan penguncian `family_members` dilakukan di bawah `lock_family`, jadi dua transaksi tidak bisa sama-sama lolos untuk keluarga yang sama.
- **Satu keluarga aktif per user (K3) [revisi 1: diperkuat di database]:**
  - Kolom tambahan `family_archived boolean not null default false`. Kolom ini salinan dari `families.status = 'archived'`, dan diubah hanya oleh `archive_family` dalam transaksi yang sama dengan perubahan status keluarga.
  - **Unique partial index** `one_active_family_per_user on (user_id) where removed_at is null and not family_archived`.
  - *Alasan:* versi awal menegakkan K3 hanya di dalam RPC. Dua `accept_invitation`/`create_family` yang berjalan bersamaan untuk user yang sama di dua keluarga berbeda memegang advisory lock keluarga yang berbeda, sehingga keduanya bisa lolos pemeriksaan (race). Index ini membuat database sendiri yang menolak keanggotaan aktif kedua. Keputusan K3 tidak berubah; yang berubah hanya cara penegakannya.
  - Keanggotaan di keluarga `archived` tidak dihitung, sehingga prosedur penggantian keluarga (RF-A §5) tetap bisa berjalan.
- **Index:**
  - `one_active_family_per_user` (di atas), sekaligus untuk "keluarga saya";
  - `(family_id, seq)`.
- **RLS:** `SELECT using (public.is_member(family_id))`. Anggota yang sudah dikeluarkan tidak bisa membaca apa pun dari keluarga itu.
- **Grant:** `SELECT` untuk `authenticated`.
- **Akses:** baca langsung; tulis hanya lewat RPC.

#### 4.2.1 Jalur perubahan keanggotaan dan invariant K3 [Q2, final]

Kolom `family_members.family_archived` dan index `one_active_family_per_user` disetujui. Semua jalur yang mengubah keanggotaan:

| Jalur | Perubahan pada `family_members` | Penjaga invariant |
|---|---|---|
| `create_family` | INSERT owner, `family_archived = false` | Index unik menolak bila pemanggil sudah aktif di keluarga lain → `already_in_family` |
| `accept_invitation` | INSERT member, atau aktifkan ulang baris lama (`removed_at = null`) | Sama. Upaya paralel ke dua keluarga: satu berhasil, satu ditolak index |
| `remove_member` | `removed_at` diisi | Mengurangi keanggotaan aktif; tidak bisa melanggar K3 |
| `leave_family` | `removed_at` diisi | Sama |
| Pengalihan owner, `admin_recover_owner` | Hanya `role`. `removed_at` hanya bila `remove_old = true` | Tidak menambah keanggotaan aktif |
| `archive_family` (migration penggantian keluarga) | `family_archived = true` untuk semua anggota, bersama `families.status = 'archived'` | Satu-satunya jalur yang mengubah `family_archived`. Arsip bersifat final; tidak ada jalur kembali ke `active` |

**Jaminan transaksional dan anti-manipulasi:**
- Klien tidak punya privilege `INSERT`/`UPDATE`/`DELETE` pada `family_members` (§3.2), jadi `family_archived` dan `removed_at` tidak bisa diubah klien.
- RPC tidak menerima `family_archived`, `role`, atau `user_id` target dari klien sebagai nilai yang ditulis, kecuali `user_id` target untuk `remove_member`/`request_owner_transfer`, yang diperiksa sebagai anggota aktif keluarga yang sama.
- **Constraint trigger konsistensi** `DEFERRABLE INITIALLY DEFERRED` (fungsi di `internal`). Saat COMMIT, untuk setiap baris `family_members` yang tersentuh, `family_archived` harus sama dengan `(families.status = 'archived')`. Trigger yang sama di `families` (`AFTER UPDATE OF status`) menguji semua anggota keluarga itu. Dengan begitu, perubahan manual sebagai `postgres` yang membuat salinan tidak sinkron juga dibatalkan.
- Index unik berlaku seketika, sehingga race antar-keluarga tertutup tanpa bergantung pada advisory lock. Pelanggaran index di dalam RPC ditangkap dan dipetakan ke `already_in_family`, tanpa perubahan lain.
- Tes M1:
  - `INSERT` atau `UPDATE` langsung sebagai `authenticated` ditolak privilege;
  - keanggotaan aktif kedua ditolak index;
  - `family_archived` yang tidak sinkron dengan status keluarga ditolak saat COMMIT.

### 4.3 `internal.family_invitations` [nama dan lokasi: K1, K4; pengikatan email: K2]

**Tujuan:** undangan sekali pakai di dalam aplikasi, tanpa Admin API dan tanpa service role (P0S §4, A1). Kode dibagikan owner secara langsung, misalnya lewat pesan pribadi. Server tidak mengirim email undangan.

| Kolom | Tipe | Null | Default / CHECK | Keterangan |
|---|---|---|---|---|
| `id` | `uuid` | tidak | `gen_random_uuid()` | PK |
| `family_id` | `uuid` | tidak | FK → `public.families(id)` | |
| `code_hash` | `text` | tidak | `~ '^[0-9a-f]{64}$'`, UNIQUE | `sha256` dari kode. Kode asli hanya dikembalikan sekali |
| `invited_email` | `text` | **tidak** (K2, revisi 3) | CHECK `invited_email = lower(btrim(invited_email))`, `char_length between 3 and 254`, `invited_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'` | Alamat penerima, disimpan dalam bentuk ternormalisasi (§4.3.3) |
| `role` | `text` | tidak | `'member'`, `in ('member')` | Owner tidak bisa diundang |
| `created_by` | `uuid` | tidak | | Harus owner saat dibuat |
| `created_at` | `timestamptz` | tidak | `now()` | |
| `expires_at` | `timestamptz` | tidak | CHECK `expires_at > created_at` | TTL default **[K15]** |
| `accepted_by` / `accepted_at` | `uuid` / `timestamptz` | ya | | |
| `revoked_by` / `revoked_at` | `uuid` / `timestamptz` | ya | | Hanya owner (`revoke_invitation`). Tidak pernah diisi otomatis (Q4-A) |
| `mismatch_count` | `smallint` | tidak | `0`, `between 0 and 5` | Jumlah `email_mismatch` di jendela berjalan (§4.3.1) |
| `mismatch_window_start` | `timestamptz` | ya | | Waktu `email_mismatch` pertama di jendela berjalan |
| `cooldown_until` | `timestamptz` | ya | | Akhir cooldown per undangan. Undangan tetap aktif |

- **Constraint:** CHECK paling banyak satu dari `accepted_at` dan `revoked_at` yang terisi.
- **Index:**
  - UNIQUE `code_hash`;
  - `(family_id) where accepted_at is null and revoked_at is null`.
- **RLS:** aktif, **tanpa policy**. Tanpa grant (G3). Owner melihat metadata (tanpa hash) lewat `list_invitations`.
- **Akses:** hanya lewat RPC.
- **Index tambahan:** `(family_id, invited_email) where accepted_at is null and revoked_at is null`. Index ini **tidak** UNIQUE, karena kedaluwarsa bergantung pada `now()` dan tidak bisa dimasukkan ke predikat index. Larangan dua undangan aktif ke email yang sama ditegakkan oleh `create_invitation` di bawah `lock_family` (§4.3.3).
- **Kode:** dibuat server dari dua `gen_random_uuid()` (≥ 244 bit acak, bawaan PG 13+, tanpa ekstensi), lalu di-encode base32 tanpa karakter ambigu. Hash memakai fungsi bawaan `sha256(bytea)` (PG 11+). [USULAN]

#### 4.3.1 Rate limit, cooldown, dan audit percobaan [Q4-A final; definisi diperjelas di revisi 3]

Undangan **tidak** dicabut otomatis karena percobaan yang gagal. Pencabutan hanya oleh owner atau karena masa berlaku habis (Q4-A). Percobaan dikendalikan oleh tiga mekanisme yang **terpisah**:

| Mekanisme | Kunci | Kapan diperiksa | Data |
|---|---|---|---|
| **A. Rate limit per user** | `user_id` | **Sebelum** pencarian kode | `internal.invitation_attempts` (jendela geser) |
| **B. Cooldown per user** | `user_id` | **Sebelum** pencarian kode | `internal.invitation_user_state` |
| **C. Cooldown per undangan** | `invitation_id` | **Setelah** kode dipetakan ke `invitation_id` | Kolom `mismatch_*`/`cooldown_until` di `family_invitations` |

**Tabel `internal.invitation_attempts`** (log percobaan):

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | `bigint generated always as identity` | PK |
| `user_id` | `uuid` not null | `auth.uid()` pemanggil. Tanpa FK (log keamanan) |
| `invitation_id` | `uuid` null | Terisi hanya bila kode cocok dengan undangan |
| `attempted_at` | `timestamptz` not null default `now()` | |
| `result` | `text` not null | `in ('accepted','invalid_code','email_mismatch','email_unverified','expired','revoked','used','family_archived','already_member','already_in_family','rate_limited','cooldown')` |
| `counted` | `boolean` not null | `true` bila dihitung untuk rate limit A |

- **Index:** `(user_id, attempted_at desc) where counted` dan `(invitation_id, attempted_at desc) where invitation_id is not null`.
- Tidak menyimpan kode undangan atau email.

**Tabel `internal.invitation_user_state`** (status cooldown per user):

| Kolom | Tipe | Keterangan |
|---|---|---|
| `user_id` | `uuid` PK | |
| `fail_count` | `smallint` not null default 0, `between 0 and 5` | Kegagalan berturut-turut di jendela berjalan |
| `fail_window_start` | `timestamptz` null | Waktu kegagalan pertama di jendela berjalan |
| `cooldown_until` | `timestamptz` null | Akhir cooldown per user |
| `suppressed_count` | `int` not null default 0 | Penolakan `rate_limited`/`cooldown` yang tidak ditulis ke log (lihat di bawah) |
| `updated_at` | `timestamptz` not null | |

Kedua tabel ada di `internal`, RLS aktif tanpa policy, tanpa grant (G1/G3).

**Definisi (konstanta di fungsi, dapat diubah hanya lewat migration):**

| Parameter | A. Rate limit per user | B. Cooldown per user | C. Cooldown per undangan |
|---|---|---|---|
| Yang dihitung | Setiap percobaan yang **mencapai** pencarian kode (`counted = true`). Penolakan `rate_limited`/`cooldown` tidak dihitung | Kegagalan "menebak": `invalid_code`, `email_mismatch`, `expired`, `revoked`, `used` | Hanya `email_mismatch` pada undangan itu, dari user mana pun |
| Tidak dihitung | `rate_limited`, `cooldown` | `accepted`, `email_unverified`, `family_archived`, `already_member`, `already_in_family`, `rate_limited`, `cooldown` | Semua hasil lain |
| Batas | **10** dalam **60 menit** (jendela geser) | **5** kegagalan dalam jendela **30 menit** sejak kegagalan pertama | **5** mismatch dalam jendela **30 menit** sejak mismatch pertama |
| Kapan mulai | Saat percobaan ke-11 dalam jendela | **Saat kegagalan ke-5 ter-commit**: `cooldown_until = attempted_at kegagalan ke-5 + 15 menit` | **Saat mismatch ke-5 ter-commit**: `cooldown_until = attempted_at mismatch ke-5 + 15 menit` |
| Lama | Sampai percobaan tertua di jendela berumur 60 menit | **15 menit** | **15 menit** |
| `retry_after` | `ceil(extract(epoch from (min(attempted_at) dalam jendela + 60 menit − now())))` detik | `ceil(epoch(cooldown_until − now()))` detik | `ceil(epoch(cooldown_until − now()))` detik |
| Reset | Otomatis karena jendela bergeser | `fail_count = 0`, `fail_window_start = null` bila (1) penerimaan **berhasil**, (2) jendela 30 menit habis sebelum mencapai 5 (kegagalan berikutnya memulai jendela baru), atau (3) cooldown selesai (kegagalan pertama setelah `cooldown_until` memulai jendela baru) | Sama dengan B. Penerimaan yang berhasil membuat undangan berstatus `used`, sehingga tidak ada percobaan lagi |
| Penolakan selama aktif | Tidak memperpanjang batas | Tidak memperpanjang cooldown | Tidak memperpanjang cooldown |

**Catatan tambahan:**
- Percobaan ke-5 yang memicu cooldown tetap mengembalikan hasilnya sendiri (misalnya `invite_invalid`), ditambah `cooldown_until`/`retry_after`, supaya klien bisa menampilkan waktu tunggu.
- **Audit percobaan:**
  - Setiap percobaan yang mencapai pencarian kode ditulis ke `invitation_attempts`.
  - Bila undangan ditemukan tetapi penerimaan gagal, juga ditulis ke `audit_log` sebagai `invite_accept_failed`, dengan `note` berisi kode alasan.
  - Penolakan `rate_limited`/`cooldown` ditulis **paling banyak satu baris per periode penolakan**. Penolakan berikutnya di periode yang sama hanya menaikkan `suppressed_count`, supaya klien yang terus mengulang tidak membengkakkan tabel.
- **Retensi:** baris `invitation_attempts` yang lebih tua dari 90 hari, dan baris `invitation_user_state` tanpa aktivitas lebih dari 90 hari, dihapus job pemeliharaan M11. Ini log keamanan, bukan data keluarga.
- **Untuk owner:** `list_invitations` menampilkan ringkasan per undangan: jumlah `email_mismatch`, waktu terakhir, dan `cooldown_until`. Tanpa identitas pencoba.

#### 4.3.2 Urutan pemeriksaan dan serialisasi `accept_invitation` [revisi 3]

Semua kegagalan yang diperkirakan **mengembalikan kode hasil** dan tidak `RAISE EXCEPTION`, supaya catatan percobaan dan status cooldown ikut ter-commit. Hanya error tak terduga yang `RAISE` (bug, timeout, kegagalan koneksi). Error seperti itu me-rollback seluruh panggilan, termasuk catatan percobaan. Ini batas yang diterima, karena klien tidak bisa memicunya dengan sengaja lewat input biasa.

**Urutan lock (sama untuk semua RPC yang menyentuh undangan, untuk mencegah deadlock):**
1. baris `invitation_user_state` milik pemanggil;
2. `lock_family(family_id)`;
3. baris `family_invitations`;
4. baris keluarga lain.

`create_invitation` dan `revoke_invitation` tidak menyentuh langkah 1, dan memakai urutan 2 → 3.

| Langkah | Tindakan | Hasil bila gagal (dikembalikan, bukan RAISE) |
|---|---|---|
| 0 | `uid := auth.uid()`. Bila null, kembalikan tanpa menulis apa pun | `not_authenticated` |
| 1 | **Serialisasi per user:** `insert into internal.invitation_user_state(user_id) values (uid) on conflict do nothing`, lalu `select ... for update`. Semua percobaan user yang sama sekarang berurutan. Percobaan user lain tidak terhalang | — |
| 2 | **Cooldown per user (B):** `cooldown_until > now()` | `cooldown` + `retry_after` (dicatat sekali per periode) |
| 3 | **Rate limit per user (A):** hitung `invitation_attempts where user_id = uid and counted and attempted_at > now() − 60 menit`. Penghitungan ini aman dari race karena langkah 1 | `rate_limited` + `retry_after` (dicatat sekali per periode) |
| 4 | Normalisasi kode, lalu cari `family_invitations` lewat `code_hash` **tanpa lock**, hanya untuk mendapatkan `invitation_id` dan `family_id` | Tidak ditemukan → catat `invalid_code` (counted, B+1) → `invite_invalid` |
| 5 | `lock_family(family_id)`, lalu baca ulang baris undangan dengan `select ... for update`. Semua percobaan pada undangan yang sama sekarang berurutan, dari user mana pun | — |
| 6 | **Cooldown per undangan (C):** `cooldown_until > now()` | `cooldown` + `retry_after`. Tidak dihitung untuk B |
| 7 | Status undangan: `accepted_at` terisi → `used`; `revoked_at` terisi → `revoked`; `expires_at <= now()` → `expired` | Catat (counted, B+1) → `invite_invalid` |
| 8 | Keluarga `archived` | `family_archived` (counted, tidak B) → `invite_invalid` |
| 9 | **Email (K2):** baca email dan status verifikasi dari sesi Auth pemanggil (§4.3.3). Belum terverifikasi → `email_unverified`. Tidak cocok → `email_mismatch` (B+1, C+1, mungkin memulai cooldown) | `email_unverified` → pesan "verifikasi email"; `email_mismatch` → `invite_invalid` |
| 10 | Pemanggil sudah anggota aktif keluarga ini | `already_member` |
| 11 | **Tulis (dalam subtransaksi):** insert atau aktifkan ulang `family_members`, `register_device`, alokasi seq, isi `accepted_*`, audit `invite_accept` + `member_join`. Pelanggaran index `one_active_family_per_user` ditangkap dan dikembalikan sebagai `already_in_family` | `already_in_family` |
| 12 | Berhasil: catat `accepted` (counted), reset B (`fail_count = 0`, `fail_window_start = null`) | `{family_id, role: 'member', cursor: 0}` |

Setiap langkah yang menghasilkan kegagalan di undangan yang ditemukan (6–11) juga menulis `invite_accept_failed` ke `audit_log`.

**Mengapa percobaan konkuren tidak bisa melewati batas:**
- **A dan B:** semua percobaan user yang sama diserialkan oleh row lock langkah 1 sebelum penghitungan. Percobaan konkuren menunggu, lalu menghitung ulang dengan data yang sudah ter-commit. Dengan isolasi READ COMMITTED, query setelah lock dilepas melihat baris yang di-commit transaksi sebelumnya.
- **C:** semua percobaan pada undangan yang sama diserialkan oleh row lock langkah 5.
- **Multi-akun:** penyerang dengan banyak akun bisa melewati A dan B, tetapi tetap terbatas oleh C untuk undangan yang sama, dan oleh entropi kode ≥ 128 bit untuk menebak kode. Risiko DoS cooldown pada undangan yang sah dicatat di R17.

#### 4.3.3 Email undangan (K2) — normalisasi dan sumber email [revisi 3]

| Titik | Ketentuan |
|---|---|
| **Normalisasi** | `norm(e) = lower(btrim(e))`. Tidak ada normalisasi lain: titik dan `+tag` Gmail tidak dihapus, IDN/Unicode tidak dikonversi. Dua alamat dianggap sama hanya bila hasil `norm`-nya identik |
| **`create_invitation(family_id, invited_email, ttl)`** | Hanya owner (`is_owner`) dan keluarga `active`. `invited_email` **wajib** dan disimpan sebagai `norm(invited_email)`. Format divalidasi dengan CHECK yang sama dengan kolom; gagal → `invalid_email`. Bila sudah ada undangan aktif (belum diterima, belum dicabut, belum kedaluwarsa) untuk `(family_id, norm(email))` → `invite_exists` (diperiksa setelah `lock_family`, sehingga dua panggilan paralel tidak bisa sama-sama lolos); owner bisa mencabutnya dulu. Undangan yang sudah kedaluwarsa tidak menghalangi |
| **`accept_invitation`** | Email pembanding diambil dari **akun Auth milik sesi yang sedang login**: baris `auth.users` dengan `id = auth.uid()`. Kolom `email` dibandingkan dengan `norm()`, dan **wajib** `email_confirmed_at is not null`. Email dari parameter klien tidak pernah dipakai. Klaim `email` di JWT tidak dipakai sebagai sumber utama, karena bisa tertinggal bila email akun diubah sesudah token diterbitkan |
| **`list_invitations(family_id)`** | Hanya owner. Mengembalikan `invited_email` (ternormalisasi), `created_at`, `expires_at`, status (`active`/`accepted`/`revoked`/`expired`), `accepted_by` (`display_name` dari `family_members`), dan ringkasan percobaan (§4.3.1). **Tidak** mengembalikan `code_hash` atau kode |
| **Audit** | `invite_create`/`invite_revoke`/`invite_accept`/`invite_accept_failed`: `note` dan snapshot **tidak** memuat email maupun kode, sesuai §9 |
| **Hak baca `auth.users`** | RPC `SECURITY DEFINER` milik `postgres` membaca `auth.users`. Hak `postgres` atas `auth.users` di staging **NEEDS VERIFICATION** di A4.3, dengan query katalog read-only sebelum RPC dibuat. Bila tidak tersedia, implementasi berhenti dan alternatif diajukan untuk diputuskan. Tidak ada fallback ke email dari parameter klien |

### 4.4 `public.owner_transfers`

**Tujuan:** permintaan pengalihan owner dengan alur request → accept. [DISETUJUI RF-C]

| Kolom | Tipe | Null | Default / CHECK | Keterangan |
|---|---|---|---|---|
| `id` | `uuid` | tidak | `gen_random_uuid()` | PK |
| `family_id` | `uuid` | tidak | FK → `families(id)` | |
| `from_user` | `uuid` | tidak | | Owner saat permintaan dibuat |
| `to_user` | `uuid` | tidak | CHECK `from_user <> to_user` | |
| `owner_epoch` | `bigint` | tidak | | `families.owner_epoch` saat dibuat |
| `status` | `text` | tidak | `in ('pending','accepted','declined','cancelled','expired')` | Semua selain `pending` bersifat final |
| `cancel_reason` | `text` | ya | `in ('by_owner','member_removed','owner_changed','family_archived')` | |
| `created_at` | `timestamptz` | tidak | `now()` | |
| `expires_at` | `timestamptz` | tidak | TTL 1–168 jam, default 72 | |
| `decided_at` / `decided_by` | `timestamptz` / `uuid` | ya | | |
| `seq` | `bigint` | tidak | | [USULAN] agar perangkat lain melihat permintaan lewat pull |

- **Index:**
  - UNIQUE partial `one_pending_transfer on (family_id) where status = 'pending'`;
  - `(family_id, seq)`.
- **RLS:** `SELECT using (public.is_member(family_id))`. Tanpa policy tulis.
- **Grant:** `SELECT` untuk `authenticated`.

### 4.5 `public.devices`

**Tujuan:** perangkat terdaftar per pengguna per keluarga, sekaligus watermark idempotensi D8. [DISETUJUI RF-A, D8]

| Kolom | Tipe | Null | Default / CHECK | Keterangan |
|---|---|---|---|---|
| `id` | `uuid` | tidak | | PK, dibuat perangkat dan disimpan di `syncState.deviceId` |
| `family_id` | `uuid` | tidak | FK → `families(id)` | Tidak berubah. Keluarga baru berarti ID perangkat baru [USULAN] |
| `user_id` | `uuid` | tidak | FK → `auth.users(id)` (K19) | Tidak berubah |
| `label` | `text` | tidak | `char_length between 1 and 40` | "iPhone Ibu" |
| `platform` | `text` | ya | `char_length <= 40` | |
| `created_at` | `timestamptz` | tidak | `now()` | |
| `last_seen_at` | `timestamptz` | ya | | Diperbarui oleh push/pull, paling sering 1× per jam |
| `retired_at` / `retired_by` | `timestamptz` / `uuid` | ya | | Mutasi dari perangkat pensiun ditolak `device_retired` (RF-B §10) |
| `applied_client_seq` | `bigint` | tidak | `0`, `>= 0` | **Watermark D8**: `client_seq` tertinggi yang sudah diproses |
| `seq` | `bigint` | tidak | | |

- **Index:**
  - `(family_id, seq)`;
  - `(user_id, family_id)`.
- **RLS:** `SELECT using (public.is_member(family_id))`. Kolom `applied_client_seq` ikut terbaca; ini aman, karena isinya hanya angka urutan.
- **Grant:** `SELECT` untuk `authenticated`.
- **Akses:** ditulis lewat `register_device` dan `retire_device`. `push_changes` memperbarui `applied_client_seq` dan `last_seen_at`.

#### 4.5.1 Model identitas akun dan perangkat [revisi 1]

| Konsep | Arti | Sumber | Bukti otorisasi? |
|---|---|---|---|
| `user_id` | Identitas **akun** (Ayah, Ibu). Satu orang = satu akun Supabase Auth | `auth.uid()` dari JWT | **Ya.** Satu-satunya dasar keputusan akses, bersama `family_members` |
| `device_id` | Identitas **instalasi** aplikasi (satu IndexedDB di satu browser/PWA). Dibuat klien, disimpan di `syncState.deviceId` | Parameter klien, divalidasi server | **Tidak.** Hanya penanda asal perubahan dan kunci watermark. Server memeriksa `devices.user_id = auth.uid()`, `family_id` cocok, dan `retired_at is null` |

**Aturan:**
1. **Satu user boleh punya banyak perangkat**, misalnya iPhone dan laptop. Setiap perangkat punya baris `devices`, `client_seq`, dan watermark sendiri.
2. **Perangkat terikat ke satu user dan satu keluarga.** `register_device` menolak `device_id` yang sudah terdaftar atas user atau keluarga lain (`device_id_taken`). Klien lalu membuat `device_id` baru. Login dengan akun lain di instalasi yang sama juga memakai `device_id` baru.
3. **Pensiun perangkat tidak menghapus data lokal.** `retire_device` hanya mengisi `retired_at`/`retired_by` di server. Tidak ada jalur dari server ke penghapusan data Dexie, outbox, atau Blob.
4. **Perangkat pensiun yang kembali online wajib registrasi ulang dengan `device_id` baru.** Perangkat pensiun tidak pernah diaktifkan ulang.
   - `push_changes` dari perangkat pensiun ditolak seluruhnya (`device_retired`) tanpa mengubah apa pun.
   - Klien menyimpan outbox, membuat `device_id` baru, memanggil `register_device`, lalu mengirim ulang outbox atas nama perangkat baru. Watermark perangkat baru mulai dari 0. `mutation_id` setiap entri outbox **tidak** berubah [Q3, final].
   - Mutasi yang ternyata sudah pernah diterapkan atas nama perangkat lama tetap dikenali sebagai pengiriman ulang lewat `applied_mutations (family_id, mutation_id)` dan `payload_hash` (§7.2.1 kasus D3). Respons berisi hasil pertama dengan `replayed: true`, karena pemeriksaan ini tidak bergantung pada `device_id`. Watermark perangkat baru tidak diubah oleh pengiriman ulang ini.
5. **Perangkat milik anggota yang sudah dikeluarkan tidak bisa melanjutkan sinkronisasi.**
   - `remove_member` mempensiunkan semua perangkat anggota itu dalam transaksi yang sama.
   - Pemeriksaan keanggotaan di setiap RPC gagal (`not_member`), apa pun status perangkatnya, dan pembacaan langsung lewat RLS juga kosong.
   - Registrasi ulang ditolak karena `register_device` mensyaratkan `is_member`.
   - Di klien, aplikasi kembali ke mode lokal tanpa menghapus data.
6. **Owner boleh mempensiunkan perangkat anggota lain (K16).** Member hanya boleh mempensiunkan perangkatnya sendiri.

### 4.6 `public.family_settings`

**Tujuan:** pengaturan administratif penyimpanan cloud, hanya owner yang boleh mengubah. [DISETUJUI RF-B §6]

| Kolom | Tipe | Default / CHECK | Keterangan |
|---|---|---|---|
| `family_id` | `uuid` | PK, FK → `families(id)` | |
| `retention_months` | `int` | `5`, `between 1 and 60` | Dihitung dari `uploaded_at` |
| `cloud_quota_bytes` | `bigint` | `1073741824` (1 GB, D2), `> 0` | Batas aplikasi, bukan kuota Supabase |
| `warn_ratio` | `numeric(3,2)` | `0.80`, `between 0.50 and 0.99` | |
| `cloud_max_file_bytes` | `bigint` | `52428800` (50 MB, D1), `between 1 and 52428800` | Tidak boleh melebihi batas global Free |
| `version` | `bigint` | `1` | Konflik pada `update_family_settings` |
| `seq` | `bigint` | | |
| `updated_by` / `updated_at` | `uuid` / `timestamptz` | | |

- **RLS:** `SELECT using (public.is_member(family_id))`. Semua anggota bisa melihat, tetapi hanya owner yang bisa mengubah lewat `update_family_settings` (cek `is_owner` di dalam RPC).
- Pengaturan tidur **tidak ada di sini**. Keduanya berada di `records` dengan `entity = 'setting'` (RF-B §6).

### 4.7 `public.records`

**Tujuan:** semua data jurnal dalam bentuk generic record. [DISETUJUI RF-A + RF-B]

| Kolom | Tipe | Null | CHECK / keterangan |
|---|---|---|---|
| `family_id` | `uuid` | tidak | PK (1), FK → `families(id)` |
| `entity` | `text` | tidak | PK (2), `in ('profile','growth','meals','recipes','health','vaccines','milestones','documents','sleep','stools','diapers','setting')` |
| `id` | `text` | tidak | PK (3), `~ '^[A-Za-z0-9_-]{1,64}$'` (sama dengan `validation.ts`). `entity = 'profile'` mewajibkan `id = 'main'`; `entity = 'setting'` mewajibkan `id in ('sleepTargetHours','sleepUseAgeRecommendation')` |
| `data` | `jsonb` | **ya** | Isi record persis seperti di Dexie. `NULL` berarti tombstone. CHECK ukuran `data is null or octet_length(data::text) <= 65536` **[revisi 9, AMD-8]**. Kunci identitas harus sama dengan `id`: `data->>'id' = id`, **kecuali** `entity = 'setting'`, yang di Dexie berbentuk `{key, value}` (`SettingRecord`), sehingga syaratnya `data->>'key' = id`. Bentuk CHECK identitas null-safe ada di bawah tabel |
| `version` | `bigint` | tidak | `>= 1`. Naik setiap upsert, delete, dan restore |
| `seq` | `bigint` | tidak | Dari `internal.next_seq`. UNIQUE per keluarga **[revisi 9, AMD-6]** |
| `created_at`, `created_by`, `created_device` | `timestamptz`, `uuid`, `uuid` | tidak, tidak, ya | Diisi saat baris pertama kali dibuat. Tidak berubah setelah itu. Tanpa default: semua diisi RPC. `*_by` dan `*_device` **tanpa FK** **[revisi 9, AMD-2]** |
| `updated_at`, `updated_by`, `updated_device` | sama | tidak, tidak, ya | Perubahan terakhir, termasuk delete dan restore |
| `deleted_at`, `deleted_by`, `deleted_device` | sama | ya | Metadata tombstone |

- **CHECK tombstone [DISETUJUI RF-B]:** `(deleted_at is null) = (data is not null)`. Catatan aktif selalu punya isi; catatan terhapus selalu kosong.
- **CHECK identitas null-safe [revisi 9, AMD-8]:** PostgreSQL menerima CHECK yang bernilai `NULL`, sehingga `data->>'id' = id` saja meloloskan `data` tanpa key `id`, dengan `id` JSON `null`, atau berupa array. Bentuk wajibnya:

  ```sql
  data is null
  or (jsonb_typeof(data) = 'object'
      and case when entity = 'setting'
            then data ? 'key' and jsonb_typeof(data->'key') = 'string' and (data->>'key') = id
            else data ? 'id'  and jsonb_typeof(data->'id')  = 'string' and (data->>'id')  = id
          end)
  ```

  Semua fungsi di dalamnya `IMMUTABLE` di PostgreSQL 17.12 (diperiksa di katalog staging, M3 §15).
- **Batas ukuran [revisi 9, AMD-8]:** `octet_length(data::text)` mengukur byte UTF-8 teks `jsonb` kanonik, bukan ukuran tersimpan yang bisa terkompresi seperti `pg_column_size` (revisi 8). Teks `jsonb` memuat spasi setelah `:` dan `,`, sehingga lebih panjang dari `JSON.stringify` klien. Validator server (M5) memakai ekspresi yang sama persis; validator klien memakai margin (M3 §5.1: tolak bila `JSON.stringify` > 60 000 byte).
- **Nama constraint sebagai kontrak [revisi 9, AMD-5/AMD-6/AMD-8]:** `records_entity_valid`, `records_id_format`, `records_profile_id`, `records_setting_id`, `records_data_identity`, `records_data_size`, `records_tombstone_shape`, `records_version_positive`, `records_family_seq_key`, `one_active_sleep`. Handler `push_changes` (§7.2 langkah 3.4) dan fixture paritas M5 merujuk nama ini. Mengganti nama wajib lewat migration yang sekaligus memperbarui handler dan fixture.
- **Index:**
  - PK `(family_id, entity, id)`;
  - UNIQUE `records_family_seq_key on (family_id, seq)`, untuk pull **[revisi 9, AMD-6]**. Menggantikan index non-unique `records_family_seq` revisi 8, dengan pola query yang sama. Keunikan mencegah dua baris `records` berbagi seq, sehingga batas halaman pull tidak memotong satu seq (§7.3);
  - UNIQUE partial `one_active_sleep on (family_id) where entity = 'sleep' and deleted_at is null and (data->>'endAt') is null`. [DISETUJUI RF-A]
- **RLS:** `SELECT using (public.is_member(family_id))`. Tanpa policy tulis.
- **Grant:** `SELECT` untuk `authenticated`.
- **Akses:**
  - Penulisan hanya lewat `push_changes`.
  - Klien membaca lewat `pull_changes`. `SELECT` langsung juga diizinkan RLS untuk keperluan diagnostik. **[USULAN]** Pertimbangkan mencabut `SELECT` langsung dan hanya mengandalkan `pull_changes`, supaya Data API tidak menjadi jalur kedua. Ini masuk K5.

### 4.8 `public.audit_log`

**Tujuan:** riwayat perubahan append-only. Metadata disimpan selama keluarga aktif; snapshot `before`/`after` dikosongkan setelah 12 bulan. [DISETUJUI RF-B/RF-C, Lampiran C]

| Kolom | Tipe | Null | Keterangan |
|---|---|---|---|
| `id` | `bigint generated always as identity` | tidak | PK |
| `family_id` | `uuid` | tidak | FK → `families(id)` |
| `at` | `timestamptz` | tidak | `now()` |
| `actor` | `uuid` | **ya** | `null` untuk `admin`/`system`. **Tanpa FK** ke `auth.users`, supaya riwayat tetap ada bila akun dihapus |
| `actor_kind` | `text` | tidak | `in ('user','admin','system')` |
| `device_id` | `uuid` | ya | Tanpa FK |
| `mutation_id` | `uuid` | ya | |
| `op` | `text` | tidak | Daftar di bawah |
| `entity` | `text` | tidak | Nama entity record, atau `'family'`, `'member'`, `'invitation'`, `'device'`, `'owner_transfer'`, `'media'`, `'settings'` |
| `record_id` | `text` | tidak | ID objek yang terkena |
| `version` | `bigint` | ya | Versi sesudah operasi |
| `before` | `jsonb` | ya | Snapshot sebelum |
| `after` | `jsonb` | ya | Snapshot sesudah |
| `note` | `text` | ya | `char_length <= 200`. Alasan admin/sistem, tanpa data kesehatan |
| `snapshot_purged_at` | `timestamptz` | ya | Diisi oleh purge |

**Nilai `op`:**
- dari RF-A dan RF-C: `create`, `update`, `delete`, `restore`, `media_register`, `media_upload`, `media_not_uploadable`, `media_reupload`, `media_cloud_delete`, `media_cloud_delete_failed`, `member_join`, `member_remove`, `invite_create`, `invite_revoke`, `settings_update`, `family_archive`, `owner_transfer_request`, `owner_transfer_cancel`, `owner_transfer_decline`, `owner_transfer_expire`, `owner_transfer_accept`, `owner_recovery`;
- tambahan **[K10]**: `family_create`, `invite_accept`, `member_leave`, `device_register`, `device_retire`;
- tambahan **[Q4-A, revisi 2]**: `invite_accept_failed`. Dicatat bila undangan ditemukan tetapi penerimaan gagal (email tidak cocok, kedaluwarsa, dicabut, sudah dipakai, atau cooldown). `note` berisi kode alasan, tanpa email dan tanpa kode undangan.

**CHECK pasangan `(op, entity)` [revisi 9, AMD-9]:** satu CHECK `audit_log_op_entity_valid` berisi daftar tertutup pasangan berikut. Setiap cabang hanya memakai kolom `NOT NULL`, sehingga null-safe. Tidak ada CHECK pasangan `actor`/`actor_kind` atau kolom waktu.

| `op` | `entity` |
|---|---|
| `create`, `update`, `delete`, `restore` | 12 entity record (§4.7) |
| `media_register`, `media_upload`, `media_not_uploadable`, `media_reupload`, `media_cloud_delete`, `media_cloud_delete_failed` | `media` |
| `family_create`, `family_archive` | `family` |
| `member_join`, `member_remove`, `member_leave` | `member` |
| `invite_create`, `invite_revoke`, `invite_accept`, `invite_accept_failed` | `invitation` |
| `device_register`, `device_retire` | `device` |
| `settings_update` | `settings` |
| `owner_transfer_request`, `owner_transfer_cancel`, `owner_transfer_decline`, `owner_transfer_expire`, `owner_transfer_accept`, `owner_recovery` | `owner_transfer` |

**Keputusan owner [finalisasi revisi 9]:** `owner_recovery` dipasangkan dengan entity `owner_transfer`. Pemasangan ini semula interpretasi M3 (M3 §13 butir 1), karena revisi 8 tidak memasangkan op dengan entity; owner menyetujuinya, sehingga pasangan ini bagian dari kontrak CHECK `audit_log_op_entity_valid` dan tidak lagi terbuka. Op media sudah masuk sekarang supaya M9/M10 tidak perlu mengubah CHECK.

**Index:**
- `(family_id, id desc)`, untuk riwayat;
- `(family_id, entity, record_id, id desc) where op = 'delete'`, untuk `get_deleted_snapshot`;
- `(id) where before is not null or after is not null`, untuk purge **[revisi 9, AMD-10]**. Revisi 8 memakai `where snapshot_purged_at is null`. Predikat baru membuat baris keluar dari index setelah snapshot dikosongkan dan tidak memasukkan baris yang memang tanpa snapshot (misalnya `invite_accept_failed`).

**Perlindungan append-only (Lampiran C.4):**
1. Grant: `REVOKE ALL ... FROM PUBLIC, anon, authenticated, service_role`. Tidak ada grant `UPDATE`/`DELETE`/`TRUNCATE` untuk siapa pun selain pemilik.
2. Trigger `BEFORE UPDATE OR DELETE` per baris: `DELETE` selalu ditolak. `UPDATE` hanya diterima untuk pengosongan snapshot yang sah. **[Revisi 9, AMD-12]** Syaratnya, semuanya wajib:
   1. `current_setting('app.audit_purge', true) = 'on'`;
   2. `current_user = 'postgres'` (lapisan 5 Lampiran C.4; tambahan saja, bukan bukti identitas pemanggil);
   3. `old.at < now() - interval '12 months'`;
   4. `old.snapshot_purged_at is null`;
   5. `old.before is not null or old.after is not null` (snapshot memang masih ada);
   6. `new.before is null and new.after is null` (keduanya dikosongkan);
   7. `new.snapshot_purged_at is not null`;
   8. semua kolom lain (`id`, `family_id`, `at`, `actor`, `actor_kind`, `device_id`, `mutation_id`, `op`, `entity`, `record_id`, `version`, `note`) tidak berubah, dibandingkan dengan `IS NOT DISTINCT FROM`.

   Penambahan kolom ke `audit_log` wajib memperbarui syarat 8 di migration yang sama.
3. Trigger `BEFORE TRUNCATE` per statement menolak `TRUNCATE`.
4. Fungsi trigger ada di `internal`.

Trigger dibuat di **A4.2**. Fungsi purge dan jadwal `pg_cron` dibuat di migration pemeliharaan sesudahnya (§11), setelah uji A.1. **[Revisi 9, AMD-10]** Kueri batch purge wajib memilih `where (before is not null or after is not null) and snapshot_purged_at is null and at < now() - interval '12 months'`. Sketsa P0V Lampiran C.3 yang hanya memakai `snapshot_purged_at is null` akan memilih baris tanpa snapshot, yang ditolak syarat 5 di atas sehingga seluruh batch gagal. Sejak P0V revisi 3, sketsa itu ditandai usang dan merujuk ke bagian ini; bagian ini dan trigger di atas adalah acuan implementasi.

**RLS dan akses [PERLU KEPUTUSAN K5]:**
- RF-A/RF-B mengizinkan `SELECT` lewat RLS `is_member`.
- Usulan: **tanpa `SELECT` langsung**. Pembacaan hanya lewat `list_audit(family_id, before_id, limit)` (metadata saja, tanpa snapshot) dan `get_deleted_snapshot(family_id, entity, id)`.
- Alasannya: `before`/`after` memuat data kesehatan dari catatan yang sudah dihapus. Dengan RPC, isi snapshot hanya keluar per record dan atas permintaan, bukan bisa diambil massal lewat `/rest/v1/audit_log?select=*`.

### 4.9 `internal.applied_mutations`

**Tujuan:** idempotensi `push_changes`. Disimpan selama keluarga aktif. [DISETUJUI RF-B, D8, Risiko B; kolom hasil dilengkapi di revisi 4]

Tabel ini menyimpan **identitas mutasi** dan **hasil pemrosesan pertamanya** dalam kolom terpisah (K6). Tabel ini **tidak** menyimpan `data` mutasi, snapshot record, atau isi jurnal apa pun. Isi sebelum/sesudah hanya ada di `audit_log` (§4.8).

| Kolom | Tipe | Null | CHECK | Keterangan |
|---|---|---|---|---|
| `family_id` | `uuid` | tidak | | PK (1), FK → `families(id)` (NO ACTION) **[revisi 9, AMD-1]** |
| `mutation_id` | `uuid` | tidak | | PK (2). UUIDv7 dari klien. **Kunci idempotensi**, lintas perangkat (Q3) |
| `device_id` | `uuid` | tidak | | Perangkat yang pertama kali mengirim mutasi ini. **Tanpa FK** ke `devices` **[revisi 9, AMD-1]**, sama dengan `audit_log.device_id` |
| `client_seq` | `bigint` | tidak | `> 0` | `client_seq` saat pertama kali dikirim |
| `payload_hash` | `bytea` | tidak | `octet_length = 32` | [revisi 4] SHA-256 dari bentuk kanonik isi mutasi (§7.2.3). Hanya hash: isi tidak bisa direkonstruksi darinya |
| `payload_hash_version` | `smallint` | tidak | `in (1)`; daftar hanya bertambah lewat migration | [revisi 5] Versi aturan kanonisasi yang dipakai untuk `payload_hash` baris ini (§7.2.3). Tidak pernah diubah setelah ditulis |
| `entity` | `text` | tidak | sama dengan `records.entity` | [revisi 4] Target mutasi, untuk membaca ulang state server saat retry `conflict` |
| `record_id` | `text` | tidak | `~ '^[A-Za-z0-9_-]{1,64}$'` | [revisi 4] Idem |
| `status` | `smallint` | tidak | `between 1 and 4` | `1 applied`, `2 conflict`, `3 rejected`, `4 invariant` |
| `version` | `bigint` | ya | | `applied`: versi record setelah mutasi. `conflict`: versi server saat konflik terdeteksi. **`0`** bila record tidak ada (`not_found`, dan `noop_already_deleted` untuk delete pada record yang tidak ada) **[revisi 9, AMD-4]** |
| `seq` | `bigint` | ya | | `applied` yang mengubah record: seq yang dialokasikan. Null untuk `applied` tanpa perubahan |
| `result_code` | `text` | ya | `~ '^[a-z_]{1,40}$'` | [revisi 4] Rincian hasil (tabel di bawah) |
| `result_field` | `text` | ya | `~ '^[A-Za-z0-9_.\[\]]{1,64}$'` | [revisi 4] Nama field yang gagal validasi (`rejected`). Nama saja, tidak pernah nilai |
| `applied_at` | `timestamptz` | tidak | | Default `now()` |

**CHECK per status (kombinasi kolom yang sah):**

| `status` | `version` | `seq` | `result_code` | `result_field` |
|---|---|---|---|---|
| 1 `applied`, mengubah record | wajib | wajib | null | null |
| 1 `applied`, tanpa perubahan | wajib, `>= 0` (versi saat itu; `0` bila record tidak ada) | null | **hanya** `noop_already_deleted` (delete pada tombstone atau pada record yang tidak ada) **[revisi 9, AMD-4, AMD-13]** | null |
| 2 `conflict` | wajib, `>= 0` (versi server saat itu; `0` bila record tidak ada) | null | `version_mismatch`, `deleted` (target sudah tombstone), `not_deleted` (restore pada baris aktif), atau `not_found` (record tidak ada) **[revisi 9, AMD-4]** | null |
| 3 `rejected` | null | null | wajib: kode validator, misalnya `unknown_field`, `invalid_type`, `invalid_enum`, `out_of_range`, `too_long`, `too_large`, `missing_data` (daftar final di M5), atau `record_constraint` (pelanggaran CHECK `records_*`, §7.2 langkah 3.4) **[revisi 9, AMD-5]**. `unknown_entity` dan `invalid_id` tidak pernah tersimpan di sini: entity/id yang tidak sah ditolak lebih awal sebagai `invalid_batch` (§7.2 langkah 1), karena CHECK `entity`/`record_id` tabel ini akan menolak barisnya | opsional |
| 4 `invariant` | null | null | wajib: `sleep_active_exists` (daftar tertutup, bertambah hanya lewat migration) | null |

**`noop_identical` dihapus [revisi 9, AMD-13].** Revisi 8 mengizinkan `applied` tanpa perubahan dengan kode `noop_identical` bila isi mutasi identik dengan isi server (RF-B §5). Keputusan owner atas review M3 (M3-Q7 final) **membatalkan** aturan itu dan **menyimpang dari RF-B §5**: server tidak pernah membandingkan isi mutasi dengan isi record tersimpan. Kode `noop_identical` tidak lagi sah di CHECK, di respons, maupun sebagai tindakan klien.

**Bentuk SQL CHECK `applied_mutations_result_shape` [revisi 9, AMD-4, AMD-13].** Setiap perbandingan pada kolom nullable didahului `IS NOT NULL`, supaya tidak ada kombinasi yang lolos karena CHECK bernilai `NULL`:

```sql
   (status = 1 and version is not null and version >= 1 and seq is not null and seq >= 1
      and result_code is null and result_field is null)
or (status = 1 and version is not null and version >= 0 and seq is null
      and result_code is not null and result_code in ('noop_already_deleted')
      and result_field is null)
or (status = 2 and version is not null and version >= 0 and seq is null
      and result_code is not null
      and result_code in ('version_mismatch','deleted','not_deleted','not_found')
      and result_field is null)
or (status = 3 and version is null and seq is null and result_code is not null)
or (status = 4 and version is null and seq is null
      and result_code is not null and result_code in ('sleep_active_exists')
      and result_field is null)
```

**Kolom minimum dan alasannya:** **hasil inti** setiap mutasi (§7.2.2) terdiri atas `status`, `version`, `seq`, `result_code`, dan `result_field`, dan seluruhnya tersimpan di kolom ini. Bagian respons yang tidak disimpan hanya `server` pada `conflict`, yang dibaca langsung dari `records` memakai `entity` + `record_id` saat respons disusun (§7.2.2). `payload_hash` dan `payload_hash_version` dibutuhkan untuk validasi pengiriman ulang (§7.2.1, §7.2.3). `base_version` dan `op` tidak disimpan terpisah karena sudah tercakup di `payload_hash` dan tidak dibutuhkan di respons.

- **Index dan constraint:**
  - PK `(family_id, mutation_id)`;
  - UNIQUE `applied_mutations_device_seq (family_id, device_id, client_seq)` [revisi 3];
  - CHECK per status di atas, sebagai satu CHECK bernama `applied_mutations_result_shape`;
  - tidak ada `user_id`, karena sudah tercatat di `audit_log`.
- **Evaluasi UNIQUE `(family_id, device_id, client_seq)` [revisi 3, ditegaskan di revisi 4]:**
  - *Manfaat:* menegakkan di database bahwa satu `client_seq` dari satu perangkat hanya pernah mewakili **satu** mutasi.
  - *Tidak bertentangan dengan PK `(family_id, mutation_id)`:* baris **hanya** ditulis saat sebuah `mutation_id` diproses pertama kali. Pengiriman ulang dalam bentuk apa pun (§7.2.1, kasus D1–D4) **tidak** menulis baris dan **tidak** mengubah baris yang ada. Jadi tidak pernah ada dua pasangan `(device_id, client_seq)` untuk satu `mutation_id`, atau sebaliknya.
  - *Invarian:* untuk setiap perangkat, semua baris miliknya punya `client_seq ≤ devices.applied_client_seq`. Mutasi baru hanya diproses bila `client_seq >` watermark. Pelanggaran UNIQUE hanya mungkin dari bug atau race (dicegah `lock_family`), dan diperlakukan sebagai error tak terduga yang membatalkan seluruh panggilan (§7.2 langkah 4).
  - Baris tidak pernah di-UPDATE. Trigger `BEFORE UPDATE` menolak perubahan, sama seperti `audit_log`. DELETE hanya lewat pemadatan K7 (ditunda). Penghapusan permanen keluarga **di luar Phase 1**; keluarga hanya diarsipkan **[revisi 9, AMD-11]**.
- **Biaya ruang [revisi 4]:** kolom baru (`payload_hash` 32 byte, `entity`, `record_id` sampai 64 byte, `result_*` biasanya null) kira-kira menggandakan ukuran baris dibanding estimasi Risiko B (3–6 MB per tahun), menjadi sekitar **6–12 MB per tahun** termasuk index. Tetap lebih kecil dari `audit_log` (10–50 MB per tahun). Diukur nyata di Lampiran A P0V butir 15.
- **Bentuk kolom [K6, dipertahankan]:** RF-B menulis `result jsonb {status, version, seq}`, sedangkan Risiko B menyarankan kolom terpisah. Dokumen ini memakai kolom terpisah, dan revisi 4 hanya menambah kolom terpisah lain. Tidak ada kolom JSONB respons.
- **RLS:** aktif, tanpa policy. Tanpa grant (G3).
- **Akses:** hanya `push_changes`. Pemadatan (K7, ditunda) harus meninjau ulang §7.2.1–§7.2.3 sebelum diaktifkan (R22).

### 4.10 `public.media_objects`

**Tujuan:** metadata media terpisah dari Blob, dengan generasi upload. [DISETUJUI RF-A]

| Kolom | Tipe | Null | CHECK / keterangan |
|---|---|---|---|
| `family_id` | `uuid` | tidak | PK (1), FK |
| `media_id` | `text` | tidak | PK (2), regex ID yang sama dengan T2 |
| `kind` | `text` | tidak | `in ('image','video')` |
| `mime` | `text` | tidak | `~* '^(image\|video)/[a-z0-9.+-]+$'`, `<= 100` |
| `name` | `text` | tidak | `char_length <= 255` **[K8]** |
| `size` | `bigint` | tidak | `>= 0` **[K8]** |
| `sha256` | `text` | tidak | `~ '^[0-9a-f]{64}$'` |
| `created_at` | `timestamptz` | tidak | Tanggal media dibuat di perangkat (informasi saja) |
| `registered_at`, `registered_by`, `registered_device` | | | Diisi server |
| `upload_state` | `text` | tidak | `in ('pending','uploaded','not_uploadable')` |
| `not_uploadable_reason` | `text` | ya | `in ('too_large','empty','unsupported')`. CHECK: terisi bila dan hanya bila `upload_state = 'not_uploadable'` |
| `upload_gen` | `int` | tidak | `1`, `>= 1` |
| `storage_path` | `text` | tidak | `= family_id || '/' || media_id || '/' || upload_gen`. UNIQUE |
| `uploaded_at`, `uploaded_by`, `uploaded_device` | | ya | **Dasar retensi 5 bulan** |
| `cloud_deleted_at`, `cloud_deleted_by`, `cleanup_batch_id` | | ya | Hanya diisi setelah server memastikan objek sudah tidak ada |
| `cleanup_lock` | `uuid` | ya | Batch yang sedang memproses |
| `version` | `bigint` | tidak | `>= 1` |
| `seq` | `bigint` | tidak | |

- **Index:**
  - UNIQUE `storage_path`, karena policy Storage memeriksanya di setiap chunk TUS (P0V §3);
  - `(family_id, seq)`;
  - kandidat retensi: `(family_id, uploaded_at) where upload_state = 'uploaded' and cloud_deleted_at is null`.
- **RLS:** `SELECT using (public.is_member(family_id))`.
- **Grant:** `SELECT` untuk `authenticated`.
- **Akses:** ditulis lewat RPC media.
- **Cakupan:** tabel ini bisa dibuat di A4.2 supaya `pull_changes` lengkap sejak awal. RPC media, bucket, dan policy Storage dibuat di migration media sesudahnya (§11).

### 4.11 Tabel lain dari rancangan yang disetujui (di luar A4.2)

| Tabel | Sumber | Kapan |
|---|---|---|
| `cleanup_batches` (+ `approved_epoch`, `lease_until` D7-A2), `cleanup_items` | RF-A §7, RF-B §7, RF-C, D7 | Migration pembersihan media, bersama Edge Function |
| `device_media_inventory` | RF-A §6 | Migration inventaris |
| `internal.maintenance_runs` | Lampiran C.3 | Migration pemeliharaan (`pg_cron`) |

---

## 5. Matriks akses dan RLS

Keterangan: **S** = `SELECT` langsung dengan RLS; **RPC** = hanya lewat fungsi; **—** = tidak ada akses.

| Objek | Schema | RLS | Policy | `anon` | `authenticated`, member | `authenticated`, owner | `service_role` | Data API |
|---|---|---|---|---|---|---|---|---|
| `families` | public | ya | SELECT `is_member(id)` | — | S; tulis RPC | S; tulis RPC | — (G1) | baca saja |
| `family_members` | public | ya | SELECT `is_member` | — | S; RPC `leave_family` | S; RPC undang, keluarkan, alihkan | — | baca saja |
| `family_invitations` | internal | ya | tidak ada | — | RPC `accept_invitation` | RPC buat, daftar, cabut | — | tidak terekspos |
| `invitation_attempts` | internal | ya | tidak ada | — | — (ditulis oleh `accept_invitation`) | ringkasan lewat `list_invitations` | — | tidak terekspos |
| `invitation_user_state` | internal | ya | tidak ada | — | — (dikunci dan ditulis oleh `accept_invitation`) | — | — | tidak terekspos |
| `owner_transfers` | public | ya | SELECT `is_member` | — | S; RPC terima, tolak (bila `to_user`) | S; RPC minta, batalkan | — | baca saja |
| `devices` | public | ya | SELECT `is_member` | — | S; RPC daftar/pensiun perangkat sendiri | S; RPC pensiun perangkat mana pun | — | baca saja |
| `family_settings` | public | ya | SELECT `is_member` | — | S | S; RPC ubah | — | baca saja |
| `records` | public | ya | SELECT `is_member` | — | S, RPC push/pull | sama | — | baca saja (K5) |
| `media_objects` | public | ya | SELECT `is_member` | — | S, RPC media | sama | — (§3.5) | baca saja |
| `audit_log` | public | ya | **tidak ada** (K5) | — | RPC `list_audit`, `get_deleted_snapshot` | sama | — | tidak terbaca |
| `applied_mutations` | internal | ya | tidak ada | — | — (lewat `push_changes`) | — | — | tidak terekspos |
| `storage.objects` bucket `family-media` | storage | ya (Supabase) | SELECT member; INSERT bila `pending` | — | baca + unggah sesuai aturan | sama | `remove()` di Edge Function | Storage API |

**Siapa boleh menulis (lewat RPC):**

| Tindakan | Member | Owner | Catatan |
|---|---|---|---|
| CRUD dan restore jurnal (`push_changes`) | ✔ | ✔ | Semua entity, termasuk `setting` tidur |
| Ubah `family_settings` | ✘ | ✔ | `not_owner` |
| Buat, daftar, dan cabut undangan | ✘ | ✔ | |
| Terima undangan | pengguna login yang belum menjadi anggota, dengan email Auth terverifikasi yang sama dengan `invited_email` | — | K2, K3, §4.3.2 |
| Keluarkan anggota | ✘ | ✔ (bukan diri sendiri) | Owner tidak bisa dikeluarkan |
| Keluar dari keluarga | ✔ | ✘ | Owner harus mengalihkan peran dulu |
| Minta atau batalkan pengalihan owner | ✘ | ✔ | |
| Terima atau tolak pengalihan | ✔ (bila menjadi `to_user`) | — | |
| Daftar perangkat sendiri | ✔ | ✔ | |
| Pensiunkan perangkat | perangkat sendiri | perangkat mana pun di keluarganya | [USULAN] |
| Arsip keluarga | ✘ | ✔ | Bagian dari prosedur penggantian keluarga |

---

## 6. Alur invitation (invite-only membership)

```text
Owner (perangkat A)                       Server                             Calon anggota (perangkat B)
──────────────────                        ──────                             ──────────────────────────
create_invitation(fid, email, ttl)  ──►  cek is_owner, families.active, norm(email)
                                           kode = random ≥128 bit
                                           simpan sha256(kode), expires_at
                                           audit invite_create
                              ◄── kode (sekali) ──
kode dibagikan langsung (bukan lewat server) ─────────────────────────────►  login OTP email
                                                                                 (shouldCreateUser: true
                                                                                  hanya di alur ini)
                                                         ◄── accept_invitation(kode, display_name, device)
                                           (urutan lengkap §4.3.2)
                                           lock user_state → cooldown/rate limit user
                                           cari kode → lock_family(fid) → lock undangan
                                           cooldown undangan, status, family active,
                                           K2: email auth.users terverifikasi = invited_email,
                                           bukan anggota aktif, K3 (index unik)
                                           insert / aktifkan ulang family_members (member)
                                           insert devices, alokasi seq
                                           tandai accepted_*, audit invite_accept + member_join
                                                         ──► {family_id, role, cursor: 0}
                                                                                 pull penuh
```

**Aturan:**
1. **Sekali pakai.** Undangan hanya bisa diterima satu kali, mencabutnya bersifat final, dan undangan kedaluwarsa ditolak (kode internal `expired`; ke klien `invite_invalid`, aturan 2).
2. **Pesan error.** Kode yang tidak dikenal, kedaluwarsa, dicabut, sudah dipakai, keluarga diarsipkan, atau email tidak cocok dibalas pesan yang sama ke klien (`invite_invalid`), supaya kode tidak bisa ditebak lewat perbedaan pesan. Pengecualiannya adalah `email_unverified`, `rate_limited`, `cooldown` (dengan `retry_after`), `already_member`, dan `already_in_family`, karena pengguna yang sah perlu tahu cara melanjutkan. Detailnya tercatat di `invitation_attempts`, dan di `audit_log` bila undangannya ditemukan.
3. **Email tidak cocok (K2) dan percobaan gagal lainnya [Q4-A, final].** Undangan **tidak pernah dicabut otomatis** karena gagal. Pencabutan hanya oleh owner (`revoke_invitation`) atau karena masa berlaku habis. Percobaan gagal ditangani dengan rate limit, cooldown, dan audit (§4.3.1–§4.3.2).
4. **Login biasa memakai `shouldCreateUser: false`** (P0S §4). Server tidak bisa memaksakan ini: siapa pun yang tahu URL project bisa membuat akun lewat OTP selama pendaftaran Auth aktif. Akun seperti itu tidak punya akses data apa pun tanpa undangan (R5).
5. **Anggota yang pernah dikeluarkan** diaktifkan ulang di baris yang sama. `joined_at` diperbarui dan audit mencatat `member_join`.
6. `remove_member` mengisi `removed_at` dan mempensiunkan semua perangkat anggota itu. Pengalihan owner yang sedang menunggu ke anggota itu dibatalkan (`member_removed`, RF-C). Mulai RPC berikutnya, `is_member` bernilai false.
7. Signed URL media yang sudah terbit tetap berlaku sampai kedaluwarsa (≤ 300 s, P0V §4). Ini batas yang diterima.

---

## 7. Alur perubahan record

### 7.1 Version dan sequence

| | `version` | `seq` |
|---|---|---|
| Cakupan | Per record (`family_id, entity, id`) dan per baris `media_objects`/`family_settings` | Per keluarga, satu ruang angka untuk semua tabel yang ditarik `pull_changes` |
| Nilai awal | 1 saat baris dibuat | `families.last_seq + 1` |
| Naik saat | upsert, delete, restore | Setiap baris yang berubah dan perlu diketahui perangkat lain |
| Dipakai untuk | Deteksi konflik (`base_version`) | Cursor pull (`seq > since`) |

**Alokasi seq [DISETUJUI RF-A]:**
1. Setiap transaksi yang mengalokasikan seq **wajib** mengambil `internal.lock_family(fid)` = `pg_advisory_xact_lock(hashtextextended(fid::text, 0))` sebelum menulis.
2. Lock itu dipegang sampai COMMIT. Kunci dua-`int` milik purge tidak bentrok dengan kunci ini (Lampiran C.3).
3. `internal.next_seq(fid, n)` menjalankan `update families set last_seq = last_seq + n returning last_seq`.

Karena semua penulis seq berurutan dan baru melepas lock saat COMMIT, perangkat yang membaca `seq > cursor` tidak akan pernah melewatkan seq yang lebih kecil yang ter-commit belakangan, **asalkan** pembacaan dibatasi oleh high-water mark dan dilakukan dalam satu snapshot (§7.3, revisi 9). Pembacaan multi-statement tanpa batas atas dapat melewatkan seq yang COMMIT di antara dua statement.

**Invarian seq [revisi 9, AMD-6]:**

| # | Invarian | Penegak |
|---|---|---|
| I1 | Setiap alokasi seq terjadi di transaksi yang memegang `lock_family(fid)` sampai COMMIT | RPC M6/M7/M8/M9/M10/M11 (review + tes). `next_seq` M1 tidak memeriksa lock sendiri |
| I2 | Setiap baris yang **berubah dan dapat di-pull** menerima seq baru; satu nilai seq dipakai oleh tepat **satu** baris di seluruh tabel yang ditarik `pull_changes` | RPC; UNIQUE `records_family_seq_key` untuk `records`. Untuk tabel M1 (`devices`, `family_members`, `owner_transfers`, index `(family_id, seq)` non-unique) keunikan dijamin aturan ini dan batas halaman §7.3 |
| I3 | Pembaruan yang tidak perlu disinkronkan **tidak** mengalokasikan seq: `devices.applied_client_seq` dan `devices.last_seen_at` yang diubah `push_changes` | M8 |
| I4 | Seq tidak pernah dipakai ulang. Savepoint atau transaksi yang di-rollback ikut mengembalikan `families.last_seq` | `next_seq` (UPDATE baris `families`) |
| I5 | Lubang seq normal: baris yang berubah lagi meninggalkan seq lamanya. `pull_changes` wajib tahan lubang (§7.3) | M8 |

Dari I1: bila `families.last_seq = H` sudah ter-commit dan terbaca, setiap seq ≤ `H` berasal dari transaksi yang sudah COMMIT.

**Invarian yang dites:** semua RPC yang menulis `seq` memanggil `lock_family` lebih dulu. Ini termasuk `create_family`, `accept_invitation`, `remove_member`, `leave_family`, `register_device`, `retire_device`, RPC owner transfer, `update_family_settings`, `push_changes`, RPC media, dan `admin_recover_owner`. Pemeriksaannya dengan tes SQL konkuren dan pemindaian teks definisi fungsi.

### 7.2 `push_changes(p_family_id, p_device_id, p_protocol, p_mutations jsonb)`

Format satu mutasi:

```jsonc
{ "mutation_id": "<uuidv7>", "client_seq": 42,
  "entity": "sleep", "id": "<record id>",
  "op": "upsert" | "delete" | "restore",
  "base_version": 0,          // 0 = record baru
  "data": { ... } }           // wajib untuk upsert/restore; tidak ada untuk delete
```

**Langkah [DISETUJUI RF-A/RF-B/D8; rincian USULAN]:**

1. **Validasi panggilan.**
   - **Bentuk argumen [revisi 9, AMD-5]:** `p_mutations` array JSON; setiap elemen objek dengan `mutation_id` (UUID valid), `client_seq` (bilangan bulat > 0 dalam rentang `bigint`), `entity` (salah satu dari 12 nilai `records.entity`), `id` (cocok regex `records.id` beserta aturan `profile`/`setting`), `op` (`upsert`/`delete`/`restore`), `base_version` (bilangan bulat ≥ 0), dan `data` (objek untuk upsert/restore; tidak ada atau `null` untuk delete). Pelanggaran → `invalid_batch`, tanpa error cast mentah. Entity/id yang tidak sah harus ditolak di sini, karena baris `applied_mutations` (CHECK `entity`/`record_id`) tidak bisa menyimpannya sebagai `rejected`, dan error saat INSERT akan membatalkan batch berulang kali. Klien mengkarantina mutasi malformed di outbox tanpa membuangnya.
   - Ukuran panggilan: ≤ 200 mutasi dan ≤ 1 MB (`too_large`).
   - `p_protocol` ≥ versi protokol minimum (`client_outdated`, K13).
   - Pemanggil adalah anggota aktif (`not_member`) dan keluarga berstatus `active` (`family_archived`).
   - `devices.id = p_device_id`, `family_id` cocok, `user_id = auth.uid()` (selain itu `unknown_device` **[revisi 9, AMD-5]**), dan perangkat belum pensiun (`device_retired`).
   - `client_seq` dalam satu panggilan naik tegas, dan setiap `mutation_id` muncul paling banyak sekali dalam satu panggilan (`invalid_batch`) [revisi 4].
   - **Guard kompatibilitas hash [revisi 7; urutan ditegaskan di revisi 8]** (§7.2.3 aturan 7). Guard berjalan **sebelum hash mutasi dihitung atau data mutasi dibaca/ditulis**. Hash kanari adalah bagian dari guard itu sendiri; hash mutasi bukan. Urutannya wajib:
     1. bandingkan `current_setting('server_version_num')` dengan `internal.hash_v1_verified_server_versions()`;
     2. bila tidak terdaftar → langsung **`sync_paused`**. Kanari **tidak** dihitung, dan hash mutasi **tidak** dihitung;
     3. bila terdaftar → hitung dan bandingkan **seluruh** hash kanari;
     4. bila satu kanari berbeda → **`sync_paused`**. Hash mutasi **tidak** dihitung;
     5. hanya bila kedua pemeriksaan lolos, lanjut ke pemeriksaan berikutnya, pembacaan `applied_mutations`, dan perhitungan hash mutasi (langkah 3.1).

   Bila salah satu gagal, seluruh panggilan ditolak tanpa perubahan.
2. `lock_family(p_family_id)`.
3. **Untuk setiap mutasi, sesuai urutan:**
   1. **Hitung `payload_hash`** dari bentuk kanonik mutasi dengan versi kanonisasi saat ini (§7.2.3). Bila `mutation_id` ditemukan di langkah 3.2 dengan `payload_hash_version` lain, hash dihitung ulang dengan versi milik baris itu sebelum dibandingkan.
   2. **Idempotensi menurut `mutation_id` [Q3; ditulis ulang di revisi 4].** Cari `(family_id, mutation_id)` di `applied_mutations`, lalu terapkan tabel keputusan §7.2.1:
      - **ditemukan, `payload_hash` sama** (kasus D1–D3): kembalikan hasil tersimpan dengan `replayed: true` (§7.2.2). Tidak ada baris baru, tidak ada perubahan record, dan **watermark tidak diubah**;
      - **ditemukan, `payload_hash` berbeda** (kasus D4): `mutation_id_reused`. Tidak diterapkan, tidak dicatat, watermark tetap;
      - **tidak ditemukan:** lanjut ke langkah berikut.
   3. **Watermark D8 untuk mutasi baru.**
      - `client_seq <= devices.applied_client_seq` (kasus N1): **`seq_reused`**. Tidak diterapkan, tidak dicatat, watermark tetap. Klien menghentikan sinkronisasi perangkat itu, menyimpan outbox, melakukan registrasi ulang (`device_id` baru, §4.5.1), lalu mengirim ulang outbox dengan `mutation_id` yang sama. Mutasi yang ternyata sudah diterapkan tertangkap di langkah 3.2.
      - `client_seq > watermark` (kasus N2): lanjut ke subtransaksi.
      - Revisi 3 menghapus `duplicate_unknown` dari langkah ini; revisi 4 tidak mengubah itu.
   4. **Subtransaksi** (`BEGIN … EXCEPTION`), supaya satu mutasi yang ditolak tidak membatalkan mutasi lain. Handler `EXCEPTION` hanya menangkap kondisi yang **diperkirakan**, dengan SQLSTATE yang terdaftar: kode validasi dari `validate_record`, `unique_violation` (`23505`) **khusus** untuk `one_active_sleep`, dan `check_violation` (`23514`) **khusus** untuk daftar tertutup constraint `records_*` [revisi 9]. Tidak ada `WHEN OTHERS`. Semua kondisi lain diteruskan ke luar dan menjadi error tak terduga (langkah 4 di bawah) [revisi 5].

      **Penanganan `unique_violation` [revisi 6]:**
      - SQLSTATE `23505` saja **tidak** cukup untuk menyimpulkan `sleep_active_exists`. Di dalam subtransaksi ada beberapa UNIQUE lain yang bisa dilanggar, misalnya PK `records`, PK `applied_mutations`, dan `applied_mutations_device_seq`.
      - Handler `WHEN unique_violation` membaca `GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME, v_schema = SCHEMA_NAME, v_table = TABLE_NAME`.
      - **Hanya** bila `v_schema = 'public'`, `v_table = 'records'`, dan `v_constraint = 'one_active_sleep'`, hasilnya `invariant {code: 'sleep_active_exists'}`. Savepoint mutasi itu di-rollback, lalu baris `applied_mutations` status 4 ditulis.
      - Pelanggaran UNIQUE lain di-raise ulang tanpa diubah (`RAISE;` di dalam handler, sehingga SQLSTATE dan pesan asli tetap). Error itu menjadi error tak terduga yang membatalkan **seluruh** transaksi `push_changes` (langkah 4), tanpa hasil parsial dan tanpa kenaikan watermark.
      - Nama `one_active_sleep` menjadi bagian kontrak: mengganti nama index wajib lewat migration yang sekaligus memperbarui handler, dan dicek oleh tes §15 butir 28.

      **Penanganan `check_violation` [revisi 9, AMD-5]:**
      - Handler `WHEN check_violation` membaca `GET STACKED DIAGNOSTICS` (`SCHEMA_NAME`, `TABLE_NAME`, `CONSTRAINT_NAME`).
      - **Hanya** bila `public.records` dan constraint termasuk daftar tertutup `records_entity_valid`, `records_id_format`, `records_profile_id`, `records_setting_id`, `records_data_identity`, `records_data_size`, `records_tombstone_shape`, `records_version_positive`, savepoint mutasi itu di-rollback dan hasilnya `rejected {code: 'record_constraint', field: <nama constraint>}`. Daftar tertutup, bukan pola `records_%`, supaya constraint baru tidak tertelan otomatis.
      - CHECK lain (`applied_mutations`, `audit_log`, tabel lain) di-`RAISE;` ulang dan menjadi error tak terduga (langkah 4).
      - Lapis pertama tetap paritas validator: `validate_record` (M5) memeriksa setiap kondisi `records_*` dengan ekspresi yang sama, dan fixture M5 membandingkan daftar constraint di katalog dengan daftar yang diperiksa validator. Handler ini lapis kedua, supaya ketidaksesuaian validator tidak membuat sinkronisasi perangkat macet.

      Isi subtransaksi:
      - `internal.validate_record(entity, id, data)` dijalankan untuk `upsert`/`restore` (whitelist field per entity, tipe, enum, rentang, `TEXT_MAX`, ukuran `octet_length(data::text) <= 65536`). Gagal: `rejected {code, field}`.
      - Baca baris saat ini dengan `FOR UPDATE`, lalu terapkan tabel keputusan berikut **[ditulis ulang di revisi 9, AMD-4 dan AMD-13]**. Server **tidak pernah** membandingkan isi mutasi dengan isi record tersimpan; keputusan hanya bergantung pada `op`, keberadaan baris, status tombstone, dan `base_version` vs `version`:

        | # | Op | Baris | Kondisi | Hasil | `result_code` | `version` disimpan | Perubahan / seq / audit |
        |---|---|---|---|---|---|---|---|
        | 1 | upsert | tidak ada | `base_version = 0` | `applied` | — | 1 | INSERT / seq baru / `create` |
        | 2 | upsert | tidak ada | `base_version > 0` | `conflict` | `not_found` | 0 | tidak |
        | 3 | upsert | aktif | `base_version = version`, isi apa pun **termasuk identik** | `applied` | — | v+1 | UPDATE / seq baru / `update` |
        | 4 | upsert | aktif | `base_version ≠ version`, isi apa pun **termasuk identik** | `conflict` | `version_mismatch` | v | tidak |
        | 5 | upsert | tombstone | apa pun | `conflict` | `deleted` | v | tidak |
        | 6 | delete | tidak ada | apa pun | `applied` tanpa perubahan | `noop_already_deleted` | 0 | tidak |
        | 7 | delete | aktif | `base_version = version` | `applied` | — | v+1 | `before` ke audit, `data = null`, `deleted_*` diisi / seq baru / `delete` |
        | 8 | delete | aktif | `base_version ≠ version` | `conflict` | `version_mismatch` | v | tidak |
        | 9 | delete | tombstone | apa pun | `applied` tanpa perubahan | `noop_already_deleted` | v | tidak |
        | 10 | restore | tidak ada | apa pun | `conflict` | `not_found` | 0 | tidak |
        | 11 | restore | aktif | apa pun | `conflict` | `not_deleted` | v | tidak |
        | 12 | restore | tombstone | `base_version = version`, `data` valid | `applied` | — | v+1 | `data` diisi, `deleted_*` dikosongkan / seq baru / `restore` |
        | 13 | restore | tombstone | `base_version ≠ version` | `conflict` | `version_mismatch` | v | tidak |
        | 14 | upsert/restore | — | melanggar `one_active_sleep` | `invariant` | `sleep_active_exists` | null | savepoint di-rollback |
        | 15 | upsert/restore | — | `validate_record` gagal | `rejected` | kode validator | null | tidak |
        | 16 | upsert/restore | — | pelanggaran CHECK `records_*` (daftar tertutup di atas) | `rejected` | `record_constraint` | null | savepoint di-rollback |

        "Tidak ada" = baris belum pernah ada di server; dibedakan dari tombstone lewat kode (`not_found`/`version 0` vs `deleted`/`noop_already_deleted` dengan `version ≥ 2`).

        **Penyimpangan dari RF-B §5 [revisi 9, AMD-13]:** revisi 8 baris 3 tabel ini memberi `applied` tanpa perubahan (`noop_identical`) bila `base_version ≠ version` tetapi isi identik. Aturan itu **dibatalkan**. Dua perangkat yang mengirim isi identik bersamaan menghasilkan satu `applied` dan satu `version_mismatch`; klien kedua menyelesaikannya tanpa mutasi baru (§8.1). Upsert identik dengan `base_version = version` tetap menaikkan versi dan menulis audit `update`.

      - `result_code` untuk `conflict` [revisi 4, dilengkapi revisi 9]: `deleted` bila target sudah tombstone (upsert); `not_deleted` bila `restore` pada baris aktif; `not_found` bila record tidak ada (upsert dengan `base_version > 0`, atau restore); `version_mismatch` untuk semua kasus `base_version ≠ version` lainnya.
      - Pelanggaran unique index `one_active_sleep` (diverifikasi lewat `CONSTRAINT_NAME`, lihat di atas) → `invariant {code: 'sleep_active_exists'}`. Pelanggaran UNIQUE lain → error tak terduga.
      - Bila `applied` dan record berubah: alokasikan seq dengan `next_seq(fid, 1)` di dalam savepoint (I4), tulis `records` (`*_at = now()`, `*_by = auth.uid()`, `*_device = p_device_id`), tulis audit lewat `internal.write_audit(..., p_device_id, mutation_id)` (§9), lalu tulis `applied_mutations` dengan status 1, `version`, dan `seq`.
      - Bila `applied` tanpa perubahan (**hanya** delete pada tombstone atau pada record yang tidak ada): tulis `applied_mutations` dengan status 1, `version` saat itu (`0` bila tidak ada), `seq` null, dan `result_code` `noop_already_deleted`. Tanpa audit dan tanpa seq baru.
      - Bila `conflict`, `rejected`, atau `invariant`: tulis `applied_mutations` dengan status 2/3/4 beserta `version`/`result_code`/`result_field` sesuai §4.9, tanpa audit. Mutasi ini dianggap "terpakai" (D8), dan penyelesaian konfliknya dikirim sebagai mutasi baru dengan `mutation_id` baru.
      - Semua baris ditulis bersama `device_id`, `client_seq`, `payload_hash`, `entity`, dan `record_id` mutasi ini.
   5. Naikkan `devices.applied_client_seq` ke `client_seq` mutasi ini, **hanya** untuk hasil terminal dari subtransaksi (langkah 3.4). Pembaruan ini dan `last_seen_at` tidak mengalokasikan seq (I3, revisi 9). Pengiriman ulang (langkah 3.2), `mutation_id_reused`, dan `seq_reused` **tidak** mengubah watermark [revisi 4].
4. Hanya **hasil terminal** (`applied`, `conflict`, `rejected`, `invariant`) yang menaikkan watermark.

   **Rollback seluruh batch pada error tak terduga [ditegaskan di revisi 5]:**
   - `push_changes` berjalan dalam **satu transaksi utama**. Subtransaksi per mutasi hanyalah savepoint di dalamnya. Savepoint yang selesai tetap bagian transaksi utama dan **belum** permanen sampai transaksi utama COMMIT.
   - Error tak terduga adalah error apa pun yang tidak ditangkap handler langkah 3.4, termasuk `unique_violation` pada constraint selain `one_active_sleep`: misalnya `statement_timeout` (`query_canceled`, yang memang tidak bisa ditangkap `WHEN OTHERS`), pelanggaran UNIQUE `applied_mutations_device_seq`, `serialization_failure`, kegagalan koneksi, atau bug.
   - Error seperti itu membatalkan transaksi utama, termasuk **semua** hasil mutasi sebelumnya dalam batch yang sama:
     - perubahan `records` dan baris `audit_log`;
     - baris `applied_mutations` (status 1–4);
     - alokasi seq (`families.last_seq` kembali ke nilai awal, jadi tidak ada celah seq);
     - **semua** kenaikan `devices.applied_client_seq` dalam panggilan itu.
   - Klien tidak menerima hasil per mutasi apa pun, hanya error panggilan. Tidak ada respons parsial, karena hasil hanya dikembalikan setelah COMMIT.
   - Klien mengirim ulang batch yang sama (atau dibagi dua, P0S 7.6) dengan `mutation_id` dan `client_seq` yang sama. Karena tidak ada yang tersimpan, semua mutasi diproses sebagai mutasi baru (N2), **bukan** `replayed`.
   - Kasus sebaliknya, COMMIT berhasil tetapi respons hilang di jaringan, ditangani D1: pengiriman ulang mendapat hasil pertama dengan `replayed: true`.

   Aturan ini membuat watermark tidak pernah naik untuk mutasi yang hasilnya tidak tersimpan. Klien membagi batch dua dan mencoba lagi (P0S 7.6). Aturan ini mencegah mutasi yang belum diproses terlanjur dianggap duplikat. Karena watermark hanya naik oleh mutasi yang benar-benar diproses, nilai `client_seq` dari pengiriman ulang tidak bisa membuat mutasi baru terlewati.
5. Hasilnya: daftar `{mutation_id, status, replayed, version?, seq?, code?, field?, server?, stored?}` ditambah `last_seq` keluarga. Bentuk lengkap per status ada di §7.2.2. `status` berisi salah satu dari `applied`, `conflict`, `rejected`, `invariant` (hasil yang disimpan), atau `seq_reused`, `mutation_id_reused` (tidak disimpan). Revisi 4: status `duplicate` diganti dengan status asli + `replayed: true`, supaya pengiriman ulang dan pemrosesan pertama memakai bentuk respons yang sama.

#### 7.2.1 Validasi pengiriman ulang dan watermark [revisi 4, diperbarui revisi 5]

**`payload_hash`:** dihitung server dari isi mutasi menurut aturan kanonisasi berversi di §7.2.3. `mutation_id`, `client_seq`, dan `device_id` **tidak** ikut di-hash, karena ketiganya identitas pengiriman, bukan isi perubahan.

- **Syarat klien:** entri outbox tidak boleh diubah setelah pernah dikirim. Perubahan lanjutan pada record yang sama dibuat sebagai mutasi baru dengan `mutation_id` baru. Ini juga memastikan isi yang dikirim ulang identik secara `jsonb`.

**Tabel keputusan per mutasi** (setelah validasi panggilan dan `lock_family`):

| Kasus | `mutation_id` di `applied_mutations` | `payload_hash` | `device_id` / `client_seq` dibanding baris tersimpan | Hasil | Ditulis ke `applied_mutations` | Watermark |
|---|---|---|---|---|---|---|
| **D1** | ada | sama | sama / sama | Hasil tersimpan, `replayed: true`. Kasus normal: respons pertama hilang di jaringan | tidak | tetap |
| **D2** | ada | sama | sama / **berbeda** | Hasil tersimpan, `replayed: true`. Mutasinya memang sudah diterapkan; `client_seq` baru diabaikan dan **tidak** dipakai untuk menaikkan watermark | tidak | tetap |
| **D3** | ada | sama | **berbeda** / apa pun | Hasil tersimpan, `replayed: true`. Kasus Q3: outbox lama dikirim ulang dari perangkat hasil registrasi ulang. Juga berlaku untuk perangkat lain di keluarga yang sama | tidak | tetap |
| **D4** | ada | **berbeda** | apa pun | **`mutation_id_reused`**, dengan `stored` = **hasil inti lengkap** dari baris tersimpan (§7.2.2), tanpa `server`. Isi berbeda **bukan** duplikat yang sah dan tidak diterapkan | tidak | tetap |
| **N1** | tidak ada | — | `client_seq ≤ watermark` perangkat pengirim | **`seq_reused`** | tidak | tetap |
| **N2** | tidak ada | — | `client_seq > watermark` | Diproses di subtransaksi: `applied`, `conflict`, `rejected`, atau `invariant` | ya, satu baris | naik ke `client_seq` |

**Penjelasan aturan:**
- **`mutation_id` tetap kunci idempotensi lintas perangkat** (D1–D3). Pencarian tidak memakai `device_id`, sehingga registrasi ulang (Q3) tetap bisa mengirim ulang outbox lama.
- **Mutasi yang sudah diterapkan selalu dikenali** selama barisnya ada (tidak bergantung pada watermark), dan selalu mendapat hasil pertamanya, bukan hasil pemrosesan ulang.
- **Watermark tidak pernah diubah oleh pengiriman ulang** (D1–D4). Revisi 3 menaikkan watermark ke `greatest(watermark, client_seq)` pada duplikat. Itu dihapus, karena `client_seq` pada D2/D3 tidak mewakili mutasi yang diproses oleh perangkat itu. Menaikkannya bisa membuat mutasi baru yang sah dari perangkat yang sama ditolak sebagai `seq_reused`. Pada D1, watermark sudah ≥ `client_seq` berdasarkan invarian §4.9.
- **Mutasi baru tidak bisa terlewati.** Watermark hanya naik setelah mutasi diproses sampai hasil terminal di transaksi yang sama (N2). Satu-satunya hasil untuk mutasi baru dengan `client_seq` lama adalah `seq_reused`, yang terlihat oleh klien dan tidak membuang outbox.
- **D4 (`mutation_id_reused`)** menandakan bug klien atau pelanggaran syarat outbox di atas, misalnya entri outbox diedit setelah respons pertama hilang. Pemulihan klien:
  - bila `stored.status = applied`, isi lama sudah tersimpan di server. Klien mengirim isi barunya sebagai mutasi **baru** (`mutation_id` baru, `base_version = stored.version`);
  - bila `stored.status` lain, klien memperlakukan isi lama sesuai status itu (`stored.code`/`stored.field` memberi alasannya), lalu mengirim isi baru sebagai mutasi baru. Untuk `stored.status = conflict`, state server terbaru diambil lewat `pull_changes`, karena `stored` tidak memuat `server`;
  - entri outbox lama ditandai selesai. Tidak ada data lokal yang dihapus.
- **Perbandingan hash memakai versi kanonisasi milik baris tersimpan** (§7.2.3). Perbedaan versi kanonisasi saja tidak pernah menghasilkan D4.
- **Dasar pengenalan duplikat [revisi 9, AMD-13]:** hanya `(family_id, mutation_id)` dan `payload_hash` **mutasi**. Kesamaan isi mutasi dengan `records.data` tidak pernah membuat mutasi baru dianggap duplikat atau noop.
- **Tabrakan UUIDv7 yang sungguhan** antara dua mutasi berbeda praktis mustahil (≥ 74 bit acak per milidetik). Bila terjadi, hasilnya juga D4, yang terlihat dan bisa dipulihkan.
- Duplikat **di dalam satu panggilan** ditolak lebih awal oleh validasi panggilan (`invalid_batch`), sehingga D1–D4 hanya terjadi antar-panggilan.

#### 7.2.2 Bentuk respons per status dan rekonstruksi saat retry [revisi 4, diselaraskan revisi 5]

Setiap respons per mutasi terdiri atas dua bagian:
- **Hasil inti** = `{status, version, seq, code, field}`. Seluruhnya berasal dari kolom `applied_mutations` (`status`, `version`, `seq`, `result_code`, `result_field`). Kunci yang nilainya null tetap dikirim sebagai `null`, supaya bentuknya sama di semua jalur. Hasil inti **identik** pada pemrosesan pertama, pengiriman ulang, dan `stored` milik D4.
- **Bagian live** = `server`, **hanya** untuk `status = conflict`. Tidak disimpan; selalu dibaca dari `records` (lewat `entity` + `record_id`) saat respons disusun.

| Status | Hasil inti (`version`, `seq`, `code`, `field`) | `server` | Pemrosesan pertama (`replayed: false`) | Pengiriman ulang (`replayed: true`, D1–D3) |
|---|---|---|---|---|
| `applied`, record berubah | `version`, `seq`, `null`, `null` | tidak ada | hasil inti | hasil inti yang sama |
| `applied`, tanpa perubahan | `version` (`0` bila record tidak ada), `null`, `noop_already_deleted`, `null` | tidak ada | hasil inti | hasil inti yang sama |
| `conflict` | `version` (versi server saat konflik pertama; `0` bila record tidak ada), `null`, `version_mismatch`/`deleted`/`not_deleted`/`not_found`, `null` | **ada** | hasil inti + `server` saat konflik terdeteksi (`server.version = version`) | hasil inti yang sama + `server` **dibaca ulang** dari `records` saat retry (`server.version ≥ version`) |
| `rejected` | `null`, `null`, kode validator atau `record_constraint` (revisi 9), nama field / nama constraint atau `null` | tidak ada | hasil inti | hasil inti yang sama |
| `invariant` | `null`, `null`, `sleep_active_exists`, `null` | tidak ada | hasil inti | hasil inti yang sama |
| `seq_reused` (N1) | semua `null` | tidak ada | `{status, replayed: false}` | tidak ada retry: tidak pernah disimpan |
| `mutation_id_reused` (D4) | semua `null`; ditambah `stored` | tidak ada | `{status, replayed: false, stored: <hasil inti baris tersimpan>}` | — (setiap pengiriman dengan isi berbeda menghasilkan respons D4 yang sama) |

**Bentuk `server`** (hanya `conflict`) **[revisi 9, AMD-4]:**
- record aktif: `{version, exists: true, deleted: false, data}`;
- tombstone: `{version, exists: true, deleted: true}` tanpa `data`;
- record tidak ada: `{version: 0, exists: false, deleted: false}`. Revisi 8 menulis bentuk `{version: 0, deleted: true}` "hanya mungkin lewat penghapusan keluarga"; itu diganti karena record yang tidak ada adalah kasus normal (`not_found`) dan penghapusan keluarga di luar Phase 1. Pada retry, `server` dibaca ulang, sehingga record yang kemudian dibuat perangkat lain terlihat `exists: true`.

**Catatan `conflict`:**
- `version` dan `code` di hasil inti adalah fakta saat konflik **pertama kali** terdeteksi, dan tidak berubah pada retry atau di `stored`.
- Pada pemrosesan pertama, `server` dibaca di dalam subtransaksi mutasi itu, tepat saat konflik terdeteksi, sehingga `server.version = version`.
- Pada retry, `server` menggambarkan state saat retry, sehingga `server.version` bisa lebih besar dari `version`. Ini disengaja: penyelesaian konflik (§8.1) dikirim sebagai mutasi baru dengan `base_version = server.version`. Memakai state lama hanya menghasilkan konflik berikutnya, dan snapshot jurnal tidak perlu disimpan.
- `server.data` adalah state `records` saat ini, bukan snapshot tersimpan. Pembacaannya melewati pemeriksaan `is_member` yang sama dengan `pull_changes`, jadi tidak membuka data lebih banyak dari `pull_changes`.

**`stored` pada D4** adalah hasil inti baris tersimpan, persis seperti yang akan dikembalikan pada retry D1–D3, tetapi **tanpa** `server`:
- `stored.seq`, `stored.code`, dan `stored.field` ikut dikirim bila berlaku untuk status itu (misalnya `seq` untuk `applied` berubah, `code`/`field` untuk `rejected`), dan `null` bila tidak.
- `server` sengaja tidak dikirim pada D4, karena isi yang dikirim bukan mutasi yang tersimpan. Klien yang butuh state terbaru memakai `pull_changes`.
- Tidak ada snapshot jurnal di `stored`.

#### 7.2.3 Versi kanonisasi `payload_hash` [revisi 5, kontrak versi 1 diperjelas di revisi 6, guard dan urutan vektor emas di revisi 7]

**Kontrak versi 1 (`payload_hash_version = 1`)**, ditetapkan di M3:
- Masukan: objek `jsonb_build_object('entity', entity, 'id', id, 'op', op, 'base_version', base_version, 'data', data)`. Untuk `delete`, `data` bernilai JSON `null`.
- Serialisasi: **keluaran `jsonb::text` PostgreSQL 17.12**, yaitu versi staging saat M3 diterapkan. Urutan key, key ganda, dan spasi dinormalisasi oleh `jsonb`. Angka **tidak** dinormalisasi lebih jauh: `1` dan `1.0` berbeda.
- Hash: `sha256(convert_to(<teks>, 'UTF8'))` dengan fungsi bawaan `sha256(bytea)`.
- **Volatilitas [revisi 9, AMD-12]:** `internal.mutation_hash_v1(p_entity text, p_id text, p_op text, p_base_version bigint, p_data jsonb) returns bytea` dideklarasikan **`STABLE`**, tidak `STRICT`. Katalog PostgreSQL 17.12 di staging: `jsonb_build_object` dan `convert_to` = `STABLE`, `jsonb_out` dan `sha256` = `IMMUTABLE`; fungsi yang memanggil fungsi `STABLE` tidak boleh `IMMUTABLE`. Kata "immutable" di dokumen ini merujuk ke **kontrak hasil**, bukan atribut volatilitas.

**Yang immutable adalah kontraknya, bukan teks fungsinya [revisi 6]:**
- Untuk setiap masukan, `internal.mutation_hash_v1` **wajib** menghasilkan hash yang **persis sama** dengan yang dihasilkan PostgreSQL 17.12 menurut kontrak di atas. Itulah yang menjamin hash historis tetap cocok saat retry.
- Implementasi awal di M3 memakai `jsonb::text` bawaan, karena di PostgreSQL 17.12 keduanya identik secara definisi.
- Bila serialisasi bawaan berubah di versi PostgreSQL lain, `_v1` **tidak** boleh ikut berubah. Isinya diganti dengan **implementasi kompatibilitas**, yaitu serializer eksplisit yang mereproduksi perilaku `jsonb::text` 17.12 byte per byte. Implementasi seperti itu **tetap versi 1**, karena hasilnya identik. Ia bukan versi kanonisasi baru.
- Mengganti `_v1` dengan serialisasi yang menghasilkan hash berbeda untuk masukan apa pun **dilarang**. Itu sama dengan mengubah hash historis secara diam-diam.

**Aturan kompatibilitas:**
1. **Hash historis tidak pernah diubah.** Tidak ada UPDATE, backfill, atau penghitungan ulang `payload_hash`/`payload_hash_version`, baik saat upgrade PostgreSQL maupun saat versi kanonisasi baru diperkenalkan. Baris ditolak di-UPDATE oleh trigger (§4.9).
2. **Perbandingan memakai versi milik baris tersimpan.** Saat `mutation_id` ditemukan, server menghitung hash isi yang masuk dengan `internal.mutation_hash_v<payload_hash_version baris>`, bukan dengan versi terbaru. Retry dari mutasi lama tetap cocok walaupun server sudah memakai versi kanonisasi baru.
3. **Versi baru hanya lewat migration.** Bila aturan kanonisasi harus berubah:
   - fungsi `internal.mutation_hash_v2` dibuat tanpa menyentuh `_v1`;
   - CHECK `payload_hash_version in (1, 2)` diperluas;
   - hanya mutasi **baru** (yang belum pernah tercatat) yang memakai versi 2. Baris versi 1 tetap versi 1 dan tetap dibandingkan dengan `_v1`.
   Fungsi versi lama tidak boleh dihapus selama masih ada baris yang memakainya. Versi baru bukan cara memperbaiki `_v1` yang rusak: kompatibilitas `_v1` tetap wajib (aturan 6).
4. **Versi kanonisasi tidak bergantung pada versi aplikasi.** Hash dihitung server dari isi yang diterima, bukan dari teks yang dikirim klien. Pembaruan aplikasi yang mengubah cara serialisasi JSON (urutan key, spasi) tidak memengaruhi hash.
5. **Syarat klien lintas versi aplikasi:** isi entri outbox yang sudah pernah dikirim **tidak boleh diubah oleh migrasi data lokal** saat aplikasi diperbarui, misalnya menambah field default atau mengubah format tanggal. Bila migrasi lokal harus mengubah isi entri yang belum terkonfirmasi, perubahan itu dikirim sebagai mutasi baru dengan `mutation_id` baru, setelah entri lama dikonfirmasi.
6. **Upgrade PostgreSQL dan kompatibilitas versi 1 [ditulis ulang di revisi 6; prosedur fail-safe di revisi 7]:**
   - **Vektor uji emas.** Tripel `(vector_id, masukan, hash yang diharapkan)` untuk PostgreSQL 17.12. Hash yang diharapkan hanya diterima bila keluaran `internal.mutation_hash_v1` **dan** oracle kontrak independen identik (aturan 8). Dibuat, disimpan, dan diverifikasi menurut urutan di aturan 8. Masukannya mencakup kasus tepi serialisasi:
     - urutan key (panjang key berbeda, key berawalan sama, key Unicode);
     - escape string (kutip, backslash, karakter kontrol, emoji/surrogate pair, karakter non-ASCII). `\u0000` ditolak `jsonb`, sehingga **tidak** bisa menjadi vektor emas (gagal V4 di aturan 8). Kasus itu diuji sebagai penolakan, di luar himpunan emas;
     - angka (bulat, desimal, `1` vs `1.0`, eksponen, negatif, nol, angka sangat besar, presisi tinggi);
     - `null`, boolean, array/objek kosong, dan nesting dalam;
     - semua entity aplikasi dengan data contoh dari fixture resmi `tests/fixtures/record-fixtures.ts`, yang diuji lolos validator aktif `src/lib/validation.ts` melalui `tests/unit/record-fixtures.test.ts`.
   - Vektor ini **tidak pernah dibuat ulang** dari versi PostgreSQL yang lebih baru. Ia menjadi definisi kontrak versi 1.
   - **Upgrade terencana** (dipicu pemilik proyek): sebelum upgrade, `_v1` dijalankan terhadap semua vektor emas di proyek uji atau branch dengan versi tujuan:
     - semua cocok → upgrade boleh dilakukan; setelahnya versi baru didaftarkan lewat aturan 7;
     - ada yang berbeda → implementasi kompatibilitas `_v1` disiapkan dan harus lolos **semua** vektor emas di versi tujuan sebelum diaktifkan.
   - **Upgrade tidak terencana** (upgrade terkelola Supabase, restore project yang di-pause ke versi lain, atau perpindahan infrastruktur): ditangani otomatis oleh guard di aturan 7. Penulisan berhenti dengan sendirinya sejak transaksi pertama di versi baru, **tanpa** bergantung pada pemberitahuan atau pada kecepatan pemilik proyek menjalankan tes.
   - **Bila kompatibilitas tidak bisa dijamin** (ada vektor yang gagal dan belum ada implementasi kompatibilitas yang lolos), versi baru **tidak** didaftarkan, sehingga `push_changes` tetap mengembalikan `sync_paused` sampai strategi pemulihan yang aman disetujui pemilik proyek:
     - `pull_changes` tetap tersedia;
     - klien memperlakukan `sync_paused` sebagai "sinkronisasi tulis sementara tidak tersedia", **menyimpan outbox** tanpa menghapus apa pun, dan mencoba lagi dengan backoff;
     - tidak ada mutasi yang diproses, dibandingkan, atau disimpan dengan hash yang mungkin berbeda, sehingga tidak ada `mutation_id_reused` palsu dan tidak ada mutasi yang diterapkan dua kali.
   - Pencabutan `EXECUTE push_changes` dari `authenticated` tetap tersedia sebagai **penghentian manual darurat** untuk masalah lain. Untuk upgrade, guard aturan 7 sudah cukup.
   - Versi kanonisasi baru (aturan 3) boleh diperkenalkan untuk mutasi baru, tetapi **tidak** menggantikan kewajiban kompatibilitas `_v1` untuk baris lama.

7. **Guard kompatibilitas hash di dalam `push_changes` [revisi 7]:**
   - **Daftar versi terverifikasi:** `internal.hash_v1_verified_server_versions()` adalah fungsi `IMMUTABLE` milik `postgres` di `internal`, tanpa grant, dengan tipe hasil **`integer[]`** **[revisi 9, AMD-12]** (pembanding: `current_setting('server_version_num')::integer = any(...)`). Ia mengembalikan array konstan `server_version_num` yang sudah terbukti lolos semua vektor emas. Nilai awalnya `{170012}` (PostgreSQL 17.12). Daftar hanya bisa diubah lewat migration; tidak ada tabel atau pengaturan yang bisa diubah saat runtime.
   - **Vektor kanari:** beberapa vektor emas (misalnya lima, mewakili urutan key, escape Unicode, angka desimal/eksponen, nesting, dan satu record nyata) ditanam sebagai konstanta di `push_changes`, lengkap dengan `vector_id`-nya. **Hash kanari** dihitung dengan `_v1` di setiap panggilan, sebagai bagian dari guard, dan hanya bila versi server terdaftar. Biayanya beberapa `sha256` per panggilan, yang dapat diabaikan. Hash kanari berbeda dari **hash mutasi**, yaitu `payload_hash` mutasi klien, yang hanya dihitung setelah guard lolos.
   - **Urutan di setiap panggilan [ditegaskan di revisi 8]:** guard dijalankan di §7.2 langkah 1, di dalam transaksi `push_changes` yang sama:

     | Urutan | Pemeriksaan | Bila gagal | Yang **sudah** dihitung saat gagal | Yang **tidak** pernah dihitung atau disentuh |
     |---|---|---|---|---|
     | 1 | `server_version_num` ∈ daftar terverifikasi | `sync_paused` | tidak ada hash | hash kanari, hash mutasi, `applied_mutations`, data mutasi |
     | 2 | Semua hash kanari = nilai yang diharapkan | `sync_paused` | hash kanari | hash mutasi, `applied_mutations`, data mutasi |
     | 3 | Lolos keduanya | — | hash kanari | (lanjut) hash mutasi dihitung di §7.2 langkah 3.1, setelah `lock_family` |

     Dengan kata lain, guard berjalan **sebelum hash mutasi dihitung atau data mutasi dibaca/ditulis**. Hash kanari adalah satu-satunya hash yang boleh dihitung sebelum guard selesai, dan hanya setelah pemeriksaan versi lolos.
   - **Mengapa ini fail-safe untuk upgrade tanpa pemberitahuan:**
     - versi server tidak bisa berubah di tengah transaksi;
     - setiap transaksi `push_changes` di versi yang belum terverifikasi pasti ditolak, berapa pun jeda antara upgrade dan tes manual;
     - karena itu tidak ada mutasi yang bisa tersimpan dengan `payload_hash_version = 1` yang dihitung oleh perilaku serialisasi versi baru, dan tidak ada retry yang dibandingkan dengan hash seperti itu.

     Tes "segera setelah upgrade" **tidak** dijadikan jaminan. Jaminannya ada di guard.
   - **Kapan `push_changes` aktif kembali:** hanya setelah migration verifikasi diterapkan untuk versi baru. Migration itu:
     1. di dalam blok `DO`, memeriksa bahwa himpunan vektor yang tertanam identik dengan file emas di Git (jumlah, `vector_id`, dan digest himpunan, aturan 8), lalu menjalankan **semua** vektor itu terhadap `_v1` (yang aktif, atau implementasi kompatibilitas yang dipasang di migration yang sama), dan membatalkan migration bila ada satu pun yang berbeda;
     2. baru kemudian menambahkan `server_version_num` baru ke `internal.hash_v1_verified_server_versions()`.

     Karena keduanya dalam satu transaksi migration, versi baru tidak mungkin terdaftar tanpa lolos vektor emas.
   - **Konsekuensi operasional (diterima):**
     - daftar memakai `server_version_num` **persis**, sehingga upgrade minor (misalnya 17.12 → 17.13) juga menghentikan penulisan sampai migration verifikasi diterapkan. Ini sengaja dipilih paling ketat;
     - melonggarkan pencocokan ke versi mayor saja memerlukan persetujuan pemilik proyek;
     - selama `sync_paused`, data tetap aman di outbox perangkat, tetapi tidak sampai ke perangkat lain.
   - `pull_changes` tidak memakai hash, jadi tidak diblokir guard.

8. **Urutan pembuatan, penyimpanan, dan verifikasi vektor emas [revisi 7; oracle independen dan pencocokan himpunan di revisi 8]:**

   **Oracle independen [revisi 8]:**
   - Masukan setiap vektor adalah literal objek JSON dengan **tepat** lima key: `entity`, `id`, `op`, `base_version` (bilangan bulat), dan `data`.
   - Untuk masukan `i`, ada dua hasil yang dihitung terpisah:
     - **implementasi yang diuji:** `internal.mutation_hash_v1(i->>'entity', i->>'id', i->>'op', (i->>'base_version')::bigint, i->'data')`;
     - **oracle kontrak:** `sha256(convert_to(i::jsonb::text, 'UTF8'))`. Ini ekspresi kontrak versi 1 (§7.2.3) yang ditulis langsung di query, **tanpa** memanggil `_v1` dan tanpa memakai kode M3.
   - Di PostgreSQL 17.12, oracle **adalah** definisi kontrak, sehingga menjadi pembanding independen untuk menguji `_v1`. Kesalahan di `_v1` (misalnya key salah eja, `base_version` terserialisasi sebagai string, `data` dibungkus dua kali, atau encoding lain) membuat keduanya berbeda.
   - Batas oracle: ia hanya independen dari **implementasi** `_v1`, bukan dari PostgreSQL. Ia sah sebagai oracle hanya di 17.12. Di versi lain, file emas memakai hash yang tersimpan, bukan oracle (aturan 6).

   **Identitas dan digest himpunan [revisi 8]:**
   - Setiap vektor punya `vector_id` yang stabil dan unik (misalnya `G001`, `G002`, ...).
   - **Format byte digest himpunan (dikunci):**
     - **Encoding:** seluruh byte string adalah UTF-8, tanpa BOM. Tidak ada normalisasi Unicode (NFC/NFD); byte diambil apa adanya.
     - **Satu vektor per baris.** Setiap baris terdiri atas tiga field yang dipisah TAB (`0x09`):
       1. `vector_id`: ASCII, `^[A-Za-z0-9_-]{1,32}$`;
       2. masukan: **satu objek JSON literal** dalam satu baris, persis seperti tertulis di file emas. Tidak memuat `0x0A`, `0x0D`, atau `0x09` mentah (karakter seperti itu di dalam string ditulis sebagai escape JSON), dan tanpa spasi di awal atau akhir;
       3. hash yang diharapkan: **64 karakter hex lowercase** (`[0-9a-f]{64}`).
     - **Pemisah baris:** LF (`0x0A`) di antara baris. **Tidak ada** LF setelah baris terakhir, dan tidak ada CR.
     - **Urutan:** baris diurutkan menurut `vector_id` dalam urutan byte ASCII (di SQL: `ORDER BY vector_id COLLATE "C"`). Urutan penulisan di file atau di M8 tidak berpengaruh.
     - **Digest:** SHA-256 dari byte string di atas, ditulis sebagai **64 karakter hex lowercase**.
   - **Ekspresi kanonik digest**, yang dipakai sama persis di semua tahap:

     ```sql
     encode(sha256(convert_to(
       string_agg(vector_id || E'\t' || input_literal || E'\t' || expected_hex,
                  E'\n' ORDER BY vector_id COLLATE "C"),
       'UTF8')), 'hex')
     ```

     - `string_agg` tidak menambahkan pemisah setelah elemen terakhir. `encode(..., 'hex')` selalu menghasilkan hex lowercase.
     - `input_literal` adalah **teks** masukan, bukan `jsonb::text`, sehingga digest tidak bergantung pada versi PostgreSQL.
     - Digest hanya boleh dihitung atas himpunan yang **lolos seluruh validasi tripel V1–V10** di bawah.
   - **Validasi tripel V1–V10 (satu definisi, dipakai di keempat titik):**

     | # | Pemeriksaan | Ketentuan |
     |---|---|---|
     | V1 | NULL | `vector_id`, `input_literal`, dan `expected_hex` **tidak** NULL. Diperiksa eksplisit (`count(*) = count(vector_id) = count(input_literal) = count(expected_hex)`) **sebelum** `string_agg`, karena `string_agg` diam-diam melewati elemen NULL |
     | V2 | Pola `vector_id` | `vector_id ~ '^[A-Za-z0-9_-]{1,32}$'` dan `octet_length(vector_id) = char_length(vector_id)` (ASCII saja) |
     | V3 | Keunikan `vector_id` | `count(DISTINCT vector_id) = count(*)` |
     | V4 | JSON valid | `input_literal::json` berhasil diparse. Kegagalan parse adalah error query, sehingga ikut menghentikan proses. `input_literal::jsonb` juga harus berhasil, karena hash memakai `jsonb` (`\u0000` gagal di sini) |
     | V5 | Objek dengan tepat lima key | `json_typeof(input_literal::json) = 'object'`. Key diperiksa dari tipe `json`, bukan `jsonb`, supaya key ganda tidak tersembunyi oleh deduplikasi `jsonb`: jumlah `json_object_keys` = 5, jumlah key berbeda = 5, dan himpunan key = `{entity, id, op, base_version, data}` |
     | V6 | Tipe field (sesuai kontrak §7.2.3, tidak diubah) | `entity`, `id`, `op`: `jsonb_typeof = 'string'`. `base_version`: `jsonb_typeof = 'number'`, teks angkanya `~ '^-?(0\|[1-9][0-9]*)$'` (bilangan bulat tanpa pecahan atau eksponen, sehingga `(i->>'base_version')::bigint` tidak mengubah nilai dan `jsonb_build_object` di `_v1` menghasilkan teks angka yang sama), dan berada dalam rentang `bigint`. `data`: `jsonb_typeof in ('object', 'null')`, yaitu objek untuk upsert/restore dan JSON `null` untuk delete, sesuai kontrak |
     | V7 | Format byte `input_literal` | Tanpa `0x09`, `0x0A`, `0x0D` mentah; tanpa spasi atau whitespace di awal dan akhir; tidak diawali BOM (`U+FEFF`). Tidak dinormalisasi |
     | V8 | Format `expected_hex` | `expected_hex ~ '^[0-9a-f]{64}$'` (lowercase, tepat 64 karakter) |
     | V9 | Jumlah vektor | `count(*)` = **jumlah vektor yang diharapkan** (`N`). `N` ditetapkan di tahap 3 sebagai jumlah masukan yang lolos tahap 2, lalu dicatat di header file emas dan di pesan commit bersama digest. Di tahap 4 dan M8, `N` dibaca dari nilai yang tercatat itu, bukan dihitung ulang dari data yang sedang diperiksa |
     | V10 | Fail closed | Satu pelanggaran V1–V9 saja menghentikan proses. Baris yang gagal **tidak** dihapus, diubah, dinormalisasi, atau dilewati. Digest tidak dikeluarkan, atau dikeluarkan sebagai NULL sehingga tidak bisa cocok dengan header |

     **Wujud fail closed di setiap titik:**
     - **Query dan file SELECT-only** (tahap 3, file emas, tahap 4): satu baris putusan `pass` = AND dari V1–V9, pemeriksaan hash, dan kecocokan digest. Digest hanya dihitung bila V1–V9 lolos (selain itu NULL), dan proses berhenti bila `pass` bukan `true`. Kegagalan parse V4 menghentikan query dengan error.
     - **Blok `DO` M8** (tahap 5): setiap pelanggaran memicu `RAISE EXCEPTION`, sehingga migration dibatalkan dan `GRANT` tidak terjadi.
   - Digest ini dicatat di header file emas dan di pesan commit.
   - **Pemakaian yang sama di setiap titik:**
     - pembuatan digest (tahap 3);
     - file emas, yang menghitung ulang digest saat dijalankan (tahap 3–4);
     - verifikasi SQL di staging (tahap 4);
     - blok `DO` M8 (tahap 5).

     Keempatnya menjalankan validasi tripel V1–V10 yang sama dengan `N` yang sama, lalu ekspresi kanonik yang sama, atas himpunan tripel yang sama. Tidak ada mekanisme digest kedua.


   | Tahap | Kapan | Yang dilakukan | Prasyarat operasional |
   |---|---|---|---|
   | 1 | **A4.2**, saat M3 diterapkan di staging PostgreSQL 17.12 | M3 membuat `internal.mutation_hash_v1` dan `internal.hash_v1_verified_server_versions()` = `{170012}`. Belum ada `push_changes` (M8), jadi belum ada mutasi yang ditulis | Staging terverifikasi 17.12 (`server_version_num = 170012`) sebelum M3 |
   | 2 | **A4.2**, tepat setelah verifikasi M3 lulus | Daftar masukan disusun (dengan `vector_id`). Satu query SELECT-only di staging 17.12 menghitung **kedua** hasil untuk setiap masukan: `_v1(...)` dan oracle kontrak. Query yang sama memeriksa `bool_and(hasil_v1 = hasil_oracle)` atas **seluruh** vektor. **Bila satu saja berbeda, proses berhenti:** tidak ada file emas yang dibuat atau disimpan, M3 dianggap gagal verifikasi, dan perbaikannya diajukan untuk diputuskan (bukan diakali dengan membuang vektor yang gagal). Hanya bila semua identik, hash yang diharapkan diambil dari hasil itu | `server_version_num = 170012`. Tidak ada perubahan skema atau data |
   | 3 | **A4.2**, sebelum M4 | Tripel `(vector_id, masukan, hash)` disimpan di `supabase/verification/<versi M3>_mutation_hash_v1_golden.sql`, dengan masukan sebagai literal teks satu baris dan hash sebagai hex lowercase. `N` ditetapkan sebagai jumlah masukan yang lolos tahap 2. Himpunan divalidasi dengan V1–V10, lalu digest dihitung dengan ekspresi kanonik (format byte di atas). `N` dan digest ditulis di header file. File ini SELECT-only. Saat dijalankan, ia memeriksa untuk setiap vektor bahwa `_v1(masukan) = hash`; **khusus** bila `server_version_num = 170012`, juga `oracle(masukan) = hash`. Ia juga menjalankan V1–V10 (dengan `N` dari header), menghitung ulang digest himpunan dengan ekspresi kanonik, membandingkannya dengan nilai di header, dan mengeluarkan satu putusan `pass`. File ini masuk Git bersama dokumentasi M3. SHA-256 file, `N`, dan digest himpunan dicatat di pesan commit, seperti aturan migration di `supabase/README.md` | Validasi tahap 2 lulus. File disetujui pemilik proyek. Sejak tahap ini, isinya **tidak boleh diubah atau dibuat ulang** |
   | 4 | **A4.2**, segera setelah tahap 3 | File vektor emas dari Git dijalankan di staging 17.12. Validasi V1–V10 harus lolos (dengan `N` dari header), dan **semua** vektor harus lolos ketiga pemeriksaan (`_v1`, oracle, digest), sehingga putusan `pass = true`. Ini membuktikan bahwa konstanta yang tersimpan sama dengan keluaran database, sama dengan kontrak, dan tidak ada vektor yang hilang atau bertambah | Lulus sebelum M4 |
   | 5 | **A4.3**, saat M8 diterapkan | M8 membuat `push_changes` dengan guard (aturan 7) dan kanari yang disalin dari file emas. Blok `DO` di M8 memuat **seluruh** tripel vektor, yang disalin mekanis dari file Git, lalu: (a) menjalankan validasi tripel V1–V10, dengan `N` yang disalin dari file Git; (b) menghitung digest himpunan atas tripel yang tertanam dengan ekspresi kanonik yang sama, lalu membandingkannya dengan digest yang tercatat di file Git; (c) memeriksa bahwa setiap kanari di `push_changes` cocok dengan tripel ber-`vector_id` sama di himpunan; (d) menjalankan `_v1` untuk setiap vektor. Bila salah satu gagal, M8 dibatalkan. Sebelum M8 diterapkan, isi blok vektor M8 juga dibandingkan teks per teks dengan file Git sebagai bagian review (§15 butir 33). `GRANT EXECUTE push_changes TO authenticated` tetap pernyataan **terakhir** M8, jadi `push_changes` hanya bisa dipanggil bila semua pemeriksaan lolos | Semua pemeriksaan lolos di transaksi M8 |
   | 6 | A4.3 dan seterusnya (tes, upgrade, migration verifikasi versi baru, produksi C1) | Selalu memakai file vektor emas yang **sama** dari tahap 3. Tidak pernah dibuat ulang | — |

   Di produksi (C1, setelah disetujui), vektor emas yang sama dijalankan sebelum `push_changes` diberi `GRANT`, dengan cara yang sama seperti tahap 5. Bila produksi bukan 17.12, berlaku aturan 7: versinya harus lolos vektor emas staging dan didaftarkan lewat migration verifikasi.

**Referensi media:** `mediaIds`/`mediaId`/`photoMediaId` **tidak** diwajibkan sudah ada di `media_objects` (RF-A), karena metadata media bisa datang belakangan lewat antrean terpisah.

### 7.3 `pull_changes(p_family_id, p_since_seq, p_limit <= 500)`

- Cek argumen: `p_since_seq` tidak null dan ≥ 0, `1 ≤ p_limit ≤ 500`; selain itu `invalid_argument` **[revisi 9, AMD-7]**.
- Cek `is_member`. Keluarga `archived` tetap boleh di-pull.
- **Protokol pembacaan [revisi 9, AMD-7]:**
  1. **High-water mark dibaca lebih dulu:** `hw := families.last_seq` untuk keluarga itu.
  2. **Cursor di depan:** bila `p_since_seq > hw` → error `cursor_ahead`, tanpa data. Klien mereset cursor keluarga itu ke 0 dan melakukan pull penuh; outbox tidak tersentuh. Tanpa aturan ini, cursor dari keluarga lain atau dari restore IndexedDB menghasilkan halaman kosong selamanya.
  3. **Satu statement:** baris dengan `p_since_seq < seq <= hw` dari `records`, `media_objects`, `family_settings`, `family_members`, `devices`, dan `owner_transfers` dibaca dalam **satu** statement `UNION ALL`, diurutkan menurut `seq`, dengan `limit p_limit + 1`. Satu statement berarti satu snapshot; batas `seq <= hw` memastikan cursor tidak pernah melompati seq yang belum terlihat (I1, §7.1).
  4. **Batas halaman:** bila jumlah baris ≤ `p_limit`, semua dikirim, `next_seq = hw`, `has_more = false`. Bila lebih, `s` = seq baris ke-`p_limit`; semua baris dengan seq ≤ `s` dikirim (termasuk seluruh baris ber-seq `s`, sehingga satu seq tidak pernah terpotong walau I2 dilanggar di tabel M1), `next_seq = s`, `has_more = true`.
  5. **Lubang seq:** bila rentang `(p_since_seq, hw]` hanya berisi lubang, halaman kosong dengan `next_seq = hw` dan `has_more = false`. Setiap panggilan dengan `p_since_seq < hw` maju: minimal satu baris, atau cursor melompat ke `hw`. Halaman kosong dengan `has_more = true` tidak mungkin.
- Kode hasil pull: `invalid_argument`, `not_member`, `cursor_ahead`, dan `client_outdated` (K13).
- Klien menerapkan baris per `version`: baris dengan `version` ≤ versi server yang sudah dikenal lokal diabaikan, lalu `next_seq` disimpan setelah halaman diterapkan atomik.
- **Header respons minimum [Q4-B, final].** Header hanya berisi metadata sinkronisasi:

  | Field | Alasan diperlukan |
  |---|---|
  | `family_id` | Konfirmasi keluarga yang ditarik |
  | `since_seq`, `next_seq`, `has_more`, `last_seq` | Cursor dan paging. `last_seq` = `hw` (revisi 9) |
  | `protocol_version` (versi server) dan `min_protocol_version` | Klien versi lama tahu harus memperbarui aplikasi (K13) |
  | `family_status` (`active`/`archived`) | Klien berhenti mengirim push ke keluarga yang diarsipkan |
  | `replaced_by` (UUID saja, bila ada) | Prosedur penggantian keluarga (RF-A §5) |

  Header **tidak** memuat email, nama keluarga, daftar anggota, peran, `owner_epoch`, atau data lain yang tidak dibutuhkan untuk sinkronisasi. Perubahan keanggotaan tetap sampai ke perangkat sebagai **baris perubahan** `family_members` (RF-A), dengan kolom `user_id`, `display_name`, `role`, `joined_at`, `removed_at`, dan `seq`. Baris itu **tanpa email**, dan hanya dikirim saat barisnya berubah.
- Tidak ada RPC atau tabel dalam desain ini yang mengembalikan email anggota lain. Email penerima undangan hanya terlihat oleh owner lewat `list_invitations`.
- Tombstone dikirim tanpa isi.
- Hanya-baca, jadi tanpa lock.

---

## 8. Alur konflik, tombstone, dan pemulihan

### 8.1 Konflik (versi server, bukan jam perangkat) [DISETUJUI RF-A]

1. Klien mengirim `base_version`, yaitu versi server yang terakhir ia ketahui.
2. Server membalas `conflict` dengan isi dan versi server. Pada pengiriman ulang, isi dan versi server dibaca ulang saat itu (§7.2.2).
3. Klien menggabung tiga arah:
   - `before` (dasar, dari outbox), `after` (lokal), dan `server`;
   - field berbeda yang diubah masing-masing pihak digabung otomatis, lalu dikirim ulang sebagai mutasi baru dengan `base_version` = versi server;
   - `mediaIds` digabung sebagai himpunan;
   - field yang sama diubah kedua pihak masuk ke `syncConflicts`;
   - **[revisi 9, AMD-13]** bila hasil gabungan sama dengan `server.data` (termasuk kasus isi identik), klien **tidak** mengirim mutasi baru: ia mengadopsi `server.version` dan menandai entri outbox selesai.
4. Waktu `updatedAt` di dalam `data` tidak pernah menentukan pemenang.
5. **Tindakan klien untuk kode lain [revisi 9, AMD-4]:** `deleted` → tawarkan `restore` (`base_version = server.version`) atau terima penghapusan; `not_deleted` → gabung seperti `version_mismatch`; `not_found` pada upsert → kirim ulang sebagai record baru (`base_version = 0`, mutasi baru); `not_found` pada restore → kirim sebagai upsert `base_version = 0`; `noop_already_deleted` → selesai; `record_constraint` dan kode validator → tampilkan, isi tetap di outbox sebagai "ditolak". Tidak ada tindakan untuk `noop_identical`, karena kode itu tidak ada lagi.

### 8.2 Tombstone [DISETUJUI RF-B]

- **Penghapusan:** `data = null`, isi lama hanya disimpan di `audit_log.before`, lalu `deleted_*` diisi dan `version` naik.
- **Masa simpan:** tombstone disimpan selama keluarga ada, termasuk saat keluarga diarsipkan. Tidak ada job yang menghapus tombstone, sehingga perangkat yang lama offline tetap menerima semua penghapusan.
- **Media tidak tersentuh:** tombstone record **tidak** mengubah `media_objects` maupun objek Storage. Pull tombstone di klien juga tidak menyentuh `db.media`.

### 8.3 Pemulihan record

| Sumber isi | Jalur |
|---|---|
| Versi lokal yang belum terkirim (konflik edit vs hapus) | `restore` dengan `data` dari perangkat |
| Snapshot audit ≤ 12 bulan | `get_deleted_snapshot(family_id, entity, id)` (`is_member`) mengembalikan `before` dari `delete` terakhir, lalu klien mengirim `restore` |
| Backup ZIP | Restore mode Gabungkan → tombol "Pulihkan dari backup ini" → `restore` |
| Tidak ada sumber | UI: "Isi catatan ini sudah tidak tersimpan di cloud" |

`restore` selalu divalidasi ulang dan mensyaratkan `base_version` sama dengan versi tombstone.

### 8.4 Kasus khusus

| Kasus | Penanganan |
|---|---|
| Dua perangkat membuat ID sama | Tidak realistis untuk UUIDv4. Bila terjadi, perangkat kedua mendapat `conflict` |
| Profil `'main'`: perangkat baru bergabung dengan profil seed | Klien tidak mengirim seed. Ia menarik profil server dulu (RF-A §4a) |
| Sesi tidur aktif ganda dari dua perangkat offline | Perangkat kedua mendapat `invariant`, dan UI meminta penyelesaian |
| Sesi tidur bertabrakan (bukan aktif ganda) | Tidak ditolak server (K11). Klien menampilkan peringatan saat pull |
| Perangkat pensiun yang masih punya outbox | `device_retired`. Outbox tidak dibuang; klien menawarkan pendaftaran ulang (RF-B §10) |

---

## 9. Alur audit

```text
RPC (security definer)
  └─ internal.write_audit(p_family_id, p_actor_kind, p_op, p_entity, p_record_id, p_version,
                           p_before, p_after, p_note, p_device_id, p_mutation_id)   -- revisi 9, AMD-3
       ├─ actor = auth.uid() untuk 'user' (tidak bisa diberikan pemanggil); null untuk 'admin'/'system'
       ├─ device_id, mutation_id = parameter eksplisit
       └─ INSERT public.audit_log        ← satu-satunya jalur tulis
```

**Aturan parameter `write_audit` [revisi 9, AMD-3]:**
- `returns bigint` (`audit_log.id`), `LANGUAGE plpgsql`, bukan `SECURITY DEFINER` (dipanggil RPC definer milik `postgres`), `search_path = ''`, tanpa grant.
- Kesebelas parameter tanpa default, sehingga setiap pemanggil menulis konteks mutasi secara eksplisit. Tidak ada setting sesi untuk `device_id`/`mutation_id`, jadi atribusi dalam satu batch tidak bisa basi.
- `p_actor_kind = 'user'` tanpa `auth.uid()` → error (`insufficient_privilege`).
- Op record (`create`, `update`, `delete`, `restore`) wajib `p_device_id`, `p_mutation_id`, dan `p_version` non-null; selain itu error (`invalid_parameter_value`).
- Op administratif boleh `NULL` untuk `p_device_id`/`p_mutation_id` bila memang tanpa konteks mutasi.
- Error ini adalah bug pemanggil: di `push_changes` tidak ditangkap handler dan membatalkan batch.
- **Keterlacakan seq:** `audit_log` tidak punya kolom `seq`. Audit op record dihubungkan ke seq lewat `applied_mutations (family_id, mutation_id)`. Audit administratif **tidak** terlacak ke seq (tanpa `mutation_id`, dan tabel M1 hanya menyimpan seq terakhir baris); penelusurannya memakai `family_id`, `entity`, `record_id`, dan `at`. Keterbatasan ini diterima.

| Langkah | Isi |
|---|---|
| Pencatatan | Ditulis di transaksi yang sama dengan perubahannya, sehingga perubahan tanpa audit tidak mungkin terjadi |
| Snapshot | `before`/`after` hanya untuk record dan pengaturan. Untuk media, snapshot hanya berisi metadata. Untuk keanggotaan dan undangan, snapshot hanya berisi kolom non-rahasia (tanpa `code_hash`, tanpa email penuh) [USULAN] |
| Pembacaan | `list_audit` (metadata) dan `get_deleted_snapshot` (K5) |
| Append-only | Grant, trigger per baris, dan trigger `TRUNCATE` (§4.8) |
| Purge 12 bulan | `internal.purge_audit_snapshots()` lewat `pg_cron` sesuai Lampiran C (batch 5.000, maksimal 20 batch, time budget 90 s), di migration pemeliharaan |
| Batas | `postgres` dan `supabase_admin` dapat melewati trigger. Batas ini sudah diterima di Lampiran C.4 |

---

## 10. Risiko keamanan

| # | Risiko | Tingkat | Mitigasi dalam desain |
|---|---|---|---|
| R1 | Default privileges memberi `TRUNCATE`/`TRIGGER`/`REFERENCES`/`MAINTAIN` pada tabel baru ke `anon`/`authenticated`/`service_role` (T8). `TRUNCATE` tidak tunduk pada RLS | **Tinggi** bila terlewat | Aturan G1 di setiap migration, ditambah tes katalog yang menolak hak apa pun selain `SELECT` untuk `authenticated` |
| R2 | RPC `SECURITY DEFINER` tanpa pemeriksaan keanggotaan bisa membuka data lintas keluarga | Tinggi | Setiap RPC memeriksa `is_member`/`is_owner` di awal. `family_id` tidak pernah diambil dari isi mutasi. Tes lintas keluarga untuk setiap RPC. `search_path = ''` |
| R3 | `search_path` hijacking | Sedang | `SET search_path = ''` dan nama objek lengkap di semua fungsi definer |
| R4 | Kode undangan bocor atau ditebak | Sedang | ≥ 128 bit, hanya hash yang disimpan, sekali pakai, TTL, bisa dicabut, pesan error seragam. K2 (pengikatan ke email Auth terverifikasi, §4.3.3) membuat kode bocor tidak berguna bagi akun lain |
| R5 | Pendaftaran Auth terbuka: siapa pun bisa membuat akun lewat OTP | Rendah | Akun tanpa keanggotaan tidak membaca apa pun (RLS). Pantau MAU dan rate limit OTP. Pendaftaran tidak bisa dimatikan karena `accept_invitation` membutuhkan akun baru |
| R6 | Data API membuka `SELECT` massal pada `records`/`audit_log` | Sedang | RLS `is_member`. `audit_log` tanpa `SELECT` langsung (K5). Batas egress dipantau |
| R7 | Perangkat pensiun atau anggota dikeluarkan masih memegang JWT | Sedang | Pemeriksaan keanggotaan dilakukan per panggilan (bukan dari claim JWT), dan perangkat diperiksa di `push_changes`. Signed URL tetap berlaku ≤ 300 s |
| R8 | `service_role` di Edge Function bocor, atau Edge Function dipakai untuk bertindak atas nama pengguna lain | Tinggi | Tidak ada grant tabel atau RPC `public`/`internal` untuk `service_role` (G1–G3). Edge Function meneruskan JWT **pemanggilnya sendiri** ke RPC, dan memakai `service_role` hanya untuk Storage `remove()` (§3.5, K20 revisi 1). Yang bisa dilakukan dengan kunci bocor hanya menghapus atau membaca objek Storage; data jurnal dan tabel tidak terjangkau |
| R9 | Watermark D8 naik untuk mutasi yang sebenarnya gagal | Tinggi (kehilangan data) | Hanya hasil terminal yang menaikkan watermark. Error tak terduga membatalkan seluruh transaksi utama, termasuk hasil dan kenaikan watermark mutasi sebelumnya dalam batch (§7.2 langkah 4, revisi 5). Tes khusus dengan timeout yang disuntikkan |
| R10 | Seq ter-commit tidak berurutan sehingga pull melewatkan baris | Tinggi | `lock_family` wajib di semua penulis seq, dengan tes konkuren dan pemindaian definisi (§7.1). **Revisi 9:** pull memakai high-water mark dan satu statement, batas halaman tidak memotong seq, lubang seq dilompati ke `hw`, dan seq `records` unik (I1–I5, §7.3) |
| R11 | Validator server berbeda dengan `validation.ts` | Sedang | Fixture bersama. Mutasi yang ditolak tampil sebagai `rejected`, tidak hilang |
| R12 | Data kesehatan ada di snapshot audit selama 12 bulan, dan dapat dibaca admin project (tanpa E2EE) | Diterima | Keputusan RF-B dan fase 1 tanpa E2EE. Teks privasi |
| R13 | Owner hilang | Sedang | `admin_recover_owner` di `internal`, lewat SQL Editor (RF-C), di migration pemeliharaan |
| R14 | FK ke `auth.users` menghalangi penghapusan akun dari dashboard (K19) | Rendah | Disengaja: akun yang masih menjadi anggota tidak boleh hilang diam-diam. Prosedur hapus akun terpisah |
| R15 | Tabel `internal` tidak otomatis mendapat RLS (T10) | Rendah | `ENABLE ROW LEVEL SECURITY` eksplisit, dicek oleh tes katalog |
| R16 | Kuota DB 500 MB | Sedang | Risiko B: `audit_log` paling besar. Purge 12 bulan dan `usage_report` di fase berikutnya |
| R17 | DoS cooldown pada undangan sah: pemegang kode bocor (dengan beberapa akun) memicu cooldown per undangan berulang kali | Rendah | Kode hanya dikirim ke penerima. Cooldown tidak mencabut undangan. Owner melihat ringkasan mismatch di `list_invitations`, lalu bisa mencabut dan menerbitkan kode baru. **Belum terselesaikan sepenuhnya**, diterima sebagai batas Q4-A |
| R18 | Respons `cooldown` per undangan (langkah 6) dan `email_unverified` (langkah 9) muncul hanya bila kode valid, sehingga membedakannya dari `invite_invalid` | Rendah | Hanya terlihat oleh pemegang kode, yang sudah tahu kodenya valid. Kode tetap tidak bisa ditebak (≥ 128 bit, rate limit A, cooldown B). Diterima |
| R19 | Hak `postgres` membaca `auth.users` belum diverifikasi | Sedang (menghambat A4.3) | NEEDS VERIFICATION dengan query katalog read-only sebelum RPC undangan dibuat. Bila tidak ada, implementasi berhenti dan alternatif diajukan. Tidak ada fallback ke email dari klien (§4.3.3) |
| R20 | Email akun berubah setelah undangan dibuat, atau penyedia email memperlakukan `a.b+x@` sama dengan `ab@` | Rendah | Pembanding selalu email Auth **saat ini** yang terverifikasi. Normalisasi hanya `lower(btrim())`, tanpa aturan khusus penyedia. Bila tidak cocok, owner membuat undangan baru dengan alamat yang tepat |
| R21 | `seq_reused` menghentikan sinkronisasi perangkat yang penghitung `client_seq`-nya mundur (misalnya restore IndexedDB dari salinan lama) | Sedang | Tidak ada data yang dibuang: outbox tetap di perangkat, dan registrasi ulang dengan `device_id` baru memulihkan sinkronisasi (§7.2 langkah 3.3, §7.2.1 kasus N1). Alur klien dirancang di fase klien |
| R22 | Pemadatan `applied_mutations` (K7, ditunda) akan merusak invarian `client_seq ≤ watermark`, aturan `seq_reused`, dan rekonstruksi hasil (D1–D4) bila dilakukan tanpa desain ulang | Rendah (ditunda) | Dicatat di §4.9. K7 wajib meninjau ulang §7.2 langkah 3.2–3.3 dan §7.2.1–§7.2.3 sebelum diaktifkan |
| R23 | `payload_hash` berbeda untuk isi yang secara makna sama, sehingga retry yang sah menjadi `mutation_id_reused`. Penyebab yang mungkin: angka `1` vs `1.0`, migrasi data lokal saat aplikasi diperbarui yang mengubah isi outbox, atau perubahan aturan kanonisasi di server | Rendah | (1) Hash dihitung server dari `jsonb`, jadi urutan key dan spasi dari versi aplikasi mana pun tidak berpengaruh. (2) Kanonisasi berversi dan immutable: `payload_hash_version`, kontrak `_v1` terkunci pada hasil PostgreSQL 17.12 dan dibuktikan dengan vektor uji emas (revisi 6), dan perbandingan memakai versi milik baris (§7.2.3). (3) Syarat klien: isi outbox yang sudah dikirim tidak diubah, termasuk oleh migrasi lokal (§7.2.3 aturan 5). (4) D4 tetap bisa dipulihkan tanpa kehilangan data. Diuji dengan vektor uji dan skenario lintas versi di §15 butir 25 |
| R26 | Upgrade PostgreSQL (terencana, terkelola Supabase tanpa pemberitahuan, atau restore ke versi lain) mengubah keluaran `jsonb::text`, sehingga hash mutasi baru atau retry tidak lagi sesuai dengan hash historis PostgreSQL 17.12. Akibatnya: baris baru tersimpan dengan hash yang salah sebagai versi 1, atau D4 palsu | Rendah (kemungkinan), Tinggi (dampak) | **Guard di `push_changes`** (§7.2.3 aturan 7): penulisan hanya diproses bila `server_version_num` ada di daftar terverifikasi **dan** vektor kanari cocok. Setiap transaksi di versi baru ditolak `sync_paused` sebelum hash mutasi dihitung atau data mutasi dibaca/ditulis (versi tidak terdaftar: kanari pun tidak dihitung), tanpa bergantung pada pemberitahuan atau tes manual. Versi baru didaftarkan hanya lewat migration yang di transaksi yang sama membuktikan **semua** vektor emas (dari Git, dihasilkan di 17.12 dan divalidasi terhadap oracle kontrak independen) cocok. Bila tidak bisa dibuktikan, penulisan tetap berhenti sampai strategi pemulihan disetujui. Hash historis tidak pernah dihitung ulang. **Risiko residual yang tidak sepenuhnya tertangani:** (1) perubahan serialisasi **tanpa** perubahan `server_version_num` (misalnya build yang di-patch dengan nomor versi sama) hanya terdeteksi bila menyentuh vektor kanari, dan masukan di luar kanari bisa tersimpan dengan hash berbeda; (2) vektor emas hanya membuktikan kasus yang diuji, sehingga verifikasi versi baru bisa lolos walaupun ada masukan langka yang berbeda; (3) guard dan blok verifikasi M8 bergantung pada kebenaran implementasinya sendiri, yang diuji di §15 butir 25 dan 30–33; (4) ketersediaan: setiap upgrade, termasuk minor, menghentikan penulisan sampai migration verifikasi diterapkan, tanpa kehilangan data karena outbox tetap di perangkat; (5) oracle kontrak hanya independen dari implementasi `_v1`, bukan dari PostgreSQL 17.12 itu sendiri. Bila serialisasi 17.12 sendiri punya perilaku yang tidak diinginkan, perilaku itu menjadi bagian kontrak versi 1 |
| R24 | Klien yang mengedit entri outbox setelah pengiriman (pola penggabungan edit) memicu `mutation_id_reused` | Sedang (fase klien) | Syarat klien di §7.2.1: entri outbox yang pernah dikirim tidak diubah. Server menolak tanpa menerapkan dan mengembalikan `stored` agar klien bisa memulihkan. Harus ditegakkan dan diuji saat desain klien |
| R25 | Respons retry `conflict` memakai state server terkini, bukan state saat konflik pertama | Diterima | Disengaja (§7.2.2): klien selalu menggabung terhadap state terbaru. `version`/`code` asli tetap dikembalikan untuk diagnosis |

---

## 11. Urutan migration yang disarankan

Setiap migration mengikuti `supabase/README.md`: satu tujuan per file, file verifikasi SELECT-only, hash disetujui owner, uji kanari, dan tes katalog (G4/G5). Nama di bawah ini sementara; versi akhirnya diberikan oleh server. M1 dan M2 sudah diterapkan dengan nama final `family_core` dan `family_invitations` (header).

| # | Nama | Isi | Prasyarat |
|---|---|---|---|
| **M1** | `family_core` | `families`, `family_members` (+ `one_active_owner`, constraint trigger satu owner, `family_archived` + `one_active_family_per_user` + constraint trigger konsistensi), `devices`, `family_settings`, `owner_transfers`. Ditambah `public.is_member`/`is_owner`, `internal.lock_family`, `internal.next_seq`, RLS SELECT, dan G1–G3 | A3 ✔ |
| **M2** | `family_invitations` | `internal.family_invitations` (`invited_email` NOT NULL, CHECK normalisasi, kolom cooldown per undangan, index undangan aktif per email), `internal.invitation_attempts`, dan `internal.invitation_user_state` (§4.3–§4.3.3), beserta index dan RLS | M1, K1, K2, K4, K15, Q4-A |
| **M3** | `sync_storage` | (1) `records`: CHECK tombstone, CHECK identitas null-safe dan ukuran `octet_length(data::text) <= 65536`, `one_active_sleep`, UNIQUE `records_family_seq_key (family_id, seq)`, nama constraint kontrak (§4.7). (2) `internal.applied_mutations`: PK `(family_id, mutation_id)`, FK `family_id`, UNIQUE `(family_id, device_id, client_seq)`, kolom `payload_hash`/`payload_hash_version`/`entity`/`record_id`/`result_code`/`result_field`, CHECK `applied_mutations_result_shape` null-safe tanpa `noop_identical`, trigger tolak UPDATE (§4.9). (3) `public.audit_log` dengan CHECK `(op, entity)`, tiga index (purge: `before is not null or after is not null`), trigger append-only dengan syarat purge §4.8 dan trigger `TRUNCATE`. (4) `internal.write_audit` dengan `p_device_id`/`p_mutation_id` (§9). (5) `internal.mutation_hash_v1` (`STABLE`) dan `internal.hash_v1_verified_server_versions()` (`integer[]`) = `{170012}`. Vektor emas **dihasilkan setelah** M3 diterapkan, dari fungsi yang sudah ada di staging 17.12, **divalidasi terhadap oracle kontrak independen** (`sha256(convert_to(i::jsonb::text,'UTF8'))`), lalu disimpan dengan `vector_id` dan digest himpunan di file verifikasi dan masuk Git. Bila validasi oracle gagal, file tidak dibuat (§7.2.3 aturan 8 tahap 2–4). Spesifikasi turunan: `docs/cloud-sync/M3-SYNC-STORAGE-DESIGN.md` revisi 3 | M1, K5, K6, K10 |
| **M4** | `media_metadata` | Tabel `media_objects` saja | M1, K8 |
| **M5** | `record_validation` | `internal.validate_record` dan fixture SQL, termasuk paritas dengan setiap CHECK `records_*` (§7.2 langkah 3.4, revisi 9) | M3, fixture dari `validation.ts` |
| **M6** | `family_rpc` | `create_family`, RPC undangan, `remove_member`, `leave_family`, RPC perangkat, `update_family_settings` | M1–M3, K3 |
| **M7** | `owner_transfer_rpc` | Empat RPC pengalihan dan ekspirasi lazy | M6 |
| **M8** | `sync_rpc` | `push_changes` (dengan guard kompatibilitas hash dan kanari, §7.2.3 aturan 7), `pull_changes`, `get_deleted_snapshot`, `list_audit`. Blok `DO` memuat **seluruh** tripel vektor dari file Git, memeriksa jumlah, `vector_id`, digest himpunan, dan kecocokan kanari, lalu menjalankan semua vektor; migration dibatalkan bila ada yang berbeda. `GRANT EXECUTE push_changes TO authenticated` adalah pernyataan terakhir (§7.2.3 aturan 8 tahap 5) | M3–M6, K13, file vektor emas di Git |
| M9 | `media_rpc_storage` | Bucket privat, policy `storage.objects`, RPC media | M4, uji B5 (Storage) |
| M10 | `cleanup` | `cleanup_batches`/`items`, lease D7-A2, RPC persetujuan | M9, Edge Function |
| M11 | `maintenance` | `pg_cron`, `internal.maintenance_runs`, purge (predikat §4.8, revisi 9), `expire_pending_requests`, `admin_recover_owner` | Uji A.1 / B1 |

**A4.2 (disetujui, K18):** M1–M4. Masing-masing di-apply terpisah dan diverifikasi sebelum migration berikutnya. Setelah M3 lulus verifikasi dan sebelum M4, vektor emas dihasilkan, divalidasi terhadap oracle kontrak, disimpan di Git, dan diverifikasi ulang (§7.2.3 aturan 8 tahap 2–4). Langkah ini SELECT-only dan tidak mengubah skema. RPC (M5–M8) masuk A4.3 setelah skemanya stabil.

---

## 12. Pemeriksaan silang dan keputusan yang membutuhkan persetujuan

### 12.1 Pemeriksaan silang terhadap arsitektur yang disetujui

| Keputusan yang disetujui | Di desain ini | Status |
|---|---|---|
| Supabase Auth, OTP email bukan magic link | §6, tanpa Admin API | Konsisten |
| Model keluarga dengan undangan anggota | §4.3, §6 | Konsisten. Nama tabel dan pengikatan email: K1, K2 |
| Satu owner aktif per keluarga | Unique partial index + constraint trigger deferred | Konsisten (RF-C) |
| Anggota boleh CRUD jurnal | `push_changes` untuk semua anggota | Konsisten |
| Semua perubahan cloud lewat RPC | Tidak ada policy atau grant tulis | Konsisten |
| RLS wajib di semua tabel yang dapat diakses API | RLS di semua tabel, termasuk `internal` | Konsisten |
| Service role tidak di frontend | G1/G2, §3.5, R8 | Konsisten. `service_role` hanya untuk Storage administratif (K20 revisi 1) |
| Generic records (`entity`, `id`, `family_id`, `data`, `version`, `seq`, metadata) | §4.7 | Konsisten |
| Tombstone, bukan hapus langsung | §8.2. Tombstone tanpa isi (RF-B) | Konsisten |
| Audit log riwayat perubahan, snapshot 12 bulan | §4.8, §9 | Konsisten. Cara membaca: K5 |
| Outbox lokal, konflik memakai versi server | §7, §8.1 | Konsisten |
| Media: metadata terpisah, bucket privat, generasi upload | §4.10 | Konsisten. Batas nama dan ukuran: K8 |
| Tidak ada penghapusan otomatis media lokal | T4, §8.2 | Konsisten |
| Backup ZIP lokal tetap ada | Tidak tersentuh | Konsisten |
| D8 `client_seq` dan watermark | §4.5, §4.9, §7.2 | Konsisten. Aturan watermark dirinci (R9) |
| D7 lease A2 | Ditunda ke M10 | Konsisten |
| `owner_epoch`, request → accept | §4.1, §4.4 | Konsisten |

**Konflik atau ketidakjelasan yang ditemukan:**
1. Ringkasan A4 menyebut `family_invitations`, sedangkan RF-A memakai `family_invites` (K1).
2. RF-A menulis `name ≤ 200` dan `size > 0`; kode menerima `≤ 255` dan `≥ 0` (K8).
3. RF-B menulis `result jsonb`; Risiko B menyarankan kolom terpisah (K6).
4. RF-A mengizinkan `SELECT` `audit_log` lewat RLS; usulan dokumen ini memakai RPC saja (K5).
5. Ringkasan A4 tidak menyebut `family_settings`, `owner_transfers`, `cleanup_*`, atau `device_media_inventory`, tetapi semuanya bagian dari rancangan yang disetujui. Di sini dimasukkan, dan dijadwalkan di §11.
6. RF-A belum merinci cara Edge Function menulis ke database. Dijawab di §3.5 (K20 revisi 1).

### 12.2 Daftar keputusan

| # | Keputusan | Pilihan | Rekomendasi |
|---|---|---|---|
| **K1** | Nama tabel undangan | `family_invitations` (ringkasan A4) / `family_invites` (RF-A) | `family_invitations` |
| **K2** | Pengikatan undangan ke email | (a) kode saja, sesuai RF-A; (b) kode + email penerima, sesuai saran P0S §4 | **(b)**. Kode yang bocor tidak bisa dipakai akun lain. Revisi 3: `invited_email` NOT NULL; pembanding adalah email terverifikasi dari `auth.users` untuk `auth.uid()`, bukan klaim JWT (§4.3.3) |
| **K3** | Satu pengguna paling banyak di satu keluarga **aktif** | Ya / Tidak | **Ya** untuk fase 1. Ditegakkan oleh unique partial index `one_active_family_per_user` dan diperiksa juga di `accept_invitation`/`create_family`. Keanggotaan di keluarga `archived` diabaikan (§4.2, revisi 1) |
| **K4** | Lokasi `family_invitations` dan `applied_mutations` | `public` tanpa policy (RF-A) / `internal` | **`internal`** (lapisan D1) |
| **K5** | Akses baca `audit_log` (dan opsional `records`) | `SELECT` RLS `is_member` (RF-A/RF-B) / hanya RPC `list_audit` + `get_deleted_snapshot` | **Hanya RPC** untuk `audit_log`. `records` tetap `SELECT` RLS (dipakai diagnostik dan pull), bisa ditinjau ulang |
| **K6** | Bentuk hasil `applied_mutations` | `result jsonb` / kolom `status smallint, version, seq` | **Kolom terpisah** (Risiko B). Revisi 4–5 menambah kolom terpisah `result_code`, `result_field`, `payload_hash`, `payload_hash_version`, `entity`, `record_id`; tetap tanpa JSONB respons |
| **K7** | Pemadatan `applied_mutations` | Diaktifkan sekarang / ditunda | **Ditunda.** Kolom `client_seq` dan watermark sudah ada sejak awal (D8) |
| **K8** | Batas metadata media di server | `name ≤ 200`, `size > 0` (RF-A) / `name ≤ 255`, `size ≥ 0` (sama dengan validator) | **≤ 255 dan ≥ 0.** Media 0 byte ditandai `not_uploadable('empty')`, supaya backup lama tetap bisa disinkronkan |
| **K9** | Aturan G1 (cabut semua default privileges di setiap tabel baru) | Wajib | **Wajib.** Templat lengkap di §3.2 (revisi 1) |
| **K10** | Nilai `op` audit tambahan: `family_create`, `invite_accept`, `member_leave`, `device_register`, `device_retire` | Ya / Tidak | **Ya** |
| **K11** | Larangan tabrakan sesi tidur di server | Hanya "satu sesi aktif" (RF-A) / ditambah larangan tabrakan | **Hanya satu sesi aktif.** Tabrakan ditampilkan sebagai peringatan di klien (larangan di server butuh exclusion constraint pada JSONB dan menambah penolakan offline) |
| **K12** | Lokasi `is_member`/`is_owner` | `public` (masuk allowlist) / schema baru tidak terekspos dengan `USAGE` | **`public`**, dengan ketentuan keamanan dan analisis recursion di §3.3 (revisi 1) |
| **K13** | Penolakan klien versi lama | Parameter `p_protocol` dengan konstanta minimum di fungsi, dinaikkan lewat migration / tabel konfigurasi | **Parameter + konstanta** |
| **K14** | Mekanisme sinyal Realtime | Postgres Changes pada `records` / Broadcast dari trigger / ditunda | **Ditunda.** Tidak ada publikasi di A4. Sinkronisasi memakai pemicu klien (RF-A §4b) |
| **K15** | TTL undangan | Default dan batas | **Default 72 jam, maksimum 7 hari** (sejalan dengan pengalihan owner) |
| **K16** | Pensiun perangkat oleh owner | Owner boleh mempensiunkan perangkat anggota lain / hanya perangkat sendiri | **Owner boleh** (RF-A §6 menyebut "Owner bisa mempensiunkan perangkat lama secara manual") |
| **K17** | `family_settings` dibuat di M1 dengan default D1/D2 (50 MB, 1 GB, 5 bulan, 80%) | Ya / ditunda | **Ya** |
| **K18** | Cakupan A4.2 | M1–M3 (+ M4) | **M1–M3 + M4**, masing-masing di-apply dan diverifikasi terpisah |
| **K19** | FK `user_id`/`created_by` ke `auth.users` | FK `ON DELETE RESTRICT` / tanpa FK | **FK RESTRICT** (R14). `audit_log.actor` tanpa FK. **Klarifikasi revisi 9 (AMD-2):** FK identitas pengguna hanya dipasang pada kolom yang ditandai FK di data dictionary (misalnya `families.created_by`, `family_members.user_id`, `devices.user_id`). Kolom identitas record dan audit (`records.created_by`/`updated_by`/`deleted_by`, `audit_log.actor`) **tanpa FK**, karena tombstone disimpan selamanya dan FK RESTRICT akan mencegah akun mantan anggota dihapus |
| **K20** | Konteks JWT dan peran Edge Function | — | **Dikoreksi pada revisi 1 (§3.5):** setiap operasi memakai JWT pengguna yang sedang login; Edge Function hanya meneruskan JWT pemanggil; `service_role` hanya untuk `remove()` Storage. Rumusan awal "JWT owner" dicabut |

---

## 13. Hal yang tidak dilakukan dalam A4.1

- Tidak ada perubahan schema Supabase, tidak ada pemanggilan `apply_migration`, dan tidak ada `execute_sql` yang mengubah apa pun.
- Tidak ada tabel, fungsi, trigger, policy, bucket, atau objek Storage yang dibuat.
- Tidak ada file migration SQL yang dibuat.
- Tidak ada perubahan kode aplikasi atau data lokal.
- Tidak ada commit atau push.

---

## 14. Status keputusan (final, revisi 9)

### 14.1 Keputusan pemilik proyek (6 Desember 2026)

| # | Status | Catatan revisi 1 |
|---|---|---|
| K1–K8 | **Disetujui** | Tidak berubah |
| K9 | **Disetujui dengan syarat** | Syarat dipenuhi di §3.2: `REVOKE ALL` (termasuk `TRUNCATE`/`TRIGGER`/`REFERENCES`/`MAINTAIN`), `ENABLE ROW LEVEL SECURITY` eksplisit, `GRANT SELECT` eksplisit hanya untuk tabel baca langsung, policy SELECT `is_member`, tanpa hak tulis klien, tes katalog. Prinsip "RLS tidak menggantikan privilege SQL" dicatat |
| K10–K11 | **Disetujui** | Tidak berubah |
| K12 | **Disetujui dengan syarat** | Syarat dipenuhi di §3.3: identitas dari `auth.uid()`, `search_path = ''`, nama schema eksplisit, tanpa EXECUTE untuk `PUBLIC`/`anon`/`service_role`, EXECUTE hanya untuk `authenticated`, analisis recursion, parameter bukan bukti otorisasi |
| K13–K19 | **Disetujui** | K3 (bagian dari K1–K8) diperkuat penegakannya dan disetujui (Q2) |
| K20 | **Dikoreksi, lalu disetujui (Q1)** | Rumusan di §3.5 dan R8 |

### 14.2 Keputusan final Q1–Q4 (revisi 2)

| # | Hal | Keputusan | Dicatat di |
|---|---|---|---|
| **Q1** | Rumusan K20 | **Disetujui.** Setiap operasi memakai JWT pengguna yang sedang login. Operasi jurnal tidak lewat Edge Function. Edge Function hanya untuk operasi Storage administratif yang sudah disetujui | §3.5, R8 |
| **Q2** | Penegakan K3 di database | **Disetujui.** `family_archived` dan `one_active_family_per_user` dipertahankan. Semua jalur perubahan keanggotaan menjaga invariant secara transaksional dan tidak bisa dimanipulasi klien | §4.2, §4.2.1 |
| **Q3** | Registrasi ulang perangkat | **Disetujui.** Perangkat pensiun tidak diaktifkan kembali; registrasi ulang selalu memakai `device_id` baru. Idempotensi lewat `mutation_id`/`applied_mutations`, tidak bergantung pada perangkat | §4.5.1, §4.9, §7.2 langkah 3.2–3.3, §7.2.1 |
| **Q4-A** | Undangan dicabut otomatis setelah 5 kali mismatch | **Ditolak.** Diganti rate limit, cooldown, dan audit percobaan. Pencabutan hanya oleh owner atau karena masa berlaku habis | §4.3.1–§4.3.2, §6 aturan 3, op `invite_accept_failed` |
| **Q4-B** | Header `pull_changes` | **Disetujui dengan batasan.** Hanya metadata sinkronisasi minimum. Tanpa email, daftar anggota, nama keluarga, peran, atau `owner_epoch` | §7.3 |
| Q4 (lainnya) | `delete` pada tombstone dibalas `applied`; `owner_transfers.seq`; `removed_by`/`updated_at` di `family_members`; snapshot audit keanggotaan tanpa `code_hash`/email | **Disetujui** sebagai bagian Q4. Revisi 9 (AMD-4): delete pada record yang tidak ada juga `applied` `noop_already_deleted` dengan `version = 0` | §7.2, §4.4, §4.2, §9 |

**Keputusan yang masih terbuka: tidak ada.** Ditunda dengan sengaja dan tidak menghambat A4.2: K7 (pemadatan `applied_mutations`) dan K14 (Realtime). Pengujian di Lampiran A P0V tetap berstatus NEEDS TESTING.

### 14.3 Ringkasan perubahan revisi 1 dan 2

1. **§3.2 (K9):** templat privilege enam langkah per tabel, tabel pembanding privilege SQL vs RLS, dan G1 diperluas dengan tes katalog (tanpa hak tulis, `TRUNCATE`/`TRIGGER`/`REFERENCES`/`MAINTAIN`; `SELECT` hanya di tabel yang diizinkan; RLS aktif di semua tabel). Sequence identity ikut dicabut.
2. **§3.3 (K12):** tabel ketentuan keamanan `is_member`/`is_owner` dan analisis RLS recursion, dengan aturan tanpa `FORCE ROW LEVEL SECURITY` dan tanpa `SECURITY INVOKER` untuk fungsi bantu. Dicatat bahwa `auth.uid()` di dalam RPC definer tetap milik pemanggil.
3. **§3.5 baru (K20):** setiap operasi memakai JWT pengguna yang login. Edge Function hanya meneruskan JWT pemanggil. Operasi owner diperiksa di server. `service_role` hanya untuk `remove()` Storage, tanpa grant tabel/RPC, dan tidak dipakai untuk melewati RLS. Rumusan "JWT owner" dicabut; R8, matriks §5, §12, dan K20 disesuaikan.
4. **§4.5.1 baru:** model identitas `user_id` vs `device_id`, banyak perangkat per user, pensiun perangkat tanpa menghapus data lokal, registrasi ulang dengan `device_id` baru, dan perangkat anggota yang dikeluarkan ikut dipensiunkan.
5. **§4.2 (K3):** penegakan "satu keluarga aktif per user" dipindah dari RPC saja ke unique partial index (Q2), dengan alasan race tercatat. Pembagian tugas tiga lapisan "satu owner aktif" dan urutan "turunkan owner lama dulu" ditambahkan.
6. **§14 dan §15 baru:** status keputusan dan audit akhir.

**Revisi 2 (keputusan final Q1–Q4):**

7. §4.2.1 baru: tabel semua jalur perubahan keanggotaan, constraint trigger konsistensi `family_archived` ↔ `families.status`, dan pemetaan pelanggaran index ke `already_in_family` (Q2).
8. §4.3: kolom `failed_attempts` dihapus. §4.3.1 baru: `internal.invitation_attempts`, rate limit, cooldown, dan audit percobaan, ditambah op audit `invite_accept_failed`. §6 aturan 3 ditulis ulang. M2 mencakup tabel percobaan (Q4-A).
9. §7.2 dan §4.5.1: idempotensi lintas perangkat melalui `mutation_id` dirinci (Q3).
10. §7.3: header `pull_changes` dibatasi ke metadata minimum, tanpa `owner_epoch` dan data pribadi (Q4-B).
11. §11: M1 mencakup `family_archived`, index K3, dan trigger konsistensi; A4.2 = M1–M4.

Tidak ada keputusan yang disetujui yang diubah. K20 dikoreksi sesuai arahan pemilik proyek. K3 tetap sama keputusannya; yang diperkuat hanya mekanisme penegakannya, dengan alasan tercatat.

### 14.4 Ringkasan perubahan revisi 3 (spesifikasi teknis, tanpa mengubah Q1–Q4)

12. **§4.3.1–§4.3.2 (Q4-A, urutan):**
    - rate limit per user, cooldown per user, dan cooldown per undangan dipisahkan;
    - A dan B diperiksa **sebelum** pencarian kode, C **setelah** kode dipetakan ke `invitation_id`;
    - tabel baru `internal.invitation_user_state` sebagai titik serialisasi per user (`select … for update`);
    - urutan lock tetap: user state → `lock_family` → baris undangan;
    - semua kegagalan yang diperkirakan mengembalikan kode hasil, tanpa `RAISE`.
13. **§4.3.1 (Q4-A, definisi cooldown):** apa yang dihitung, jendela 30 menit, saat mulai (kegagalan ke-5 ter-commit), lama 15 menit, rumus `retry_after`, reset setelah penerimaan berhasil, jendela habis, atau cooldown selesai, dan penolakan selama cooldown tidak memperpanjangnya. Kolom `counted` dan `suppressed_count` membatasi pertumbuhan log. Hasil `email_unverified` dan `family_archived` ditambahkan.
14. **§4.3, §4.3.3 (K2):**
    - `invited_email` NOT NULL dengan CHECK normalisasi `lower(btrim())`;
    - satu undangan aktif per `(family_id, email)`;
    - pembanding adalah email **terverifikasi** dari `auth.users` milik `auth.uid()`, bukan klaim JWT atau parameter klien;
    - `create_invitation`, `accept_invitation`, dan `list_invitations` diselaraskan.
15. **§4.9, §7.2 (Q3):**
    - UNIQUE `(family_id, device_id, client_seq)` ditambahkan dan dievaluasi kompatibel dengan PK `(family_id, mutation_id)`;
    - urutan per mutasi dibalik: cek `mutation_id` dulu, baru watermark;
    - `client_seq` yang dipakai ulang untuk mutasi berbeda menghasilkan `seq_reused` (tidak diterapkan, tidak dicatat, watermark tetap), menggantikan `duplicate_unknown`;
    - `mutation_id` tetap sama saat registrasi ulang.
16. §2 (diagram dan lokasi schema), §5 (matriks), §6 (diagram dan aturan 1–3), §10 (R17–R22), §11 (M2, M3), §12 (K2), dan §15 (butir 6, 14, 15, ditambah butir 17–20) disesuaikan.

---

### 14.5 Ringkasan perubahan revisi 4 (spesifikasi teknis, tanpa mengubah K1–K20 dan Q1–Q4)

17. **§4.9 (hasil mutasi):** kolom terpisah `result_code`, `result_field`, `payload_hash`, `entity`, dan `record_id` ditambahkan, dengan CHECK bentuk hasil per status dan trigger penolak UPDATE. Tidak ada snapshot jurnal dan tidak ada JSONB respons (K6 dipertahankan). Estimasi ruang diperbarui menjadi sekitar 6–12 MB per tahun.
18. **§7.2, §7.2.1 (validasi pengiriman ulang):**
    - `payload_hash` kanonik dihitung server;
    - tabel keputusan D1–D4 dan N1–N2;
    - `mutation_id` sama tetapi isi berbeda → `mutation_id_reused` (kode baru);
    - pengiriman ulang **tidak** lagi mengubah watermark (aturan `greatest(...)` revisi 3 dihapus);
    - `mutation_id` ganda dalam satu panggilan → `invalid_batch`;
    - syarat klien: entri outbox yang sudah dikirim tidak diubah.
19. **§7.2.2 (kontrak respons):** status `duplicate` diganti status asli + `replayed: true`. Bentuk respons tiap status dan sumber rekonstruksinya ditetapkan; `server` pada `conflict` dibaca ulang dari `records` saat retry.
20. §4.5.1, §8.1, §10 (R21–R25), §11 (M3), §12 (K6), dan §15 (butir 6, 14, 20, ditambah butir 21–24) disesuaikan.

### 14.6 Ringkasan perubahan revisi 5 (spesifikasi teknis, tanpa mengubah K1–K20 dan Q1–Q4)

21. **§7.2.1 (D4):** `stored` sekarang berisi **hasil inti lengkap** baris tersimpan (`status`, `version`, `seq`, `code`, `field`), sama dengan hasil inti pada retry D1–D3 di §7.2.2, tanpa `server` dan tanpa snapshot jurnal. Revisi 4 hanya mengirim `{status, version, code}`.
22. **§7.2.2 (respons):** dipisah menjadi hasil inti (disimpan, identik di semua jalur) dan bagian live `server` (hanya `conflict`). Kontradiksi revisi 4 diperbaiki: di sana tabel menulis retry `conflict` sebagai `{version, code}`, sementara penjelasannya menyebut `server` dibaca ulang. Sekarang retry `conflict` = hasil inti yang sama + `server` dari `records`.
23. **§7.2.3 baru (versi kanonisasi):**
    - kolom `payload_hash_version`;
    - fungsi `internal.mutation_hash_v1` yang immutable (diperjelas di revisi 6: yang immutable adalah kontrak hasilnya);
    - perbandingan memakai versi milik baris;
    - hash historis tidak pernah diubah;
    - versi baru hanya lewat migration;
    - syarat klien untuk migrasi data lokal;
    - vektor uji setelah upgrade PostgreSQL.
24. **§7.2 langkah 3.4 dan 4 (rollback batch):**
    - handler subtransaksi hanya menangkap SQLSTATE yang terdaftar;
    - error tak terduga membatalkan transaksi utama beserta hasil mutasi sebelumnya dalam batch, alokasi seq, dan semua kenaikan watermark;
    - pengiriman ulang batch diproses sebagai N2.
25. §4.9, §10 (R9, R22, R23, R26 baru), §11 (M3), §12 (K6), dan §15 (butir 6, 21, 22, ditambah butir 25–27) disesuaikan.

### 14.7 Ringkasan perubahan revisi 6 (spesifikasi teknis, tanpa mengubah K1–K20 dan Q1–Q4)

26. **§7.2.3 (kontrak hash versi 1):**
    - yang immutable adalah **kontrak hasil** `_v1`, yaitu identik dengan PostgreSQL 17.12, bukan teks fungsinya;
    - bila serialisasi bawaan berubah, `_v1` diganti implementasi kompatibilitas yang mereproduksi perilaku 17.12 byte per byte, dan tetap versi 1;
    - mengganti `_v1` dengan serialisasi yang hasilnya berbeda dilarang;
    - vektor uji emas dihasilkan di 17.12 dan tidak pernah dibuat ulang;
    - bila kompatibilitas tidak terjamin, `push_changes` dihentikan (EXECUTE dicabut) sampai strategi pemulihan disetujui;
    - versi kanonisasi baru hanya untuk mutasi baru, tanpa backfill.

    Ini menghapus kontradiksi revisi 5, yang menyebut `_v1` immutable sekaligus merencanakan untuk "mengimplementasikan ulang" `_v1` tanpa syarat kompatibilitas.
27. **§7.2 langkah 3.4 (`unique_violation`):** `23505` dipilah dengan `GET STACKED DIAGNOSTICS ... CONSTRAINT_NAME/TABLE_NAME/SCHEMA_NAME`. Hanya `public.records.one_active_sleep` yang menjadi `invariant {code: 'sleep_active_exists'}`; UNIQUE lain di-`RAISE;` ulang dan membatalkan seluruh batch.
28. §10 (R26), §15 (butir 25 dan 26 diperbarui, butir 28–29 baru), dan header disesuaikan.

### 14.8 Ringkasan perubahan revisi 7 (spesifikasi teknis, tanpa mengubah K1–K20 dan Q1–Q4)

29. **§7.2.3 aturan 6–7 dan §7.2 langkah 1 (fail-safe upgrade):**
    - guard di `push_changes`: `server_version_num` harus terdaftar di `internal.hash_v1_verified_server_versions()` (daftar konstan, hanya lewat migration) **dan** vektor kanari harus cocok, sebelum hash mutasi dihitung atau data mutasi dibaca/ditulis (rumusan diperbaiki di revisi 8);
    - bila gagal, kode panggilan baru `sync_paused`, tanpa perubahan;
    - penulisan berhenti otomatis pada upgrade apa pun, termasuk yang tanpa pemberitahuan, sehingga tidak ada mutasi yang tersimpan dengan perilaku serialisasi baru;
    - aktif kembali hanya lewat migration yang membuktikan semua vektor emas dan mendaftarkan versi baru dalam satu transaksi;
    - tes setelah upgrade tidak lagi dianggap sebagai jaminan;
    - risiko residual dicatat eksplisit di R26.
30. **§7.2.3 aturan 8 dan §11 (urutan vektor emas):** dihasilkan dari `_v1` yang sudah diterapkan di staging 17.12 setelah M3 (A4.2), disimpan di Git sebelum M4, diverifikasi ulang, menjadi gerbang di M8 sebelum `GRANT EXECUTE push_changes`, dan dipakai ulang tanpa dibuat ulang. Kontradiksi revisi 6 ("dibuat di A4.3" vs "bagian M3") dihapus.
31. §10 (R26), §11 (M3, M8, catatan A4.2), §15 (butir 25 diperbarui, butir 30–31 baru), dan header disesuaikan.

### 14.9 Ringkasan perubahan revisi 8 (spesifikasi teknis, tanpa mengubah K1–K20 dan Q1–Q4)

32. **§7.2.3 aturan 8 (oracle independen):**
    - setiap vektor dihitung dua kali di staging 17.12: oleh `internal.mutation_hash_v1`, yaitu implementasi yang diuji, dan oleh oracle kontrak `sha256(convert_to(i::jsonb::text, 'UTF8'))` yang tidak memakai kode M3;
    - bila satu saja berbeda, proses berhenti dan tidak ada file emas yang dibuat atau disimpan;
    - hanya vektor yang lolos keduanya yang menjadi vektor emas;
    - file SELECT-only di `supabase/verification/` memeriksa `_v1`, oracle (khusus 17.12), dan digest himpunan;
    - file yang sudah disetujui dan masuk Git tidak dibuat ulang atau diubah.
33. **§7.2 langkah 1 dan §7.2.3 aturan 7 (urutan guard):** versi → (bila terdaftar) seluruh hash kanari → (bila lolos) baru hash mutasi dan pembacaan data. Versi tidak terdaftar berarti kanari pun tidak dihitung. Frasa "sebelum hash apa pun dihitung" diganti dengan "sebelum hash mutasi dihitung atau data mutasi dibaca/ditulis". Hash kanari dijelaskan sebagai bagian dari guard.
34. **§7.2.3 aturan 7–8, §11 M8 (himpunan vektor):** setiap vektor punya `vector_id`. Digest himpunan dihitung dari teks literal, tidak bergantung pada versi PostgreSQL. Blok `DO` M8 memuat **seluruh** tripel dan memeriksa jumlah, keunikan `vector_id`, digest himpunan, kanari, dan semua hash. Teks blok vektor juga dibandingkan dengan file Git saat review. `GRANT EXECUTE push_changes TO authenticated` tetap pernyataan terakhir M8. Tindak lanjut review: format byte digest dikunci (UTF-8, satu objek JSON literal per baris, TAB antar-field, LF tanpa LF akhir, hex lowercase 64 karakter, urutan `vector_id` byte ASCII), dengan satu ekspresi kanonik untuk semua tahap. Penyelesaian final: validasi tripel V1–V10 (NULL, pola dan keunikan `vector_id`, JSON valid, objek tepat lima key tanpa key ganda, tipe field sesuai kontrak, format byte, hex lowercase, jumlah `N`, fail closed) didefinisikan sekali dan diterapkan sama di tahap 3, file emas, tahap 4, dan M8. Kasus `\u0000` di aturan 6 diperjelas sebagai uji penolakan, bukan vektor emas.
35. §10 (R26: frasa urutan, sumber vektor, residual 3 dan 5 baru), §11 (M3, M8, catatan A4.2), §15 (butir 25, 30, dan 31 diperbarui; butir 32–33 baru), dan header disesuaikan.

### 14.10 Ringkasan perubahan revisi 9 (amendemen dari review M3; tanpa mengubah K1–K20 dan Q1–Q4 selain yang tercantum)

Sumber: `docs/cloud-sync/M3-SYNC-STORAGE-DESIGN.md` revisi 3 (SHA-256 `9b83b6daebca8d109a1e14cf8bdb35d4382869e92391174285f5ae426776e467`), §14.1. Keputusan owner di dokumen itu diberi nama M3-Q1–M3-Q16 di sini agar tidak tertukar dengan Q1–Q4 dokumen ini.

| # | Amendemen | Keputusan sumber | Bagian yang diubah |
|---|---|---|---|
| 36 | AMD-1: FK `applied_mutations.family_id`; `device_id` tanpa FK | M3-Q1 | §2 diagram, §4.9 |
| 37 | AMD-2: FK identitas pengguna hanya pada kolom yang ditandai dictionary | M3-Q2 | §4.7, §12.2 K19 |
| 38 | AMD-3: `write_audit` dengan `p_device_id`/`p_mutation_id` dan aturan wajib | M3-Q4 | §9, §7.2 langkah 3.4, §11 M3 |
| 39 | AMD-4: record tidak ada, `not_found`, `version = 0`, bentuk `server` dengan `exists` | M3-Q6 | §4.9, §7.2 tabel keputusan, §7.2.2, §8.1 |
| 40 | AMD-5: validasi bentuk + entity/id → `invalid_batch`, `unknown_device`, handler `check_violation` daftar tertutup → `record_constraint` | M3-Q8 | §4.7, §4.9, §7.2 langkah 1 dan 3.4, §11 M5 |
| 41 | AMD-6: UNIQUE `records_family_seq_key`; invarian I1–I5 | M3-Q9 | §4.7, §7.1, §7.2 langkah 3.5 |
| 42 | AMD-7: pull dengan high-water mark, satu statement, `cursor_ahead`, lubang seq, batas halaman, `invalid_argument` | M3-Q10, M3-Q11 | §7.1, §7.3, §10 R10 |
| 43 | AMD-8: `octet_length(data::text) <= 65536`; CHECK identitas null-safe | M3-Q12 | §4.7 |
| 44 | AMD-9: CHECK pasangan `(op, entity)` | M3-Q13 | §4.8 |
| 45 | AMD-10: index purge `before is not null or after is not null`; predikat kueri purge | M3-Q14 | §4.8, §11 M11 |
| 46 | AMD-11: penghapusan permanen keluarga di luar Phase 1 | M3-Q15 | §4.9, §7.2.2 |
| 47 | AMD-12: `mutation_hash_v1` `STABLE`; `integer[]`; syarat trigger purge 1–8 | M3-Q16 | §4.8, §7.2.3 |
| 48 | AMD-13: `noop_identical` dihapus; kesamaan isi tidak pernah dievaluasi; **menyimpang dari RF-B §5** | M3-Q7 | §4.9, §7.2 tabel keputusan, §7.2.1, §7.2.2, §8.1 |

49. §10 R10, §11 (M3, M5, M11), §14.2 (catatan), §15 (butir 21 diperbarui, butir 34–41 baru), dan header disesuaikan.

Yang **berubah** dari keputusan sebelumnya hanya: RF-B §5 (AMD-13, dibatalkan), K19 (AMD-2, diperjelas cakupannya), dan Q4 (lainnya) "`delete` pada tombstone dibalas `applied`" yang **diperluas** ke delete pada record yang tidak ada (AMD-4). K1–K18, K20, Q1–Q3, Q4-A, dan Q4-B tidak berubah.

### 14.11 Finalisasi revisi 9 (keputusan owner setelah pemeriksaan silang; tanpa mengubah AMD-1–AMD-13, K1–K20, dan Q1–Q4)

Sumber: keputusan owner atas `docs/cloud-sync/PHASE-1-REVISION-9-CROSSCHECK.md` (temuan T-1, T-2, T-3).

50. **T-2, §4.8:** pemetaan `owner_recovery` → entity `owner_transfer` **disetujui owner**. Isi CHECK `audit_log_op_entity_valid` tidak berubah; statusnya berubah dari interpretasi M3 menjadi keputusan. M3 revisi 3 §13 butir 1 masih menyebutnya interpretasi. M3 tidak diubah, dan A4.1 ini yang berlaku.
51. **T-1, header:** basis repository dan daftar migration diperbarui. Daftar diambil dari `supabase/migrations/` dan dicocokkan dengan `list_migrations` staging (hanya-baca): `20261206091344_security_baseline`, `20261206122403_family_core`, `20261206131020_family_invitations`, sama jumlah, nama, dan urutannya.
52. **§11 M2:** nama sementara `invitations` diganti nama final `family_invitations`, sesuai migration yang diterapkan.
53. **T-3, §0 dan §4.8:** P0V revisi 3 menandai sketsa purge Lampiran C.3 usang, merujukkan ringkasan trigger C.4 lapisan 3 ke syarat 1–8 §4.8, dan mencantumkan filter wajib `(before is not null or after is not null) and snapshot_purged_at is null and at < now() - interval '12 months'`. Keputusan dan batasan Phase 0 lainnya tidak berubah.
54. A4.1 revisi 9 tetap spesifikasi database utama. M3 revisi 3 (SHA-256 `9b83b6daebca8d109a1e14cf8bdb35d4382869e92391174285f5ae426776e467`) tetap desain turunannya dan tidak diubah.

## 15. Audit akhir konsistensi desain (revisi 9)

| # | Pemeriksaan | Mekanisme dalam desain | Bukti yang akan diuji di A4.2/A4.3 | Hasil audit desain |
|---|---|---|---|---|
| 1 | Satu owner aktif per keluarga | Unique partial `one_active_owner` + constraint trigger deferred + CHECK owner tidak dikeluarkan + urutan "turunkan dulu" + `lock_family` (§4.2) | Transaksi sebagai `postgres` yang menghasilkan 0 atau 2 owner gagal; `remove_member`/`leave_family` pada owner ditolak; dua `accept_owner_transfer` paralel hanya berhasil sekali | **Konsisten** |
| 2 | Satu keluarga aktif per user | Unique partial `one_active_family_per_user` + pemeriksaan RPC (§4.2) | Dua `accept_invitation` paralel ke keluarga berbeda: satu gagal dengan unique violation yang dipetakan ke `already_in_family`; keanggotaan di keluarga `archived` tidak menghalangi | **Konsisten** setelah revisi (versi awal: celah race) |
| 3 | RLS tidak menyebabkan recursion | Fungsi bantu `SECURITY DEFINER` milik `postgres` (`BYPASSRLS`, pemilik tabel); tanpa `FORCE RLS`; policy hanya memanggil `is_member` (§3.3) | `select` dari setiap tabel sebagai `authenticated` tanpa error `infinite recursion` | **Konsisten** |
| 4 | RPC tidak bisa dimanipulasi lewat `family_id` | `family_id` parameter selalu diperiksa `is_member`/`is_owner` terhadap `auth.uid()` sebelum dipakai. Mutasi tidak membawa `family_id`. Perangkat harus milik `(family_id, auth.uid())`. `accept_invitation`/`accept_owner_transfer` mengambil `family_id` dari baris undangan/permintaan, bukan dari parameter. Path media dibentuk server (§3.3, §3.5, §7.2) | Tes lintas keluarga untuk **setiap** RPC: user keluarga A dengan `family_id` keluarga B → `not_member`, tanpa data | **Konsisten** |
| 5 | Tombstone tidak menghapus snapshot audit | `delete` menyalin isi ke `audit_log.before` lalu mengosongkan `records.data`. Tidak ada jalur dari tombstone ke `audit_log` selain INSERT. Satu-satunya pengubah snapshot adalah purge 12 bulan (§4.8, §8.2) | Setelah `delete`, `get_deleted_snapshot` mengembalikan isi lama; trigger menolak UPDATE snapshot yang berumur < 12 bulan | **Konsisten** |
| 6 | `client_seq`/watermark tidak naik sebelum hasil final | Watermark naik hanya untuk hasil terminal di transaksi yang sama. Error non-terminal membatalkan seluruh panggilan. Cek `mutation_id` dilakukan lebih dulu dan independen dari perangkat. Pengiriman ulang tidak mengubah watermark. `client_seq ≤ watermark` untuk `mutation_id` baru → `seq_reused`, tanpa perubahan (§7.2, §7.2.1, §4.5.1, revisi 4–5) | Lihat butir 27 untuk skenario rollback batch lengkap | **Konsisten** |
| 7 | Audit log tidak bisa diubah/dihapus anggota | Tanpa grant (G1) dan tanpa policy; trigger per baris dan trigger `TRUNCATE`; pembacaan lewat RPC saja (K5) (§4.8) | `UPDATE`/`DELETE`/`TRUNCATE`/`SELECT` langsung sebagai `authenticated` dan `service_role` ditolak | **Konsisten** |
| 8 | Tidak ada akses Data API langsung ke tabel `internal` | Schema `internal` tanpa `USAGE` (A3, terverifikasi V4); tidak terdaftar sebagai Exposed schema; tanpa grant (G3) | Tes katalog V4/V5 per migration; panggilan REST dengan `Accept-Profile: internal` ditolak | **Konsisten** |
| 9 | Semua tabel baru mengaktifkan RLS secara eksplisit | Langkah (2) templat §3.2, tanpa bergantung pada `ensure_rls` (T10) | Tes katalog: `relrowsecurity = true` untuk setiap tabel di `public` dan `internal` | **Konsisten** |
| 10 | Privilege SQL tidak digantikan RLS | Templat §3.2 dimulai `REVOKE ALL`; hanya `SELECT` diberikan | Tes katalog privilege per role (G1) | **Konsisten** |
| 11 | Operasi memakai JWT pengguna sendiri; `service_role` tidak menyentuh tabel | §3.5, G1–G3 | `service_role`: `SELECT`/`INSERT` ke semua tabel ditolak di lapisan privilege; `EXECUTE` RPC ditolak | **Konsisten** setelah koreksi K20 |
| 12 | Perangkat pensiun/dikeluarkan tidak bisa sinkron | `device_retired`, `not_member`, pensiun otomatis di `remove_member` (§4.5.1) | Push dari perangkat pensiun dan dari anggota yang dikeluarkan ditolak tanpa perubahan | **Konsisten** |
| 13 | Invariant K3 di semua jalur keanggotaan | §4.2.1: hanya RPC yang menulis; satu-satunya pengubah `family_archived` adalah `archive_family`; index unik + constraint trigger konsistensi | INSERT/UPDATE langsung ditolak; keanggotaan aktif kedua ditolak; `family_archived` yang tidak sinkron ditolak saat COMMIT | **Konsisten** |
| 14 | Mutasi lama lewat perangkat baru tidak diterapkan dua kali | `applied_mutations (family_id, mutation_id)` diperiksa **sebelum** watermark dan tanpa `device_id`; `lock_family` + PK sebagai pengaman | Kirim ulang outbox setelah registrasi ulang: hasil pertama dengan `replayed: true` (D3), tanpa versi atau seq baru, watermark perangkat baru tetap 0 | **Konsisten** |
| 15 | Undangan tidak dicabut otomatis; percobaan dibatasi dan diaudit | §4.3.1–§4.3.2: rate limit per user, cooldown per user dan per undangan, `invitation_attempts`, `invite_accept_failed`; RPC tidak `RAISE` untuk kegagalan yang diperkirakan | 11 percobaan/jam → `rate_limited`; 5 mismatch → `cooldown` dan undangan tetap aktif; catatan percobaan tetap ada setelah kegagalan | **Konsisten** |
| 16 | `pull_changes` tidak membocorkan data pribadi | §7.3: header minimum; baris `family_members` tanpa email; email undangan hanya untuk owner | Respons pull tidak memuat kunci `email`/`invited_email`/`owner_epoch` (tes payload) | **Konsisten** |
| 17 | Urutan pemeriksaan undangan | A dan B sebelum pencarian kode; C hanya setelah `invitation_id` diketahui; urutan lock user state → `lock_family` → undangan, sama di semua RPC undangan (§4.3.2) | Kode acak saat cooldown B → `cooldown` tanpa pencarian; cooldown C pada undangan X tidak memengaruhi kode undangan Y | **Konsisten** (revisi 3) |
| 18 | Percobaan konkuren tidak melewati batas | Row lock `invitation_user_state` (A, B) dan row lock undangan (C), dihitung ulang setelah lock didapat (READ COMMITTED) | 20 `accept_invitation` paralel dari satu user → tepat 10 `counted`, sisanya `rate_limited`; 10 mismatch paralel dari beberapa user ke satu undangan → cooldown mulai tepat di mismatch ke-5 | **Konsisten** (revisi 3) |
| 19 | K2: email undangan dan email sesi konsisten | `invited_email` NOT NULL + CHECK normalisasi; `create_invitation` menormalisasi; `accept_invitation` memakai `auth.users.email` terverifikasi milik `auth.uid()`; `list_invitations` hanya untuk owner (§4.3.3) | INSERT email tidak ternormalisasi ditolak CHECK; akun dengan email belum terverifikasi → `email_unverified`; parameter email dari klien tidak ada | **Konsisten**, dengan R19 (hak `auth.users`) NEEDS VERIFICATION |
| 20 | `client_seq` dipakai ulang tidak membuang mutasi | UNIQUE `(family_id, device_id, client_seq)`; `seq_reused` tanpa perubahan; cek `mutation_id` lebih dulu (§4.9, §7.2) | Mutasi baru dengan `client_seq` lama → `seq_reused`, tidak ada baris atau versi baru; mutasi lama yang sama → hasil pertama dengan `replayed: true`; INSERT langsung `(device_id, client_seq)` ganda ditolak | **Konsisten** (revisi 3, disesuaikan revisi 4) |
| 21 | Pengiriman ulang mengembalikan hasil yang sama dengan pemrosesan pertama | Kolom hasil §4.9 + CHECK bentuk per status; tabel §7.2.2 | Untuk tiap status (`applied` berubah/tanpa perubahan, `conflict` ×4 kode termasuk `not_found` (revisi 9), `rejected`, `invariant`): kirim, lalu kirim ulang → hasil inti (`status`, `version`, `seq`, `code`, `field`) identik dan `replayed: true`. Khusus `conflict`: respons pertama memuat `server.version = version`; ubah record lewat mutasi lain, lalu retry → `version`/`code` tetap, `server` berisi state baru (`server.version > version`) | **Konsisten** (revisi 4, diselaraskan revisi 5) |
| 22 | `mutation_id` sama dengan isi berbeda tidak diterima sebagai duplikat | `payload_hash` kanonik berversi (§7.2.3), kasus D4 dan `stored` (§7.2.1, §7.2.2) | Ubah satu field lalu kirim dengan `mutation_id` lama → `mutation_id_reused`, record dan `applied_mutations` tidak berubah, dan `stored` sama persis dengan hasil inti retry D1 untuk status yang sama (diuji untuk `applied` dengan `seq`, `rejected` dengan `field`, dan `conflict`); `stored` tidak memuat `server` atau `data`; urutan key berbeda dengan isi sama → `replayed` | **Konsisten** (revisi 4, diperbarui revisi 5) |
| 23 | Watermark tidak naik oleh pengiriman ulang dan mutasi baru tidak terlewati | §7.2 langkah 3.5; kasus D1–D4 tidak mengubah watermark; hanya N2 yang menaikkan | Kirim ulang mutasi lama dengan `client_seq` besar (D2), lalu mutasi baru dengan `client_seq` di antaranya → diproses `applied`, bukan `seq_reused` | **Konsisten** (revisi 4) |
| 24 | `applied_mutations` tanpa isi jurnal dan tidak bisa diubah | Tidak ada kolom `data`/snapshot; trigger tolak UPDATE; tanpa grant | Tes katalog kolom; UPDATE sebagai `postgres` lewat jalur biasa ditolak trigger | **Konsisten** (revisi 4) |
| 25 | Kompatibilitas hash lintas versi aplikasi dan PostgreSQL | Kontrak `_v1` = perilaku PostgreSQL 17.12; `payload_hash_version`; perbandingan memakai versi baris; tanpa backfill atau penghitungan ulang; penghentian otomatis lewat guard `sync_paused` bila kompatibilitas belum terbukti (§7.2.3 aturan 6–8) | (a) **Kompatibilitas historis:** vektor emas yang dihasilkan di 17.12 dan disimpan di file verifikasi, dijalankan dengan `_v1` di versi PostgreSQL yang diuji → semua hash **persis** sama dengan nilai tersimpan, bukan dibandingkan dengan keluaran `jsonb::text` versi itu. Di 17.12, oracle kontrak juga cocok (butir 32). (b) **Retry lintas waktu:** mutasi diterapkan, lalu dikirim ulang setelah `_v1` diganti implementasi kompatibilitas (di transaksi uji) → `replayed: true`, bukan D4. (c) **Implementasi kompatibilitas:** sebelum dipakai, serializer eksplisit lolos semua vektor emas, dan pada 17.12 menghasilkan hash yang sama dengan `jsonb::text` untuk sampel acak yang besar. (d) Isi sama dengan urutan key dan spasi berbeda (simulasi dua versi aplikasi) → hash sama, `replayed`. (e) `1` vs `1.0` → D4, terdokumentasi. (f) Tes katalog: tidak ada fungsi atau trigger yang meng-UPDATE `payload_hash`/`payload_hash_version`, dan `applied_mutations` tidak pernah dihitung ulang. (g) Simulasi versi 2 di transaksi uji yang di-rollback: baris lama versi 1 tetap dibandingkan dengan `_v1` → `replayed`; baris baru memakai versi 2. (h) **Penghentian:** guard menolak dengan `sync_paused` tanpa perubahan apa pun, dan `pull_changes` tetap berjalan (rincian di butir 30). Penghentian manual darurat lewat pencabutan `EXECUTE` juga diuji di transaksi uji | **Konsisten** (revisi 5, diperbaiki revisi 6–8) |
| 26 | Handler subtransaksi tidak menelan error tak terduga | Handler hanya untuk SQLSTATE terdaftar, tanpa `WHEN OTHERS`; `unique_violation` dan (revisi 9) `check_violation` dipilah dengan `GET STACKED DIAGNOSTICS ... CONSTRAINT_NAME` (§7.2 langkah 3.4) | Pemindaian definisi `push_changes`: tidak ada `WHEN OTHERS`; handler `unique_violation` membaca `CONSTRAINT_NAME`/`TABLE_NAME`/`SCHEMA_NAME` dan memakai `RAISE;` untuk selain `one_active_sleep`; error di luar daftar membatalkan panggilan. Skenario lengkap di butir 28–29 | **Konsisten** (revisi 5, diperbarui revisi 6) |
| 27 | Rollback seluruh batch pada error tak terduga | Satu transaksi utama; savepoint per mutasi; error tak terduga membatalkan semuanya (§7.2 langkah 4) | Batch 5 mutasi dari satu perangkat (`client_seq` 1–5); mutasi 1–3 akan `applied`. Dalam transaksi uji, trigger sementara di `records` memicu error tak terduga (SQLSTATE di luar daftar handler) pada `record_id` mutasi 4. **Hasil yang diharapkan:** panggilan gagal tanpa hasil per mutasi; `records`, `audit_log`, `applied_mutations`, `families.last_seq`, dan `devices.applied_client_seq` sama dengan sebelum panggilan. Trigger dilepas, lalu batch yang **sama** dikirim ulang: kelima mutasi diproses sebagai N2 (`replayed: false`), seq berurutan tanpa celah, watermark = 5. Kirim ulang sekali lagi: kelimanya `replayed: true` dengan hasil inti yang sama. Variasi: `statement_timeout` di tengah batch memberi hasil yang sama | **Konsisten** (revisi 5) |
| 28 | Pelanggaran `one_active_sleep` menjadi `invariant` | Handler memeriksa `CONSTRAINT_NAME = 'one_active_sleep'` pada `public.records` (§7.2 langkah 3.4) | Sudah ada sesi tidur aktif. Batch 3 mutasi: (1) upsert catatan lain → `applied`; (2) upsert sesi tidur aktif kedua → `invariant {code: 'sleep_active_exists'}`; (3) upsert catatan lain → `applied`. **Hasil yang diharapkan:** panggilan berhasil; mutasi 2 tidak mengubah `records`, punya baris `applied_mutations` status 4 dengan `result_code = 'sleep_active_exists'`, tanpa audit; mutasi 1 dan 3 tersimpan; watermark = `client_seq` mutasi 3. Kirim ulang → ketiganya `replayed: true` dengan hasil inti yang sama | **Konsisten** (revisi 6) |
| 29 | Pelanggaran UNIQUE lain **tidak** menjadi `invariant` dan membatalkan seluruh batch | `RAISE;` untuk `unique_violation` selain `one_active_sleep` → error tak terduga → rollback transaksi utama (§7.2 langkah 3.4 dan 4) | Dalam transaksi uji sebagai `postgres`: sisipkan baris rekayasa ke `applied_mutations` dengan `(family_id, device_id, client_seq = 4)` milik perangkat uji tetapi `mutation_id` lain, tanpa menaikkan watermark (melanggar invarian §4.9 dengan sengaja). Kirim batch 5 mutasi (`client_seq` 1–5) yang akan `applied`. Mutasi 4 melanggar `applied_mutations_device_seq`. **Hasil yang diharapkan:** panggilan gagal dengan SQLSTATE `23505` asli, bukan `invariant`; tidak ada hasil per mutasi; `records`, `audit_log`, `applied_mutations` (selain baris rekayasa), `families.last_seq`, dan `devices.applied_client_seq` sama dengan sebelum panggilan, sehingga mutasi 1–3 juga tidak tersisa. Variasi: pelanggaran PK `records` lewat trigger uji → hasil sama. Hapus baris rekayasa, kirim ulang batch yang sama → kelimanya N2 (`replayed: false`), watermark = 5 | **Konsisten** (revisi 6) |
| 30 | Guard upgrade: urutan pemeriksaan versi → kanari → hash mutasi | §7.2 langkah 1; §7.2.3 aturan 7 | Semua di transaksi uji yang di-rollback, dengan instrumentasi uji: `_v1` diganti sementara dengan pembungkus yang menjalankan logika aslinya dan mencatat setiap panggilan ke tabel sementara, dengan penanda **kanari** (masukan sama dengan konstanta kanari) atau **mutasi**. (a) **Versi tidak terdaftar:** `internal.hash_v1_verified_server_versions()` diganti dengan daftar tanpa versi saat ini (meniru upgrade tanpa pemberitahuan). `push_changes` dengan mutasi baru **dan** retry mutasi lama → keduanya `sync_paused`. Log pembungkus **kosong**: tidak ada hash kanari maupun hash mutasi. `applied_mutations`, `records`, `audit_log`, `families.last_seq`, dan watermark tidak berubah. (b) **Versi terdaftar, kanari gagal:** satu konstanta kanari diganti nilai salah (meniru perubahan serialisasi tanpa perubahan versi) → `sync_paused`. Log berisi panggilan **kanari saja**, tanpa satu pun panggilan mutasi; data tidak berubah. (c) **Keduanya lolos:** konfigurasi asli → mutasi diproses normal (`applied`/`replayed` sesuai kasus); log berisi panggilan kanari, lalu panggilan mutasi. (d) `pull_changes` berhasil di (a), (b), dan (c). (e) Pemindaian definisi: pemeriksaan versi ada sebelum kanari; kanari ada sebelum pembacaan `applied_mutations` dan sebelum hash mutasi pertama | **Konsisten** (revisi 7, urutan ditegaskan revisi 8), dengan risiko residual R26 |
| 31 | Urutan vektor emas dan gerbang M8 | §7.2.3 aturan 8; §11 M3/M8 | (a) File vektor emas ada di Git **sebelum** M4 diterapkan (riwayat commit), dengan SHA-256 file dan digest himpunan tercatat. (b) Setiap kanari di `push_changes` cocok persis (`vector_id`, masukan, hash) dengan satu tripel di file emas. (c) M8 berisi blok `DO` yang memeriksa himpunan dan menjalankan semua vektor, dengan `GRANT EXECUTE push_changes TO authenticated` sebagai pernyataan terakhir. Uji di transaksi uji: ubah satu vektor → M8 gagal dan `push_changes` tidak ter-`GRANT`. (d) A4.3 dan tes upgrade memakai file yang sama: hash file tidak berubah sejak tahap 3. Pencocokan seluruh himpunan diuji di butir 33 | **Konsisten** (revisi 7, diperluas revisi 8) |
| 32 | Vektor emas lolos validasi independen sebelum disimpan | §7.2.3 aturan 8 (oracle, tahap 2–4) | (a) **Kegagalan oracle menghentikan proses:** di transaksi uji, `_v1` diganti sementara dengan versi cacat (misalnya `base_version` diserialisasi sebagai string). Query pembuatan tahap 2 → `bool_and` = false, prosedur berhenti, dan tidak ada file emas yang dihasilkan. Prosedur tertulis tidak punya jalur "buang vektor yang gagal lalu lanjut". (b) **Tidak ada file emas disetujui saat validasi gagal:** checklist persetujuan tahap 3 mensyaratkan bukti keluaran tahap 2 dengan `bool_and = true` dan jumlah vektor = jumlah masukan. Tanpa bukti itu, file tidak boleh di-commit. (c) **Semua vektor tersimpan lolos kedua pemeriksaan:** menjalankan file emas di staging 17.12 → untuk **setiap** `vector_id`, `_v1 = hash` **dan** `oracle = hash`. Satu kegagalan saja membuat verifikasi gagal | **Konsisten** (revisi 8) |
| 33 | Himpunan vektor M8 identik dengan file Git | §7.2.3 aturan 8 tahap 5; §11 M8 | Pemeriksaan dilakukan dua kali: blok `DO` M8 menghitung digest himpunan dan membandingkannya dengan digest di file Git, dan review membandingkan teks blok vektor M8 dengan file Git. Masing-masing kasus berikut harus menggagalkan M8 (diuji di transaksi uji pada salinan M8 yang diubah): (a) satu **masukan** berbeda (satu karakter); (b) satu **hash yang diharapkan** berbeda; (c) satu vektor **hilang**; (d) satu vektor **tambahan**; (e) dua `vector_id` **tertukar**, atau ada `vector_id` ganda, sehingga pasangan tidak lagi bisa dicocokkan satu per satu; (f) konstanta digest di M8 berbeda dari digest yang dihitung ulang oleh file Git. (g) **Validasi tripel V1–V10**, dijalankan di keempat titik (tahap 3, file emas, tahap 4, blok `DO` M8). Setiap kasus berikut harus **gagal**, tanpa digest yang cocok dan tanpa baris yang dilewati: (g1) salah satu field NULL; (g2) `input_literal` bukan JSON valid; (g3) JSON valid tetapi bukan objek (array, string, angka); (g4) objek dengan empat key, enam key, key ganda, atau nama key salah; (g5) tipe tidak sesuai kontrak: `entity`/`id`/`op` bukan string, `base_version` pecahan, eksponen, string, atau di luar `bigint`, `data` berupa array atau skalar; (g6) `vector_id` non-ASCII, kosong, lebih dari 32 karakter, atau memuat karakter di luar pola; (g7) jumlah vektor kurang atau lebih dari `N`; (g8) LF, CR, atau TAB mentah di `input_literal`, spasi atau BOM di awal, hash uppercase atau panjangnya bukan 64; (g9) digest dihitung dengan urutan bukan `COLLATE "C"` sehingga tidak cocok dengan header; (g10) literal dengan `\u0000` gagal di V4. Untuk himpunan yang **valid**, keempat titik menghasilkan putusan lolos dan digest yang **identik** | **Konsisten** (revisi 8) |
| 34 | Tidak ada pembandingan isi dan tidak ada `noop_identical` (AMD-13) | §4.9 CHECK; §7.2 tabel keputusan baris 3–4; §7.2.1; §7.2.2; §8.1 | Upsert identik `base_version = version` → `applied`, v+1, audit `update`; upsert identik `base_version ≠ version` → `version_mismatch`; INSERT langsung baris status 1 dengan `result_code = 'noop_identical'` ditolak CHECK; pemindaian definisi `push_changes` tidak membandingkan `data` mutasi dengan `records.data` | **Konsisten** (revisi 9) |
| 35 | Record yang tidak ada (AMD-4) | §7.2 baris 2, 6, 10; §7.2.2 | upsert `base_version > 0` dan restore pada record yang tidak ada → `conflict not_found`, `version 0`, `server.exists = false`; delete → `noop_already_deleted`, `version 0`; retry identik | **Konsisten** (revisi 9) |
| 36 | Pelanggaran CHECK `records_*` tidak memacetkan batch (AMD-5) | §7.2 langkah 1 dan 3.4 | Dengan validator dinonaktifkan di transaksi uji: mutasi yang melanggar `records_data_identity` → `rejected record_constraint` (field = nama constraint), mutasi lain dalam batch tetap diproses; CHECK `applied_mutations` dilanggar → error tak terduga; entity/id tidak sah → `invalid_batch`; tipe `base_version` salah → `invalid_batch` | **Konsisten** (revisi 9) |
| 37 | CHECK null-safe (AMD-8, AMD-4) | §4.7, §4.9 | `data` tanpa `id`, `id` JSON null, `id` angka, `data` array/skalar → ditolak `records_data_identity`; kombinasi NULL di `applied_mutations_result_shape` (status 2 kode null, status 1 `version` null) → ditolak | **Konsisten** (revisi 9) |
| 38 | Seq unik dan pull konsisten (AMD-6, AMD-7) | §4.7, §7.1, §7.3 | Seq ganda di `records` ditolak; dua sesi: push COMMIT di antara pembacaan `hw` dan statement pull → tidak ada seq terlewat; rentang hanya lubang → `next_seq = hw`, `has_more = false`; `since > last_seq` → `cursor_ahead`; push tidak mengubah `devices.seq` | **Konsisten** (revisi 9) |
| 39 | Purge snapshot hanya lewat jalur sah (AMD-10, AMD-12) | §4.8 | Dengan flag: baris < 12 bulan, baris tanpa snapshot, hanya satu snapshot dikosongkan, `snapshot_purged_at` tetap null, metadata berubah, purge kedua → ditolak; purge sah diterima; kueri purge M11 pada campuran baris dengan/tanpa snapshot tidak gagal | **Konsisten** (revisi 9) |
| 40 | Audit memakai konteks mutasi eksplisit (AMD-3) dan pasangan `(op, entity)` sah (AMD-9) | §9, §4.8 | `write_audit` op record tanpa `p_device_id`/`p_mutation_id`/`p_version` ditolak; `user` tanpa JWT ditolak; op sah dengan entity salah ditolak CHECK; batch dua mutasi → audit masing-masing membawa `mutation_id` sendiri | **Konsisten** (revisi 9) |
| 41 | Volatilitas dan FK (AMD-1, AMD-2, AMD-12) | §4.7, §4.9, §7.2.3 | Katalog: `mutation_hash_v1` `provolatile = 's'`; `hash_v1_verified_server_versions()` bertipe `integer[]`; FK `applied_mutations.family_id` ada, tanpa FK `device_id`; `records.*_by` tanpa FK | **Konsisten** (revisi 9) |

**Ketidakkonsistenan yang ditemukan dan sudah diperbaiki (revisi 1):**
- celah race K3 (butir 2);
- rumusan K20 yang ambigu (butir 11).

**Diperbaiki di revisi 4:**
- kenaikan watermark pada duplikat (revisi 3) yang bisa membuat mutasi baru ditolak sebagai `seq_reused` (butir 23);
- hasil `conflict`/`rejected`/`invariant` yang kehilangan rincian saat retry (butir 21);
- duplikat tanpa validasi isi (butir 22).

**Diperbaiki di revisi 5:**
- `stored` D4 yang tidak lengkap (butir 22);
- kontradiksi bentuk respons retry `conflict` (butir 21);
- hash tanpa versi kanonisasi (butir 25);
- rollback batch yang belum ditegaskan dan belum punya skenario uji (butir 26–27).

**Diperbaiki di revisi 6:**
- kontradiksi antara `_v1` yang immutable dan rencana mengimplementasikan ulang `_v1` (butir 25, R26);
- `unique_violation` yang bisa terpetakan ke `sleep_active_exists` untuk constraint lain (butir 26, 28, 29).

**Diperbaiki di revisi 7:**
- jeda antara upgrade tanpa pemberitahuan dan tes manual, yang bisa membuat hash dengan perilaku baru tersimpan sebagai versi 1 (butir 30, R26). Risiko residual dicatat di R26, tidak diklaim tertangani sepenuhnya;
- urutan pembuatan vektor emas yang bertentangan antara §7.2.3 dan §11 M3 (butir 31).

**Diperbaiki di revisi 8:**
- vektor emas yang hanya berasal dari `_v1`, sehingga berisiko menjadi pengujian melingkar (butir 32);
- urutan guard dan istilah hash yang ambigu (butir 30);
- hanya kanari yang dicocokkan dengan file Git, bukan seluruh himpunan vektor M8 (butir 33).

**Diperbaiki di revisi 9 (review M3):**
- pull multi-statement yang dapat melewatkan seq, dan seq tidak unik di batas halaman (butir 38, R10);
- pelanggaran CHECK `records_*` dan input malformed yang memacetkan batch (butir 36);
- record yang tidak ada tanpa hasil terdefinisi (butir 35);
- `write_audit` tanpa konteks mutasi eksplisit (butir 40);
- CHECK yang lolos karena bernilai NULL (butir 37);
- syarat purge yang terlalu longgar dan predikat purge yang tidak cocok dengan index (butir 39);
- `noop_identical` dibatalkan atas keputusan owner, menyimpang dari RF-B §5 (butir 34).

**Diperbaiki di finalisasi revisi 9 (§14.11):**
- pemetaan `owner_recovery` yang masih berstatus interpretasi (butir 40);
- metadata basis repository, daftar migration, dan nama M2 yang usang;
- sketsa purge P0V C.3 yang bertentangan dengan syarat 5 trigger §4.8 (butir 39).

Tidak ditemukan ketidakkonsistenan lain antara bagian dokumen ini dan rancangan yang disetujui.
