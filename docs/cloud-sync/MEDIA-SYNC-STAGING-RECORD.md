# Catatan M9 — Sinkron foto & video (staging)

**Masalah:** catatan dan profil tersinkron antar-HP, tetapi berkas foto/video tidak, sehingga HP lain melihat ikon gambar rusak.
Penyebabnya: penyimpanan berkas di cloud (Storage) belum ada. Hanya *id* foto yang ikut terkirim.

## Server (Supabase staging `qndvbiwooqaqbsfixrqi`)
- Migration `supabase/migrations/20261207125547_media_sync.sql` sudah diterapkan ke staging (versi 20261207125547). Production tidak disentuh.
- Bucket `family-media`: **privat**, maksimal 50 MB per berkas, hanya `image/*` dan `video/*`.
- Policy `storage.objects`:
  - baca: hanya anggota aktif keluarga yang foldernya sesuai;
  - unggah: hanya ke path yang sudah didaftarkan lewat `register_media` dan masih berstatus `pending`.
  - Tidak ada policy update atau hapus, jadi berkas tidak bisa ditimpa atau dihapus dari aplikasi.
- RPC (SECURITY DEFINER, `search_path=''`, hanya untuk `authenticated`):
  - `register_media`: idempoten; mengembalikan `media_conflict` bila isi berbeda.
  - `confirm_media_upload`: memeriksa objek ada dan ukurannya cocok.
  - `mark_media_not_uploadable`.
- Tes `supabase/tests/media_sync_test.sql` (blok selalu di-rollback): **14/14 lolos**.

## Aplikasi
- Dexie v5: tabel `mediaSync` berisi status per foto. Tabel ini tidak ikut backup.
- `src/lib/sync/mediaSync.ts`: setelah sinkron catatan, aplikasi:
  - mengunggah foto lokal yang belum ada di cloud (maksimal 5 per putaran);
  - mengunduh foto yang belum ada di HP ini (maksimal 10 per putaran).
  - Bila gagal karena jaringan, dicoba lagi dengan jeda 30 detik, makin panjang sampai maksimal 30 menit.
  - Data lokal tidak pernah dihapus.
- Foto lama yang sudah tersimpan di HP ikut terunggah otomatis saat aplikasi dibuka dan tersambung.
- Saat aplikasi terbuka, aplikasi memeriksa perubahan dari HP lain tiap **10 detik** (sebelumnya 30 detik).
- Halaman Sinkron menampilkan status "Foto & video: … menunggu diunggah/diunduh" atau "semua sudah tersinkron".

## Verifikasi
- `tsc --noEmit` bersih; vitest **197/197** lolos, termasuk `tests/unit/media-sync.test.ts` (4 skenario).
- E2E staging `tests/e2e/sync-photos.cjs`, 11/11 lolos:
  - HP Ayah mengunggah foto dokumentasi dan foto profil, lalu HP Ibu menampilkan gambar aslinya;
  - HP Ibu mengunggah balik, lalu HP Ayah menerima.
- E2E pasangan lama `tests/e2e/sync-two-accounts.cjs`: 0 gagal, jadi tidak ada regresi.
