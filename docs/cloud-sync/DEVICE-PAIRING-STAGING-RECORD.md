# Device pairing — catatan staging (7 Desember 2026)

## Keputusan pemilik proyek
Login email/kata sandi sering gagal di uji nyata (log Auth staging: kata sandi salah berulang, email berbeda
untuk orang yang sama, tautan email kedaluwarsa). Aturan diubah: **dua HP dihubungkan dengan kode 8 karakter,
tanpa email**. Kedua HP setara untuk data jurnal (tambah/edit/hapus).

## Migration
| Versi | Nama | SHA-256 file |
|---|---|---|
| `20261207120643` | `device_pairing` | `abd489ab202fe9765cd9b60d4ed6ca0b0aa5df4f432da2b4d133f28ee11e6da1` |

Isi: tabel `internal.pair_codes`, `internal.pair_user_state` (RLS aktif, tanpa grant klien), RPC
`create_pair_code(family_id, ttl_minutes)` dan `join_with_pair_code(code, display_name, device_id, label, platform)`
(SECURITY DEFINER, `search_path = ''`, EXECUTE hanya `authenticated`). Tidak ada perubahan tabel lama; M1–M8
tidak diubah. Undangan email M6 tetap ada tetapi tidak dipakai klien.

Aturan:
- Kode: 32 simbol × 8 (40 bit), disimpan sebagai SHA-256, sekali pakai, berlaku 30 menit (5–1440), satu kode aktif per pembuat.
- Semua anggota aktif boleh membuat kode.
- Gagal 5× dalam 30 menit per user → cooldown 15 menit.
- Bila pemanggil masih di keluarga lain: satu-satunya anggota → keluarga lama **diarsipkan** (data tetap, final);
  anggota biasa → keluar; owner dengan anggota lain → `owner_has_members`. K3 tetap ditegakkan index.

## Verifikasi
- Tes perilaku di staging (blok selalu di-rollback): `supabase/tests/device_pairing_test.sql` → **21/21 lulus**;
  setelahnya `pair_codes`/`pair_user_state` kosong.
- Security advisor: hanya pola yang disengaja (RPC SECURITY DEFINER untuk `authenticated`, tabel internal RLS tanpa policy).
- Klien: sesi anonim Supabase dibuat otomatis bila belum ada sesi; sesi email lama tetap dipakai.

## Prasyarat yang masih dibutuhkan
Supabase Auth → **Allow anonymous sign-ins = ON** (staging). Tanpa ini HP tanpa akun email menerima pesan
"Sinkron tanpa akun belum diaktifkan di server".
