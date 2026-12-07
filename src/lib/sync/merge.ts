/**
 * Fungsi murni untuk sinkronisasi: bentuk kanonik record, perbandingan, dan
 * penggabungan tiga arah (A4.1 §8.1). Tidak menyentuh database.
 */

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type JsonObject = { [k: string]: Json };

/** Salinan JSON murni (membuang `undefined`, fungsi, dll.) seperti yang akan dikirim ke server. */
export function toJsonObject(value: unknown): JsonObject {
  return JSON.parse(JSON.stringify(value)) as JsonObject;
}

/** Serialisasi deterministik (key diurutkan) untuk membandingkan isi record. */
export function canonical(value: unknown): string {
  return JSON.stringify(sortDeep(value === undefined ? null : JSON.parse(JSON.stringify(value))));
}

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) out[k] = sortDeep((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

export function sameJson(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

export interface FieldConflict {
  field: string;
  local: Json | undefined;
  server: Json | undefined;
}

/** Field yang tidak pernah dianggap konflik isi (waktu perangkat tidak menentukan pemenang, §8.1 butir 4). */
const IGNORED_CONFLICT_FIELDS = new Set(['updatedAt']);

/**
 * Gabung tiga arah per field tingkat atas.
 * - field yang hanya diubah satu pihak diambil dari pihak itu;
 * - `mediaIds` digabung sebagai himpunan;
 * - field yang diubah kedua pihak dengan nilai berbeda: nilai lokal dipakai dan field dicatat sebagai konflik
 *   (nilai server tetap tersimpan di daftar konflik, sehingga tidak ada data yang hilang).
 */
export function threeWayMerge(
  base: JsonObject | null | undefined,
  local: JsonObject,
  server: JsonObject,
): { merged: JsonObject; conflicts: FieldConflict[] } {
  const b = base ?? {};
  const merged: JsonObject = {};
  const conflicts: FieldConflict[] = [];
  const keys = new Set([...Object.keys(b), ...Object.keys(local), ...Object.keys(server)]);
  for (const k of [...keys].sort()) {
    const bv = b[k];
    const lv = local[k];
    const sv = server[k];
    let out: Json | undefined;
    if (sameJson(lv, sv)) out = lv;
    else if (sameJson(lv, bv)) out = sv;
    else if (sameJson(sv, bv)) out = lv;
    else if (k === 'mediaIds' && Array.isArray(lv) && Array.isArray(sv)) {
      const removedLocal = new Set((Array.isArray(bv) ? bv : []).filter((x) => !lv.includes(x)));
      const removedServer = new Set((Array.isArray(bv) ? bv : []).filter((x) => !sv.includes(x)));
      out = [...new Set([...lv, ...sv])].filter((x) => !removedLocal.has(x) && !removedServer.has(x));
    } else if (IGNORED_CONFLICT_FIELDS.has(k)) {
      out = typeof lv === 'string' && typeof sv === 'string' ? (lv > sv ? lv : sv) : (lv ?? sv);
    } else {
      out = lv;
      conflicts.push({ field: k, local: lv, server: sv });
    }
    if (out !== undefined) merged[k] = out;
  }
  return { merged, conflicts };
}

/** UUIDv7 (RFC 9562): 48 bit milidetik + acak. Dipakai sebagai `mutation_id`. */
export function uuidv7(now: number = Date.now()): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let ms = BigInt(now);
  for (let i = 5; i >= 0; i--) {
    bytes[i] = Number(ms & 0xffn);
    ms >>= 8n;
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
