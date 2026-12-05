import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from '../../src/features/reports/csv';

describe('CSV', () => {
  it('mengutip sel yang berisi pemisah/kutip/baris baru', () => {
    expect(csvCell('a,b', ',')).toBe('"a,b"');
    expect(csvCell('kata "x"', ',')).toBe('"kata ""x"""');
    expect(csvCell('baris\nbaru', ',')).toBe('"baris\nbaru"');
  });
  it('mencegah injeksi formula spreadsheet tetapi tidak mengubah angka negatif', () => {
    expect(csvCell('=HYPERLINK("x")', ',')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell(-0.34, ',')).toBe('-0.34');
  });
  it('format Excel Indonesia memakai ; dan desimal koma, dengan BOM UTF-8', () => {
    const out = toCsv(['a', 'b'], [[1.5, 'x']], 'excel-id');
    expect(out.startsWith('﻿')).toBe(true);
    expect(out).toContain('1,5;x');
  });
});
