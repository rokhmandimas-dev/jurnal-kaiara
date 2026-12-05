#!/usr/bin/env node
/**
 * Mengonversi tabel LMS resmi WHO Child Growth Standards (2006) dari paket R
 * resmi WHO "anthro" (https://github.com/WorldHealthOrganization/anthro,
 * folder data-raw/growthstandards) menjadi JSON ringkas untuk aplikasi.
 *
 * Pemakaian:
 *   git clone --depth 1 https://github.com/WorldHealthOrganization/anthro /tmp/anthro
 *   node scripts/generate-who-data.mjs /tmp/anthro
 *
 * Data TIDAK diubah: nilai L, M, S disalin apa adanya dari file .txt WHO.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = process.argv[2];
if (!repo) {
  console.error('Usage: node scripts/generate-who-data.mjs <path-to-anthro-clone>');
  process.exit(1);
}
const dir = join(repo, 'data-raw', 'growthstandards');
let commit = 'unknown';
try {
  commit = execSync('git rev-parse HEAD', { cwd: repo }).toString().trim();
} catch {}
const desc = readFileSync(join(repo, 'DESCRIPTION'), 'utf8');
const pkgVersion = (desc.match(/^Version:\s*(.+)$/m) || [])[1] ?? 'unknown';

function parse(file) {
  const lines = readFileSync(join(dir, file), 'utf8').trim().split(/\r?\n/);
  const header = lines[0].split('\t');
  return lines.slice(1).map((ln) => {
    const cols = ln.split('\t');
    const o = {};
    header.forEach((h, i) => (o[h] = cols[i]));
    return o;
  });
}

/** Tabel berbasis usia (hari) -> { start, rows: [[L,M,S], ...] } per jenis kelamin */
function byAge(file) {
  const rows = parse(file);
  const out = {};
  for (const sex of ['1', '2']) {
    const r = rows.filter((x) => x.sex === sex).sort((a, b) => +a.age - +b.age);
    const start = +r[0].age;
    r.forEach((x, i) => {
      if (+x.age !== start + i) throw new Error(`${file}: gap at age ${x.age}`);
    });
    out[sex] = { start, rows: r.map((x) => [+x.l, +x.m, +x.s]) };
  }
  return out;
}

/** Tabel berbasis panjang/tinggi (langkah 0,1 cm) */
function byLength(file, key) {
  const rows = parse(file);
  const out = {};
  for (const sex of ['1', '2']) {
    const r = rows.filter((x) => x.sex === sex).sort((a, b) => +a[key] - +b[key]);
    const start = Math.round(+r[0][key] * 10);
    r.forEach((x, i) => {
      if (Math.round(+x[key] * 10) !== start + i) throw new Error(`${file}: gap at ${x[key]}`);
    });
    out[sex] = { start10: start, rows: r.map((x) => [+x.l, +x.m, +x.s]) };
  }
  return out;
}

const data = {
  meta: {
    standard: 'WHO Child Growth Standards (2006), 0–5 tahun',
    source: 'https://github.com/WorldHealthOrganization/anthro (data-raw/growthstandards)',
    rPackageVersion: pkgVersion,
    commit,
    generatedAt: new Date().toISOString().slice(0, 10),
    sexCodes: { '1': 'laki-laki', '2': 'perempuan' },
  },
  wfa: byAge('weianthro.txt'),
  lhfa: byAge('lenanthro.txt'),
  hcfa: byAge('hcanthro.txt'),
  acfa: byAge('acanthro.txt'),
  wfl: byLength('wflanthro.txt', 'length'),
  wfh: byLength('wfhanthro.txt', 'height'),
};

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'src', 'features', 'growth', 'who');
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'who-lms.json'), JSON.stringify(data));
console.log('WHO LMS data written:', join(outDir, 'who-lms.json'), 'commit', commit);
