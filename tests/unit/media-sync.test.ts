// @vitest-environment node
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { JurnalDB } from '../../src/db/schema';
import { MediaSyncer, type MediaRpcResult, type MediaTransport } from '../../src/lib/sync/mediaSync';

/** Server + Storage palsu: meniru register_media / confirm_media_upload / bucket family-media. */
class FakeCloud {
  meta = new Map<string, { sha: string; size: number; mime: string; name: string; kind: string; createdAt: string; state: string; path: string }>();
  objects = new Map<string, Blob>();
  online = true;
  uploads = 0;
  transport(): MediaTransport {
    const check = () => {
      if (!this.online) throw new TypeError('Failed to fetch');
    };
    return {
      register: async (a): Promise<MediaRpcResult> => {
        check();
        const prev = this.meta.get(a.mediaId);
        if (prev) {
          if (prev.sha !== a.sha256) return { ok: false, code: 'media_conflict' };
          return { ok: true, storage_path: prev.path, upload_state: prev.state };
        }
        const path = `${a.familyId}/${a.mediaId}/1`;
        this.meta.set(a.mediaId, { sha: a.sha256, size: a.size, mime: a.mime, name: a.name, kind: a.kind, createdAt: a.createdAt, state: 'pending', path });
        return { ok: true, storage_path: path, upload_state: 'pending' };
      },
      confirm: async (_f, _d, id) => {
        check();
        const m = this.meta.get(id)!;
        const o = this.objects.get(m.path);
        if (!o) return { ok: false, code: 'object_missing' };
        if (o.size !== m.size) return { ok: false, code: 'size_mismatch' };
        m.state = 'uploaded';
        return { ok: true, upload_state: 'uploaded' };
      },
      markNotUploadable: async () => ({ ok: true }),
      upload: async (path, blob) => {
        check();
        if (this.objects.has(path)) return 'exists';
        this.uploads++;
        this.objects.set(path, blob);
        return 'ok';
      },
      download: async (path) => {
        check();
        const o = this.objects.get(path);
        if (!o) throw new Error('not found');
        return o;
      },
    };
  }
  /** Apa yang akan diterima HP lain lewat pull_changes (baris media). */
  async deliverTo(db: JurnalDB) {
    for (const [id, m] of this.meta)
      await db.mediaSync.put({
        ...((await db.mediaSync.get(id)) ?? { id }),
        remote: { kind: m.kind, mime: m.mime, name: m.name, size: m.size, createdAt: m.createdAt, uploadState: m.state as 'pending', storagePath: m.path },
      });
  }
}

let n = 0;
async function phone() {
  const db = new JurnalDB(`media-test-${++n}`);
  await db.open();
  return db;
}
const photo = (id: string, bytes = 'foto-kaiara') => ({
  id, kind: 'image' as const, mime: 'image/jpeg', name: `${id}.jpg`, size: bytes.length, createdAt: '2026-12-07T00:00:00.000Z',
  blob: new Blob([bytes], { type: 'image/jpeg' }),
});

describe('MediaSyncer', () => {
  it('foto dari HP Ayah terunggah lalu muncul di HP Ibu', async () => {
    const cloud = new FakeCloud();
    const ayah = await phone();
    const ibu = await phone();
    await ayah.media.put(photo('m-1'));
    const sa = new MediaSyncer(ayah, cloud.transport());
    expect((await sa.counts()).toUpload).toBe(1);
    expect(await sa.runOnce('fam', 'dev-a')).toMatchObject({ uploaded: 1 });
    expect(await sa.counts()).toEqual({ toUpload: 0, toDownload: 0, failed: 0 });

    await cloud.deliverTo(ibu);
    const si = new MediaSyncer(ibu, cloud.transport());
    expect((await si.counts()).toDownload).toBe(1);
    expect(await si.runOnce('fam', 'dev-b')).toMatchObject({ downloaded: 1 });
    const got = await ibu.media.get('m-1');
    expect(got?.mime).toBe('image/jpeg');
    expect(await got!.blob.text()).toBe('foto-kaiara');
    // Foto hasil unduhan tidak diunggah ulang.
    await si.runOnce('fam', 'dev-b');
    expect(cloud.uploads).toBe(1);
  });

  it('offline: data lokal aman, dicoba lagi setelah online', async () => {
    let t = 1_000_000;
    const cloud = new FakeCloud();
    const db = await phone();
    await db.media.put(photo('m-2'));
    const s = new MediaSyncer(db, cloud.transport(), () => t);
    cloud.online = false;
    await expect(s.runOnce('fam', 'dev')).rejects.toBeInstanceOf(TypeError);
    expect(await db.media.count()).toBe(1);
    cloud.online = true;
    expect((await s.runOnce('fam', 'dev')).uploaded).toBe(0); // masih jeda tunggu
    t += 31_000;
    expect((await s.runOnce('fam', 'dev')).uploaded).toBe(1);
  });

  it('konfirmasi yang terputus dilanjutkan tanpa unggah ulang', async () => {
    const cloud = new FakeCloud();
    const db = await phone();
    await db.media.put(photo('m-3'));
    const tr = cloud.transport();
    const realConfirm = tr.confirm;
    tr.confirm = async () => {
      throw new TypeError('Failed to fetch');
    };
    let t = 0;
    const s = new MediaSyncer(db, tr, () => t);
    await expect(s.runOnce('fam', 'dev')).rejects.toBeInstanceOf(TypeError);
    tr.confirm = realConfirm;
    t += 60_000;
    expect((await s.runOnce('fam', 'dev')).uploaded).toBe(1);
    expect(cloud.uploads).toBe(1);
  });

  it('berkas sama-id tetapi isi berbeda ditandai gagal, bukan diulang terus', async () => {
    const cloud = new FakeCloud();
    const a = await phone();
    await a.media.put(photo('m-4', 'isi-a'));
    await new MediaSyncer(a, cloud.transport()).runOnce('fam', 'dev-a');
    const b = await phone();
    await b.media.put(photo('m-4', 'isi-b'));
    const sb = new MediaSyncer(b, cloud.transport());
    await sb.runOnce('fam', 'dev-b');
    expect((await sb.counts()).failed).toBe(1);
    expect(await (await b.media.get('m-4'))!.blob.text()).toBe('isi-b'); // data lokal tidak disentuh
  });
});
