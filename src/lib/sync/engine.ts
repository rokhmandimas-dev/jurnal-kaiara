/**
 * Mesin sinkronisasi local-first.
 *
 * Siklus `syncOnce`:
 *  1. pull — tarik perubahan server sejak cursor, terapkan ke tabel lokal bila record lokal tidak sedang diubah;
 *  2. capture — bandingkan tabel lokal dengan `syncMeta` (status server terakhir) dan buat entri outbox untuk
 *     setiap perbedaan. Entri outbox tidak pernah diubah isinya setelah dibuat (A4.1 §7.2.1);
 *  3. push — kirim outbox berurutan `client_seq`, lalu proses hasil per mutasi (§7.2.2, §8.1).
 *
 * Data jurnal tetap di IndexedDB; semua fitur bekerja offline. Tidak ada data yang dihapus diam-diam:
 * nilai yang kalah dalam konflik disalin ke `syncConflicts`.
 */
import type { Table } from 'dexie';
import type { JurnalDB } from '../../db/schema';
import { newId } from '../id';
import { INITIAL_PROFILE } from '../../db/seed';
import type { MutationResult, SyncApi, WireMutation } from './api';
import { sameJson, threeWayMerge, toJsonObject, uuidv7, type JsonObject } from './merge';
import {
  keyOf,
  SYNC_ENTITIES,
  SYNCED_SETTING_KEYS,
  type Member,
  type OutboxEntry,
  type SyncConflict,
  type SyncEntity,
  type SyncMeta,
  type SyncStatus,
} from './types';

export const STATE = {
  familyId: 'familyId',
  deviceId: 'deviceId',
  deviceLabel: 'deviceLabel',
  cursor: 'cursor',
  nextClientSeq: 'nextClientSeq',
  status: 'status',
  members: 'members',
  userId: 'userId',
  role: 'role',
  familyStatus: 'familyStatus',
  /** Salinan keanggotaan terakhir dari server, untuk tampilan saat offline. */
  membership: 'membership',
} as const;

const TABLE_OF: Record<SyncEntity, string> = {
  profile: 'profile',
  growth: 'growth',
  meals: 'meals',
  recipes: 'recipes',
  health: 'health',
  vaccines: 'vaccines',
  milestones: 'milestones',
  documents: 'documents',
  sleep: 'sleep',
  stools: 'stools',
  diapers: 'diapers',
  setting: 'settings',
};

const BATCH_MAX = 100;
const BATCH_BYTES = 800_000;
const nowISO = () => new Date().toISOString();

export class SyncError extends Error {
  constructor(public code: string, message?: string) {
    super(message ?? code);
  }
}

export class SyncEngine {
  constructor(
    private db: JurnalDB,
    private api: SyncApi,
  ) {}

  // ---------------------------------------------------------------- state
  async get<T>(key: string, fallback: T): Promise<T> {
    const r = await this.db.syncState.get(key);
    return r === undefined ? fallback : (r.value as T);
  }
  async set(key: string, value: unknown): Promise<void> {
    await this.db.syncState.put({ key, value });
  }
  private async setStatus(s: SyncStatus) {
    await this.set(STATE.status, s);
  }

  private table(entity: SyncEntity): Table<Record<string, unknown>, string> {
    return this.db.table(TABLE_OF[entity]) as Table<Record<string, unknown>, string>;
  }

  /** Record lokal dalam bentuk JSON yang dikirim ke server (pengaturan: `{key, value}`). */
  private async readLocal(entity: SyncEntity, id: string): Promise<JsonObject | null> {
    const r = await this.table(entity).get(id);
    if (!r) return null;
    return entity === 'setting' ? toJsonObject({ key: r.key, value: r.value }) : toJsonObject(r);
  }
  private async writeLocal(entity: SyncEntity, id: string, data: JsonObject | null) {
    if (data) await this.table(entity).put(data as Record<string, unknown>);
    else await this.table(entity).delete(id);
  }

  /**
   * Menghubungkan perangkat ini ke keluarga. Bila keluarga berganti, status sinkron lama (meta, cursor)
   * dikosongkan supaya semua data lokal dikirim sebagai data baru. Data jurnal lokal tidak disentuh.
   */
  async attach(familyId: string, deviceId: string, deviceLabel: string, userId: string, role: string) {
    const prev = await this.get<string | null>(STATE.familyId, null);
    await this.db.transaction('rw', [this.db.syncState, this.db.syncMeta, this.db.syncOutbox, this.db.mediaSync], async () => {
      if (prev !== familyId) {
        await this.db.syncMeta.clear();
        await this.db.mediaSync.clear();
        await this.set(STATE.cursor, 0);
        await this.set(STATE.members, {});
      }
      await this.set(STATE.familyId, familyId);
      await this.set(STATE.deviceId, deviceId);
      await this.set(STATE.deviceLabel, deviceLabel);
      await this.set(STATE.userId, userId);
      await this.set(STATE.role, role);
      await this.renumberOutbox();
    });
  }

  /** Memutus keluarga di perangkat ini. Data jurnal lokal dan outbox yang belum terkirim tetap disimpan. */
  async detach() {
    await this.db.transaction('rw', this.db.syncState, async () => {
      for (const k of [STATE.familyId, STATE.deviceId, STATE.role, STATE.members, STATE.familyStatus, STATE.membership]) {
        await this.db.syncState.delete(k);
      }
      await this.setStatus({ phase: 'idle' });
    });
  }

  /** client_seq dimulai dari 1 untuk setiap device_id baru (watermark server 0). */
  private async renumberOutbox() {
    const entries = await this.db.syncOutbox.orderBy('clientSeq').toArray();
    let n = 1;
    for (const e of entries) await this.db.syncOutbox.update(e.mutationId, { clientSeq: n++ });
    await this.set(STATE.nextClientSeq, n);
  }

  // ---------------------------------------------------------------- main
  async syncOnce(): Promise<{ pulled: number; pushed: number }> {
    const familyId = await this.get<string | null>(STATE.familyId, null);
    if (!familyId) throw new SyncError('not_connected');
    await this.setStatus({ phase: 'syncing', lastSyncAt: (await this.status()).lastSyncAt });
    try {
      let pulled = await this.pull(familyId);
      let pushed = 0;
      for (let round = 0; round < 4; round++) {
        await this.capture();
        const r = await this.push(familyId);
        pushed += r.sent;
        if (!r.needsAnotherRound) break;
        pulled += await this.pull(familyId);
      }
      await this.setStatus({ phase: 'idle', lastSyncAt: nowISO() });
      return { pulled, pushed };
    } catch (e) {
      const code = e instanceof SyncError ? e.code : 'network';
      const paused = code === 'sync_paused' || code === 'client_outdated' || code === 'family_archived';
      await this.setStatus({
        phase: paused ? 'paused' : 'error',
        lastSyncAt: (await this.status()).lastSyncAt,
        message: code,
      });
      throw e;
    }
  }

  async status(): Promise<SyncStatus> {
    return this.get<SyncStatus>(STATE.status, { phase: 'idle' });
  }

  // ---------------------------------------------------------------- pull
  async pull(familyId: string): Promise<number> {
    let applied = 0;
    for (let page = 0; page < 1000; page++) {
      const since = await this.get<number>(STATE.cursor, 0);
      const res = await this.api.pull(familyId, since, 500);
      if (!res.ok) {
        if (res.code === 'cursor_ahead') {
          await this.set(STATE.cursor, 0);
          continue;
        }
        throw new SyncError(res.code);
      }
      await this.db.transaction(
        'rw',
        [...SYNC_ENTITIES.map((e) => this.table(e)), this.db.syncMeta, this.db.syncState, this.db.syncOutbox, this.db.syncConflicts, this.db.mediaSync],
        async () => {
          const members = await this.get<Record<string, Member>>(STATE.members, {});
          for (const c of res.changes) {
            if (c.t === 'record') {
              if (await this.applyServerRecord(c.entity as SyncEntity, c.id, c.version, c.deleted, c.data)) applied++;
            } else if (c.t === 'member') {
              members[c.user_id] = { user_id: c.user_id, display_name: c.display_name, role: c.role, removed_at: c.removed_at };
            } else if (c.t === 'media') {
              await this.applyServerMedia(c as unknown as Record<string, unknown>);
            }
          }
          await this.set(STATE.members, members);
          await this.set(STATE.familyStatus, res.family_status);
          await this.set(STATE.cursor, res.next_seq);
        },
      );
      if (!res.has_more) break;
    }
    return applied;
  }

  /** Simpan metadata media dari server; berkasnya diunduh terpisah oleh MediaSyncer. */
  private async applyServerMedia(c: Record<string, unknown>) {
    const id = String(c.media_id);
    const row = (await this.db.mediaSync.get(id)) ?? { id };
    row.remote = {
      kind: String(c.kind),
      mime: String(c.mime),
      name: String(c.name ?? ''),
      size: Number(c.size),
      createdAt: String(c.created_at),
      uploadState: c.upload_state as 'pending' | 'uploaded' | 'not_uploadable',
      storagePath: String(c.storage_path),
    };
    await this.db.mediaSync.put(row);
  }

  /** Terapkan satu record server ke lokal. Mengembalikan true bila data lokal berubah. */
  private async applyServerRecord(
    entity: SyncEntity,
    id: string,
    version: number,
    deleted: boolean,
    data: JsonObject | null,
  ): Promise<boolean> {
    if (!SYNC_ENTITIES.includes(entity)) return false;
    if (entity === 'setting' && !(SYNCED_SETTING_KEYS as readonly string[]).includes(id)) return false;
    const key = keyOf(entity, id);
    const meta = await this.db.syncMeta.get(key);
    if (meta && meta.version >= version) return false;
    const local = await this.readLocal(entity, id);
    const pending = (await this.db.syncOutbox.where('key').equals(key).filter((e) => e.status === 'pending').count()) > 0;
    const server = deleted ? null : data;
    const newMeta: SyncMeta = { key, version, deleted, data: server };

    if (!meta) {
      if (!local || sameJson(local, server)) {
        if (!pending) await this.writeLocal(entity, id, server);
        await this.db.syncMeta.put(newMeta);
        return !local && !!server;
      }
      if (pending) return false; // push akan mendapat konflik dan menggabungkannya
      // Record lokal yang belum pernah tersinkron bertemu versi server (mis. profil 'main' saat bergabung):
      // versi server dipakai, versi lokal disimpan utuh di daftar konflik.
      if (server) {
        // Profil bawaan yang belum pernah diubah bukan data pengguna: tidak perlu dicatat sebagai konflik.
        const { updatedAt: _u, ...rest } = local;
        if (!(entity === 'profile' && sameJson(rest, INITIAL_PROFILE))) {
          await this.addConflict({ key, entity, recordId: id, kind: 'replaced_on_join', localRecord: local });
        }
        await this.writeLocal(entity, id, server);
        await this.db.syncMeta.put(newMeta);
        return true;
      }
      await this.db.syncMeta.put(newMeta); // tombstone di server, record lokal baru: capture akan mengirim restore
      return false;
    }

    const localChanged = !sameJson(local, meta.deleted ? null : meta.data);
    if (!localChanged && !pending) {
      await this.writeLocal(entity, id, server);
      await this.db.syncMeta.put(newMeta);
      return true;
    }
    // Perangkat ini sedang mengubah record yang sama: biarkan lokal, push akan menangani konflik.
    return false;
  }

  // ---------------------------------------------------------------- capture
  async capture(): Promise<number> {
    let created = 0;
    await this.db.transaction(
      'rw',
      [...SYNC_ENTITIES.map((e) => this.table(e)), this.db.syncMeta, this.db.syncState, this.db.syncOutbox],
      async () => {
        const metas = new Map((await this.db.syncMeta.toArray()).map((m) => [m.key, m]));
        const outbox = await this.db.syncOutbox.toArray();
        const byKey = new Map<string, OutboxEntry[]>();
        for (const e of outbox) byKey.set(e.key, [...(byKey.get(e.key) ?? []), e]);
        let nextSeq = await this.get<number>(STATE.nextClientSeq, 1);

        const seen = new Set<string>();
        const candidates: { entity: SyncEntity; id: string; local: JsonObject | null }[] = [];
        for (const entity of SYNC_ENTITIES) {
          const rows = await this.table(entity).toArray();
          for (const r of rows) {
            const id = String(entity === 'setting' ? r.key : r.id);
            if (entity === 'setting' && !(SYNCED_SETTING_KEYS as readonly string[]).includes(id)) continue;
            const local = entity === 'setting' ? toJsonObject({ key: r.key, value: r.value }) : toJsonObject(r);
            candidates.push({ entity, id, local });
            seen.add(keyOf(entity, id));
          }
        }
        for (const m of metas.values()) {
          if (seen.has(m.key)) continue;
          const i = m.key.indexOf(':');
          candidates.push({ entity: m.key.slice(0, i) as SyncEntity, id: m.key.slice(i + 1), local: null });
        }

        for (const { entity, id, local } of candidates) {
          const key = keyOf(entity, id);
          const entries = byKey.get(key) ?? [];
          if (entries.some((e) => e.status === 'pending')) continue;
          const meta = metas.get(key);
          let op: OutboxEntry['op'] | null = null;
          let base = 0;
          if (local) {
            if (!meta) op = 'upsert';
            else if (meta.deleted) {
              op = 'restore';
              base = meta.version;
            } else if (!sameJson(local, meta.data)) {
              op = 'upsert';
              base = meta.version;
            }
          } else if (meta && !meta.deleted) {
            op = 'delete';
            base = meta.version;
          }
          if (!op) continue;
          // Jangan mengirim ulang isi yang sama yang sudah pernah ditolak server.
          if (entries.some((e) => e.status === 'rejected' && e.op === op && sameJson(e.data, local))) continue;
          await this.db.syncOutbox.add({
            mutationId: uuidv7(),
            clientSeq: nextSeq++,
            key,
            entity,
            id,
            op,
            baseVersion: base,
            data: op === 'delete' ? null : local,
            status: 'pending',
            createdAt: nowISO(),
          });
          created++;
        }
        await this.set(STATE.nextClientSeq, nextSeq);
      },
    );
    return created;
  }

  // ---------------------------------------------------------------- push
  private async push(familyId: string): Promise<{ sent: number; needsAnotherRound: boolean }> {
    let sent = 0;
    let again = false;
    for (let guard = 0; guard < 100; guard++) {
      const pending = await this.db.syncOutbox.where('status').equals('pending').sortBy('clientSeq');
      if (!pending.length) break;
      const batch: OutboxEntry[] = [];
      let bytes = 0;
      for (const e of pending) {
        const size = JSON.stringify(e.data ?? null).length + 200;
        if (batch.length && (batch.length >= BATCH_MAX || bytes + size > BATCH_BYTES)) break;
        batch.push(e);
        bytes += size;
      }
      const deviceId = await this.get<string | null>(STATE.deviceId, null);
      if (!deviceId) throw new SyncError('no_device');
      const res = await this.api.push(familyId, deviceId, batch.map(toWire));
      if (!res.ok) {
        if (res.code === 'unknown_device' || res.code === 'device_retired') {
          await this.reregister(familyId);
          continue;
        }
        if (res.code === 'invalid_batch' && batch.length > 1) {
          // Kirim satu per satu supaya mutasi yang malformed bisa dikarantina.
          const single = await this.api.push(familyId, deviceId, [toWire(batch[0])]);
          if (!single.ok && single.code === 'invalid_batch') {
            await this.db.syncOutbox.update(batch[0].mutationId, { status: 'rejected', code: 'invalid_batch' });
            continue;
          }
          if (single.ok) {
            again = (await this.handleResults([batch[0]], single.results, familyId)) || again;
            sent++;
            continue;
          }
          throw new SyncError(single.code);
        }
        if (res.code === 'invalid_batch') {
          await this.db.syncOutbox.update(batch[0].mutationId, { status: 'rejected', code: 'invalid_batch' });
          continue;
        }
        throw new SyncError(res.code);
      }
      const reReg = await this.handleResults(batch, res.results, familyId);
      again = reReg || again;
      sent += batch.length;
    }
    return { sent, needsAnotherRound: again };
  }

  private async reregister(familyId: string) {
    const label = await this.get<string>(STATE.deviceLabel, 'Perangkat');
    const newDevice = newId();
    const r = await this.api.registerDevice(familyId, newDevice, label);
    if (!r.ok) throw new SyncError(r.code);
    await this.db.transaction('rw', [this.db.syncState, this.db.syncOutbox], async () => {
      await this.set(STATE.deviceId, newDevice);
      await this.renumberOutbox();
    });
  }

  /** Memproses hasil per mutasi. Mengembalikan true bila perlu putaran capture/push lagi. */
  private async handleResults(batch: OutboxEntry[], results: MutationResult[], familyId: string): Promise<boolean> {
    const byId = new Map(results.map((r) => [r.mutation_id, r]));
    let again = false;
    let reReg = false;
    await this.db.transaction(
      'rw',
      [...SYNC_ENTITIES.map((e) => this.table(e)), this.db.syncMeta, this.db.syncState, this.db.syncOutbox, this.db.syncConflicts],
      async () => {
        for (const e of batch) {
          const r = byId.get(e.mutationId);
          if (!r) continue;
          if (r.status === 'seq_reused') {
            reReg = true;
            continue;
          }
          if (r.status === 'mutation_id_reused') {
            // Bug klien; entri lama dianggap selesai dan state diambil ulang dari server.
            await this.db.syncOutbox.delete(e.mutationId);
            await this.db.syncMeta.delete(e.key);
            again = true;
            continue;
          }
          again = (await this.applyResult(e, r)) || again;
        }
      },
    );
    if (reReg) {
      await this.reregister(familyId);
      again = true;
    }
    return again;
  }

  private async applyResult(e: OutboxEntry, r: Extract<MutationResult, { status: 'applied' | 'conflict' | 'rejected' | 'invariant' }>) {
    const meta = await this.db.syncMeta.get(e.key);
    switch (r.status) {
      case 'applied': {
        const deleted = e.op === 'delete';
        await this.db.syncMeta.put({ key: e.key, version: r.version ?? 0, deleted, data: deleted ? null : e.data });
        await this.db.syncOutbox.delete(e.mutationId);
        return false;
      }
      case 'rejected':
      case 'invariant':
        await this.db.syncOutbox.update(e.mutationId, { status: 'rejected', code: r.code ?? r.status, field: r.field ?? undefined });
        return false;
      case 'conflict': {
        await this.db.syncOutbox.delete(e.mutationId);
        const server = r.server ?? { version: r.version ?? 0, exists: false, deleted: false };
        const local = await this.readLocal(e.entity, e.id);
        if (!server.exists) {
          // not_found: kirim ulang sebagai record baru (capture membuat upsert base 0).
          await this.db.syncMeta.delete(e.key);
          return true;
        }
        if (server.deleted) {
          // Dihapus di perangkat lain. Penghapusan diterima; isi lokal disimpan untuk dipulihkan.
          if (local) {
            await this.addConflict({ key: e.key, entity: e.entity, recordId: e.id, kind: 'deleted_remotely', localRecord: local });
            await this.writeLocal(e.entity, e.id, null);
          }
          await this.db.syncMeta.put({ key: e.key, version: server.version, deleted: true, data: null });
          return false;
        }
        const serverData = server.data ?? {};
        if (!local) {
          // Dihapus di sini, diubah di perangkat lain: versi terbaru dipertahankan.
          await this.addConflict({ key: e.key, entity: e.entity, recordId: e.id, kind: 'edited_remotely', serverValue: serverData });
          await this.writeLocal(e.entity, e.id, serverData);
          await this.db.syncMeta.put({ key: e.key, version: server.version, deleted: false, data: serverData });
          return false;
        }
        const base = meta && !meta.deleted ? meta.data : null;
        const { merged, conflicts } = threeWayMerge(base, local, serverData);
        for (const c of conflicts) {
          await this.addConflict({
            key: e.key,
            entity: e.entity,
            recordId: e.id,
            kind: 'field',
            field: c.field,
            localValue: c.local,
            serverValue: c.server,
            localRecord: local,
          });
        }
        await this.writeLocal(e.entity, e.id, merged);
        await this.db.syncMeta.put({ key: e.key, version: server.version, deleted: false, data: serverData });
        return !sameJson(merged, serverData);
      }
    }
  }

  private async addConflict(c: Omit<SyncConflict, 'id' | 'createdAt'>) {
    await this.db.syncConflicts.add({ ...c, createdAt: nowISO() });
  }

  // ---------------------------------------------------------------- UI helpers
  async pendingCount() {
    return this.db.syncOutbox.where('status').equals('pending').count();
  }

  /** Pulihkan record dari salinan konflik (akan dikirim sebagai restore/upsert pada sinkron berikutnya). */
  async restoreFromConflict(id: number) {
    const c = await this.db.syncConflicts.get(id);
    if (!c?.localRecord) return;
    await this.db.transaction('rw', [this.table(c.entity), this.db.syncConflicts], async () => {
      await this.writeLocal(c.entity, c.recordId, c.localRecord!);
      await this.db.syncConflicts.delete(id);
    });
  }

  /** Pakai nilai server untuk satu field yang bertabrakan. */
  async useServerValue(id: number) {
    const c = await this.db.syncConflicts.get(id);
    if (!c || c.kind !== 'field' || !c.field) return;
    await this.db.transaction('rw', [this.table(c.entity), this.db.syncConflicts], async () => {
      const local = await this.readLocal(c.entity, c.recordId);
      if (local) {
        const next = { ...local };
        if (c.serverValue === undefined) delete next[c.field!];
        else next[c.field!] = c.serverValue as JsonObject[string];
        await this.writeLocal(c.entity, c.recordId, next);
      }
      await this.db.syncConflicts.delete(id);
    });
  }
}

function toWire(e: OutboxEntry): WireMutation {
  const m: WireMutation = {
    mutation_id: e.mutationId,
    client_seq: e.clientSeq,
    entity: e.entity,
    id: e.id,
    op: e.op,
    base_version: e.baseVersion,
  };
  if (e.op !== 'delete') m.data = e.data;
  return m;
}
