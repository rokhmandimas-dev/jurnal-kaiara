import { describe, expect, it } from 'vitest';
import { ageInDays, ageParts, formatAge, isValidISODate } from '../../src/lib/dates';
import { parseDecimal } from '../../src/lib/format';

describe('usia', () => {
  it('menghitung tahun, bulan, hari', () => {
    expect(ageParts('2026-06-03', '2026-12-05')).toMatchObject({ years: 0, months: 6, days: 2 });
    expect(ageParts('2026-06-03', '2027-06-03')).toMatchObject({ years: 1, months: 0, days: 0 });
    expect(formatAge(ageParts('2026-06-03', '2026-06-03'))).toBe('0 hari');
    expect(ageInDays('2026-06-03', '2026-06-04')).toBe(1);
  });
  it('validasi tanggal', () => {
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-02-28')).toBe(true);
  });
  it('parse angka desimal dengan koma', () => {
    expect(parseDecimal('2,9')).toBe(2.9);
    expect(parseDecimal('')).toBeUndefined();
    expect(parseDecimal('abc')).toBeNaN();
  });
});
