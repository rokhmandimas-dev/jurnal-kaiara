import { describe, expect, it, beforeEach } from 'vitest';
import { JurnalDB } from '../../src/db/schema';
import { SyncEngine } from '../../src/lib/sync/engine';
import type { MutationResult, PullChange, SyncApi, WireMutation } from '../../src/lib/sync/api';
import { canonical, threeWayMerge, uuidv7, type JsonObject } from '../../src/lib/sync/merge';

/** Server palsu dalam memori yang meniru keputusan push_changes/pull_changes (A4.1 §7.2 tabel 1–13). */
class FakeServer {
  seq = 0;
  records = new Map<string, { entity: string; id: string; version: number; seq: number; data: JsonObject | null }>();
  applied = new Map<string, { hash: string; result: MutationResult }>();
  watermark = new Map<string, number>();
  devices = new Set<string>();
  online = true;

  api(): SyncApi {
    return {
      registerDevice: async (_f, d) => {
        this.check();
        this.devices.add(d);
        return { ok: true };
      },
      pull: async (_f, since, limit) => {
        this.check();
        if (since > this.seq) return { ok: false, code: 'cursor_ahead' };
        const rows = [...this.records.values()].filter((r) => r.seq > since).sort((a, b) => a.seq - b.seq);
        const page = rows.slice(0, limit);
        const more = rows.length > limit;
        const changes: PullChange[] = page.map((r) => ({
          t: 'record', seq: r.seq, entity: r.entity, id: r.id, version: r.version, deleted: r.data === null, data: r.data,
        }));
        return { ok: true, next_seq: more ? page[page.length - 1].seq : this.seq, has_more: more, last_seq: this.seq, family_status: 'active', changes };
      },
      push: async (_f, device, muts) => {
        this.check();
        if (!this.devices.has(device)) return { ok: false, code: 'unknown_device' };
        const results: MutationResult[] = [];
        for (const m of muts) results.push(this.one(device, m));
        return { ok: true, results, last_seq: this.seq };
      },
    };
  }
  private check() {
    if (!this.online) throw new TypeError('Failed to fetch');
  }
  private one(device: string, m: WireMutation): MutationResult {
    const hash = canonical({ e: m.entity, i: m.id, o: m.op, b: m.base_version, d: m.data ?? null });
    const prev = this.applied.get(m.mutation_id);
    if (prev) {
      if (prev.hash !== hash) return { mutation_id: m.mutation_id, status: 'mutation_id_reused', replayed: false, stored: prev.result as never };
      return { ...prev.result, replayed: true } as MutationResult;
    }
    if (m.client_seq <= (this.watermark.get(device) ?? 0)) return { mutation_id: m.mutation_id, status: 'seq_reused', replayed: false };
    const key = `${m.entity}:${m.id}`;
    const row = this.records.get(key);
    const core = (status: 'applied' | 'conflict', version: number | null, seq: number | null, code: string | null) =>
      ({ mutation_id: m.mutation_id, status, version, seq, code, field: null, replayed: false }) as Record<string, unknown>;
    const serverState = () =>
      row ? (row.data ? { version: row.version, exists: true, deleted: false, data: row.data } : { version: row.version, exists: true, deleted: true }) : { version: 0, exists: false, deleted: false };
    let res: Record<string, unknown>;
    const write = (data: JsonObject | null, version: number) => {
      this.seq++;
      this.records.set(key, { entity: m.entity, id: m.id, version, seq: this.seq, data });
      return core('applied', version, this.seq, null);
    };
    if (m.op === 'upsert') {
      if (!row) res = m.base_version === 0 ? write(m.data!, 1) : { ...core('conflict', 0, null, 'not_found'), server: serverState() };
      else if (!row.data) res = { ...core('conflict', row.version, null, 'deleted'), server: serverState() };
      else if (m.base_version === row.version) res = write(m.data!, row.version + 1);
      else res = { ...core('conflict', row.version, null, 'version_mismatch'), server: serverState() };
    } else if (m.op === 'delete') {
      if (!row) res = core('applied', 0, null, 'noop_already_deleted');
      else if (!row.data) res = core('applied', row.version, null, 'noop_already_deleted');
      else if (m.base_version === row.version) res = write(null, row.version + 1);
      else res = { ...core('conflict', row.version, null, 'version_mismatch'), server: serverState() };
    } else {
      if (!row) res = { ...core('conflict', 0, null, 'not_found'), server: serverState() };
      else if (row.data) res = { ...core('conflict', row.version, null, 'not_deleted'), server: serverState() };
      else if (m.base_version === row.version) res = write(m.data!, row.version + 1);
      else res = { ...core('conflict', row.version, null, 'version_mismatch'), server: serverState() };
    }
    this.applied.set(m.mutation_id, { hash, result: res as MutationResult });
    this.watermark.set(device, m.client_seq);
    return res as MutationResult;
  }
}

const stamp = '2026-12-01T00:00:00.000Z';
const growth = (id: string, weightKg: number, extra: Record<string, unknown> = {}) => ({
  id, date: '2026-12-01', weightKg, lengthMethod: 'recumbent' as const, createdAt: stamp, updatedAt: stamp, ...extra,
});

let n = 0;
async function device(server: FakeServer, label: string) {
  const db = new JurnalDB(`sync-test-${label}-${++n}`);
  await db.open();
  const engine = new SyncEngine(db, server.api());
  const deviceId = crypto.randomUUID();
  server.devices.add(deviceId);
  await engine.attach('fam-1', deviceId, label, `user-${label}`, 'owner');
  return { db, engine };
}

describe('merge helpers', () => {
  it('canonical ignores key order and undefined', () => {
    expect(canonical({ b: 1, a: { d: 2, c: undefined } })).toBe(canonical({ a: { d: 2 }, b: 1 }));
  });
  it('three-way merge combines independent edits and reports true conflicts', () => {
    const base = { id: 'x', a: 1, b: 1, c: 1, mediaIds: ['m1', 'm2'] };
    const local = { id: 'x', a: 2, b: 1, c: 5, mediaIds: ['m1', 'm2', 'm3'] };
    const server = { id: 'x', a: 1, b: 3, c: 7, mediaIds: ['m2', 'm4'] };
    const { merged, conflicts } = threeWayMerge(base, local, server);
    expect(merged).toEqual({ id: 'x', a: 2, b: 3, c: 5, mediaIds: ['m2', 'm3', 'm4'] });
    expect(conflicts).toEqual([{ field: 'c', local: 5, server: 7 }]);
  });
  it('uuidv7 has version 7 and is time ordered', () => {
    const a = uuidv7(1000);
    const b = uuidv7(2000);
    expect(a[14]).toBe('7');
    expect(a < b).toBe(true);
  });
});

describe('SyncEngine (two devices, fake server)', () => {
  let server: FakeServer;
  beforeEach(() => {
    server = new FakeServer();
  });

  it('first device uploads local data including the seeded profile; second device receives it', async () => {
    const ayah = await device(server, 'ayah');
    await ayah.db.growth.put(growth('g1', 7.1));
    await ayah.db.settings.put({ key: 'sleepTargetHours', value: 13 });
    await ayah.db.settings.put({ key: 'lastBackupAt', value: 'x' }); // tidak disinkronkan
    await ayah.engine.syncOnce();
    expect(await ayah.engine.pendingCount()).toBe(0);
    expect(server.records.has('growth:g1')).toBe(true);
    expect(server.records.has('profile:main')).toBe(true);
    expect(server.records.has('setting:sleepTargetHours')).toBe(true);
    expect(server.records.has('setting:lastBackupAt')).toBe(false);

    const ibu = await device(server, 'ibu');
    await ibu.engine.syncOnce();
    expect(await ibu.db.growth.get('g1')).toMatchObject({ weightKg: 7.1 });
    expect((await ibu.db.settings.get('sleepTargetHours'))?.value).toBe(13);
    // Profil seed lokal Ibu digantikan profil server; salinan lokal disimpan sebagai konflik.
    const ayahProfile = await ayah.db.profile.get('main');
    expect(await ibu.db.profile.get('main')).toEqual(ayahProfile);
    // Tidak ada mutasi balik yang tidak perlu.
    expect(await ibu.engine.pendingCount()).toBe(0);
  });

  it('edits and deletes propagate both ways', async () => {
    const ayah = await device(server, 'ayah');
    const ibu = await device(server, 'ibu');
    await ayah.db.growth.put(growth('g1', 7.1));
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce();
    await ibu.db.growth.put(growth('g1', 7.4, { notes: 'ditimbang di posyandu' }));
    await ibu.engine.syncOnce();
    await ayah.engine.syncOnce();
    expect(await ayah.db.growth.get('g1')).toMatchObject({ weightKg: 7.4, notes: 'ditimbang di posyandu' });
    await ayah.db.growth.delete('g1');
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce();
    expect(await ibu.db.growth.get('g1')).toBeUndefined();
    expect(server.records.get('growth:g1')?.data).toBeNull();
  });

  it('phone that already synced its own family can switch: local data is merged, profile follows the new family', async () => {
    // Ayah: keluarga bersama (server utama)
    const ayah = await device(server, 'ayah');
    await ayah.db.profile.update('main', { nickname: 'Kaiara (Ayah)', updatedAt: '2026-12-02T00:00:00.000Z' });
    await ayah.db.growth.put(growth('g1', 7.1));
    await ayah.engine.syncOnce();

    // Ibu: sebelumnya sinkron ke keluarganya sendiri (server lain)
    const own = new FakeServer();
    const db = new JurnalDB(`sync-test-ibu-own-${++n}`);
    await db.open();
    const ownEngine = new SyncEngine(db, own.api());
    const oldDevice = crypto.randomUUID();
    own.devices.add(oldDevice);
    await ownEngine.attach('fam-ibu', oldDevice, 'ibu', 'user-ibu', 'owner');
    await db.profile.update('main', { nickname: 'Kaiara (Ibu)', updatedAt: '2026-12-03T00:00:00.000Z' });
    await db.sleep.put({ id: 's1', startAt: stamp, endAt: '2026-12-01T02:00:00.000Z', type: 'malam', createdAt: stamp, updatedAt: stamp });
    await ownEngine.syncOnce();
    expect(own.records.has('sleep:s1')).toBe(true);

    // Ibu memasukkan kode → HP pindah ke keluarga Ayah
    const engine = new SyncEngine(db, server.api());
    const newDevice = crypto.randomUUID();
    server.devices.add(newDevice);
    await engine.attach('fam-1', newDevice, 'ibu', 'user-ibu', 'member');
    await engine.syncOnce();

    expect(await db.growth.get('g1')).toMatchObject({ weightKg: 7.1 }); // data Ayah masuk
    expect(await db.sleep.get('s1')).toBeTruthy(); // data Ibu tidak hilang
    expect(server.records.has('sleep:s1')).toBe(true); // ... dan ikut diunggah
    expect((await db.profile.get('main'))?.nickname).toBe('Kaiara (Ayah)');
    const [copy] = await db.syncConflicts.toArray();
    expect(copy).toMatchObject({ kind: 'replaced_on_join', entity: 'profile' });
    expect((copy.localRecord as { nickname: string }).nickname).toBe('Kaiara (Ibu)');
    expect(await engine.pendingCount()).toBe(0);

    await ayah.engine.syncOnce();
    expect(await ayah.db.sleep.get('s1')).toBeTruthy(); // dua arah
  });

  it('offline edits are queued and sent once back online', async () => {
    const ayah = await device(server, 'ayah');
    await ayah.engine.syncOnce();
    server.online = false;
    await ayah.db.diapers.put({ id: 'dp1', changedAt: stamp, urine: 'banyak', createdAt: stamp, updatedAt: stamp });
    await expect(ayah.engine.syncOnce()).rejects.toThrow();
    expect((await ayah.engine.status()).phase).toBe('error');
    expect(await ayah.db.diapers.get('dp1')).toBeTruthy(); // data lokal tetap ada
    server.online = true;
    await ayah.engine.syncOnce();
    expect(server.records.get('diapers:dp1')?.version).toBe(1);
    expect(await ayah.engine.pendingCount()).toBe(0);
  });

  it('concurrent edits on different fields merge without loss; same field is recorded as conflict', async () => {
    const ayah = await device(server, 'ayah');
    const ibu = await device(server, 'ibu');
    await ayah.db.growth.put(growth('g1', 7.1, { lengthCm: 65 }));
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce();
    // Keduanya offline mengubah record yang sama.
    await ayah.db.growth.put(growth('g1', 7.2, { lengthCm: 65 }));
    await ibu.db.growth.put(growth('g1', 7.1, { lengthCm: 66 }));
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce(); // konflik → gabung → kirim ulang
    await ayah.engine.syncOnce();
    const expected = { weightKg: 7.2, lengthCm: 66 };
    expect(await ibu.db.growth.get('g1')).toMatchObject(expected);
    expect(await ayah.db.growth.get('g1')).toMatchObject(expected);
    expect(server.records.get('growth:g1')?.data).toMatchObject(expected);
    expect(await ibu.db.syncConflicts.count()).toBe(0);

    await ayah.db.growth.put(growth('g1', 8.0, { lengthCm: 66 }));
    await ibu.db.growth.put(growth('g1', 8.5, { lengthCm: 66 }));
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce();
    const conflicts = await ibu.db.syncConflicts.toArray();
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0]).toMatchObject({ kind: 'field', field: 'weightKg', localValue: 8.5, serverValue: 8.0 });
    // Pilih nilai perangkat lain → tersinkron ke semua.
    await ibu.engine.useServerValue(conflicts[0].id!);
    await ibu.engine.syncOnce();
    await ayah.engine.syncOnce();
    expect(server.records.get('growth:g1')?.data).toMatchObject({ weightKg: 8.0 });
    expect(await ibu.db.growth.get('g1')).toMatchObject({ weightKg: 8.0 });
  });

  it('edit vs remote delete keeps a restorable copy', async () => {
    const ayah = await device(server, 'ayah');
    const ibu = await device(server, 'ibu');
    await ayah.db.growth.put(growth('g1', 7.1));
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce();
    await ayah.db.growth.delete('g1');
    await ibu.db.growth.put(growth('g1', 9.9));
    await ayah.engine.syncOnce();
    await ibu.engine.syncOnce();
    expect(await ibu.db.growth.get('g1')).toBeUndefined();
    const [c] = await ibu.db.syncConflicts.toArray();
    expect(c).toMatchObject({ kind: 'deleted_remotely', recordId: 'g1' });
    await ibu.engine.restoreFromConflict(c.id!);
    await ibu.engine.syncOnce();
    await ayah.engine.syncOnce();
    expect(await ayah.db.growth.get('g1')).toMatchObject({ weightKg: 9.9 });
    expect(server.records.get('growth:g1')?.version).toBe(3);
  });

  it('lost response is replayed idempotently; retired device re-registers and resends the outbox', async () => {
    const ayah = await device(server, 'ayah');
    await ayah.engine.syncOnce();
    await ayah.db.growth.put(growth('g2', 6));
    await ayah.engine.capture();
    const [entry] = await ayah.db.syncOutbox.toArray();
    // Server menerima, tetapi respons "hilang": simulasikan dengan memanggil API langsung.
    const deviceId = (await ayah.db.syncState.get('deviceId'))!.value as string;
    await server.api().push('fam-1', deviceId, [{ mutation_id: entry.mutationId, client_seq: entry.clientSeq, entity: entry.entity, id: entry.id, op: entry.op, base_version: entry.baseVersion, data: entry.data }]);
    const versionAfterFirst = server.records.get('growth:g2')!.version;
    server.devices.delete(deviceId); // perangkat dipensiunkan
    await ayah.engine.syncOnce();
    expect(server.records.get('growth:g2')!.version).toBe(versionAfterFirst); // tidak diterapkan dua kali
    expect(await ayah.engine.pendingCount()).toBe(0);
    expect((await ayah.db.syncState.get('deviceId'))!.value).not.toBe(deviceId);
  });
});
