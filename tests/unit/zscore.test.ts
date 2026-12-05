import { describe, expect, it } from 'vitest';
import whoJson from '../../src/features/growth/who/who-lms.json';
import {
  adjustLenhei,
  computeZScores,
  describeZ,
  lmsAtAge,
  lmsAtLength,
  valueAtSD,
  zFromLMS,
  zFromLMSAdjusted,
  type WhoData,
} from '../../src/features/growth/who/zscore';

// Tabel ringkas WHO dibulatkan 0,1 dan dihitung pada 6,0 bulan (182,6 hari)
const near = (v: number, e: number) => expect(Math.abs(v - e)).toBeLessThanOrEqual(0.1);
const who = whoJson as unknown as WhoData;
const girl = (ageDays: number, extra: object) =>
  computeZScores(who, { sex: 'female', ageDays, lengthMethod: 'recumbent', ...extra });

describe('tabel WHO', () => {
  it('mencakup usia 0–1826 hari untuk kedua jenis kelamin', () => {
    for (const k of ['wfa', 'lhfa', 'hcfa'] as const) {
      expect(who[k]['2'].start).toBe(0);
      expect(who[k]['2'].rows.length).toBe(1827);
      expect(who[k]['1'].rows.length).toBe(1827);
    }
    expect(who.acfa['2'].start).toBe(91);
    expect(who.wfl['2'].start10).toBe(450);
    expect(who.wfh['2'].start10).toBe(650);
  });

  it('nilai LMS anak perempuan hari ke-0 sama dengan file WHO weianthro.txt', () => {
    expect(lmsAtAge(who.wfa['2'], 0)).toEqual([0.3809, 3.2322, 0.14171]);
  });

  // Pembanding independen: tabel ringkas WHO (Girls, 6 bulan) yang dipublikasikan
  // (who.int/tools/child-growth-standards): BB median 7,3 kg; −2SD 5,7; +2SD 9,3;
  // PB median 65,7 cm; −2SD 61,2; +2SD 70,3; LK median 42,2 cm.
  it('sesuai tabel WHO yang dipublikasikan (perempuan, 6 bulan)', () => {
    const day = Math.round(6 * 30.4375);
    const wfa = lmsAtAge(who.wfa['2'], day)!;
    near(valueAtSD(wfa, 0), 7.3);
    near(valueAtSD(wfa, -2), 5.7);
    near(valueAtSD(wfa, 2), 9.3);
    const lh = lmsAtAge(who.lhfa['2'], day)!;
    near(valueAtSD(lh, 0), 65.7);
    near(valueAtSD(lh, -2), 61.2);
    near(valueAtSD(lh, 2), 70.3);
    near(valueAtSD(lmsAtAge(who.hcfa['2'], day)!, 0), 42.2);
  });
});

describe('perhitungan z-score', () => {
  it('nilai median menghasilkan z = 0', () => {
    expect(girl(0, { weightKg: 3.2322 }).wfa).toBe(0);
  });

  it('nilai pada SD menghasilkan z yang sama', () => {
    const lms = lmsAtAge(who.wfa['2'], 100)!;
    for (const sd of [-2, -1, 1, 2]) expect(zFromLMS(valueAtSD(lms, sd), lms)).toBeCloseTo(sd, 8);
  });

  it('restricted adjustment di luar ±3 SD (sesuai anthro)', () => {
    const lms = lmsAtAge(who.wfa['2'], 1522)!;
    const sd3 = valueAtSD(lms, 3);
    const sd2 = valueAtSD(lms, 2);
    const y = sd3 + (sd3 - sd2) * 0.5;
    expect(zFromLMSAdjusted(y, lms)).toBeCloseTo(3.5, 8);
    const sdm3 = valueAtSD(lms, -3);
    const sdm2 = valueAtSD(lms, -2);
    expect(zFromLMSAdjusted(sdm3 - (sdm2 - sdm3), lms)).toBeCloseTo(-4, 8);
  });

  it('koreksi 0,7 cm panjang/tinggi', () => {
    expect(adjustLenhei(100, 60, 'standing')).toBeCloseTo(60.7);
    expect(adjustLenhei(800, 90, 'recumbent')).toBeCloseTo(89.3);
    expect(adjustLenhei(100, 60, 'recumbent')).toBe(60);
  });

  it('interpolasi tabel BB/PB', () => {
    const t = who.wfl['2'];
    const a = lmsAtLength(t, 65.1)!;
    const b = lmsAtLength(t, 65.2)!;
    const mid = lmsAtLength(t, 65.15)!;
    expect(mid[1]).toBeCloseTo((a[1] + b[1]) / 2, 6);
    expect(lmsAtLength(t, 44.9)).toBeNull();
  });

  it('BB/PB memakai tabel panjang < 2 tahun dan dibatasi 45–110 cm', () => {
    const z = girl(180, { weightKg: 7.3, lengthCm: 65.7 });
    expect(z.wflh).not.toBeNull();
    expect(girl(180, { weightKg: 2, lengthCm: 44 }).wflh).toBeNull();
  });

  it('LiLA hanya mulai 91 hari; tidak ada z-score ≥ 60 bulan', () => {
    expect(girl(60, { muacCm: 11 }).acfa).toBeNull();
    expect(girl(120, { muacCm: 13 }).acfa).not.toBeNull();
    expect(girl(1830, { weightKg: 18 }).wfa).toBeNull();
  });

  it('deskripsi netral', () => {
    expect(describeZ(0).tone).toBe('ok');
    expect(describeZ(-2.5).tone).toBe('watch');
    expect(describeZ(3.2).tone).toBe('alert');
  });
});
