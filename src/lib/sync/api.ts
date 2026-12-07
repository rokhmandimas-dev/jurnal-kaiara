/** Kontrak RPC sinkronisasi (A4.1 §7.2–§7.3). Implementasi nyata ada di `src/lib/cloud/rpc.ts`. */
import type { Json, JsonObject } from './merge';

export interface RpcFail {
  ok: false;
  code: string;
  [k: string]: unknown;
}

export interface WireMutation {
  mutation_id: string;
  client_seq: number;
  entity: string;
  id: string;
  op: 'upsert' | 'delete' | 'restore';
  base_version: number;
  data?: JsonObject | null;
}

export interface CoreResult {
  status: 'applied' | 'conflict' | 'rejected' | 'invariant';
  version: number | null;
  seq: number | null;
  code: string | null;
  field: string | null;
}

export type MutationResult =
  | (CoreResult & {
      mutation_id: string;
      replayed: boolean;
      server?: { version: number; exists: boolean; deleted: boolean; data?: JsonObject };
    })
  | { mutation_id: string; status: 'seq_reused'; replayed: false }
  | { mutation_id: string; status: 'mutation_id_reused'; replayed: false; stored: CoreResult };

export type PushResponse = { ok: true; results: MutationResult[]; last_seq: number } | RpcFail;

export type PullChange =
  | {
      t: 'record';
      seq: number;
      entity: string;
      id: string;
      version: number;
      deleted: boolean;
      data: JsonObject | null;
    }
  | { t: 'member'; seq: number; user_id: string; display_name: string; role: 'owner' | 'member'; removed_at: string | null }
  | { t: 'device'; seq: number; id: string; user_id: string; label: string; retired_at: string | null }
  | { t: 'settings' | 'media' | 'owner_transfer'; seq: number; [k: string]: Json };

export type PullResponse =
  | {
      ok: true;
      next_seq: number;
      has_more: boolean;
      last_seq: number;
      family_status: 'active' | 'archived';
      changes: PullChange[];
    }
  | RpcFail;

export interface SyncApi {
  push(familyId: string, deviceId: string, mutations: WireMutation[]): Promise<PushResponse>;
  pull(familyId: string, since: number, limit: number): Promise<PullResponse>;
  registerDevice(familyId: string, deviceId: string, label: string): Promise<{ ok: true } | RpcFail>;
}

export const PROTOCOL_VERSION = 1;
