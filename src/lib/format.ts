const nf = (digits: number) =>
  new Intl.NumberFormat('id-ID', { minimumFractionDigits: 0, maximumFractionDigits: digits });

export function fmtNum(v: number | undefined | null, digits = 2): string {
  if (v === undefined || v === null || Number.isNaN(v)) return '-';
  return nf(digits).format(v);
}

export function fmtSigned(v: number, digits = 2): string {
  const s = nf(digits).format(Math.abs(v));
  if (v > 0) return `+${s}`;
  if (v < 0) return `−${s}`;
  return s;
}

export function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '-';
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${nf(i === 0 ? 0 : 1).format(v)} ${units[i]}`;
}

/** Mengubah teks input angka (boleh pakai koma desimal) menjadi number atau undefined */
export function parseDecimal(input: string): number | undefined {
  const t = input.trim().replace(/\s/g, '').replace(',', '.');
  if (t === '') return undefined;
  if (!/^-?\d+(\.\d+)?$/.test(t)) return Number.NaN;
  return Number(t);
}

export function numToInput(v: number | undefined): string {
  return v === undefined || v === null ? '' : String(v).replace('.', ',');
}
