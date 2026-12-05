import { describe, expect, it } from 'vitest';
import { validateGrowth, validateProfile, validateVaccine, validateMediaMeta } from '../../src/lib/validation';

const base = { id: 'abc', createdAt: '2026-07-01T00:00:00Z', updatedAt: '2026-07-01T00:00:00Z' };

describe('validasi', () => {
  it('profil awal valid', () => {
    const r = validateProfile({ fullName: 'KAIARA AGSAINALA HUMAIRA', sex: 'female', birthDate: '2026-06-03', birthTime: '06:27', birthWeightKg: 2.9 });
    expect(r.ok).toBe(true);
  });
  it('pengukuran wajib minimal satu nilai dan tidak sebelum lahir', () => {
    expect(validateGrowth({ ...base, date: '2026-07-01', lengthMethod: 'recumbent' }).ok).toBe(false);
    expect(validateGrowth({ ...base, date: '2026-05-01', weightKg: 3 }, '2026-06-03').ok).toBe(false);
    expect(validateGrowth({ ...base, date: '2026-07-01', weightKg: 3.9 }, '2026-06-03').ok).toBe(true);
  });
  it('menolak angka di luar batas wajar', () => {
    const r = validateGrowth({ ...base, date: '2026-07-01', weightKg: 300 });
    expect(r.ok).toBe(false);
  });
  it('vaksin sudah diberikan wajib tanggal', () => {
    expect(validateVaccine({ ...base, name: 'BCG', status: 'sudah' }).ok).toBe(false);
    expect(validateVaccine({ ...base, name: 'BCG', status: 'sudah', givenDate: '2026-07-01' }).ok).toBe(true);
  });
  it('menolak ID berbahaya dan MIME aneh', () => {
    expect(validateGrowth({ ...base, id: '../etc', date: '2026-07-01', weightKg: 3 }).ok).toBe(false);
    expect(validateMediaMeta({ id: 'x1', kind: 'image', mime: 'text/html', name: 'a', size: 1 }).ok).toBe(false);
  });
});
