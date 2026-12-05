/**
 * Laporan PDF dibuat sepenuhnya di perangkat (jsPDF), tanpa server.
 * Modul jsPDF dimuat hanya saat dibutuhkan.
 */
import type { jsPDF as JsPDF } from 'jspdf';
import type {
  ChildProfile,
  DocumentationItem,
  GrowthMeasurement,
  HealthEntry,
  MealEntry,
  Milestone,
  VaccineRecord,
} from '../../types';
import { ageInDays, DAYS_PER_MONTH, formatAgeShort, formatDate, formatDateTime } from '../../lib/dates';
import { fmtNum } from '../../lib/format';
import { foodCategoryLabel, milestoneCategoryLabel, VACCINE_STATUSES } from '../../lib/constants';
import { computeZScores, curvePoints, type Indicator, type WhoData } from '../growth/who/zscore';
import { effectiveStatus } from '../vaccination/logic';
import { ingredientHistory } from '../mpasi/logic';

// Warna mengikuti design system: Deep Forest, muted, Terracotta (clay-500).
const INK: [number, number, number] = [15, 61, 58];
const MUTED: [number, number, number] = [85, 102, 95];
const ROSE: [number, number, number] = [180, 80, 59];
const MARGIN = 14;

/** Font standar PDF hanya mendukung Latin-1: ganti karakter lain. */
export function pdfText(s: string | undefined | null): string {
  if (!s) return '';
  return s
    .replace(/[−–—]/g, '-')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, '...')
    .replace(/≈/g, '~')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, '');
}

async function load() {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  doc.setProperties({ title: 'Jurnal Kaiara', creator: 'Jurnal Kaiara (lokal)' });
  return { doc, autoTable };
}

type AutoTable = Awaited<ReturnType<typeof load>>['autoTable'];

function header(doc: JsPDF, title: string, profile: ChildProfile, subtitle?: string): number {
  doc.setFillColor(242, 230, 214);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(...ROSE);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('JURNAL KAIARA', MARGIN, 11);
  doc.setTextColor(...INK);
  doc.setFontSize(16);
  doc.text(pdfText(title), MARGIN, 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...MUTED);
  const sex = profile.sex === 'female' ? 'Perempuan' : 'Laki-laki';
  doc.text(pdfText(`${profile.fullName} · ${sex} · lahir ${formatDate(profile.birthDate, 'd MMMM yyyy')}${profile.birthTime ? ` pukul ${profile.birthTime.replace(':', '.')}` : ''}`), MARGIN, 25);
  doc.text(pdfText(subtitle ?? `Dibuat ${formatDateTime(new Date().toISOString())}`), MARGIN, 30);
  doc.setTextColor(...INK);
  return 42;
}

function footer(doc: JsPDF) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text(pdfText('Dibuat oleh aplikasi Jurnal Kaiara dari data lokal orang tua. Bukan dokumen medis resmi dan bukan alat diagnosis.'), MARGIN, 290);
    doc.text(`${i}/${n}`, 196, 290, { align: 'right' });
  }
}

function sectionTitle(doc: JsPDF, y: number, text: string): number {
  if (y > 265) {
    doc.addPage();
    y = 20;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...INK);
  doc.text(pdfText(text), MARGIN, y);
  doc.setFont('helvetica', 'normal');
  return y + 4;
}

function paragraph(doc: JsPDF, y: number, text: string, size = 9, color = MUTED): number {
  doc.setFontSize(size);
  doc.setTextColor(...color);
  const lines = doc.splitTextToSize(pdfText(text), 182);
  if (y + lines.length * 4 > 280) {
    doc.addPage();
    y = 20;
  }
  doc.text(lines, MARGIN, y);
  doc.setTextColor(...INK);
  return y + lines.length * 4 + 2;
}

function table(doc: JsPDF, autoTable: AutoTable, y: number, head: string[], body: (string | number)[][]): number {
  autoTable(doc, {
    startY: y,
    head: [head.map(pdfText)],
    body: body.map((r) => r.map((c) => pdfText(String(c)))),
    margin: { left: MARGIN, right: MARGIN },
    styles: { fontSize: 8, cellPadding: 1.6, textColor: INK, lineColor: [232, 214, 190], lineWidth: 0.1 },
    headStyles: { fillColor: [233, 240, 238], textColor: INK, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [251, 247, 240] },
  });
  return ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
}

const z2 = (v: number | null | undefined) => (v === null || v === undefined ? '-' : fmtNum(v, 2).replace('−', '-'));
const n = (v: number | undefined, d = 2) => (v === undefined ? '-' : fmtNum(v, d));

/** Grafik vektor sederhana: kurva WHO (median, ±2, ±3 SD) + titik pengukuran. */
function drawChart(
  doc: JsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  unit: string,
  points: { x: number; y: number }[],
  who: WhoData | null,
  indicator: Indicator,
  sex: ChildProfile['sex'],
  xMax: number,
) {
  const curves = who ? curvePoints(who, indicator, sex, { from: 0, to: xMax }) : [];
  const ys = [...points.map((p) => p.y), ...curves.flatMap((c) => [c['sd-3'], c.sd3])];
  if (!ys.length) return;
  const yMin = Math.floor(Math.min(...ys));
  const yMax = Math.ceil(Math.max(...ys));
  const px = (v: number) => x + (v / xMax) * w;
  const py = (v: number) => y + h - ((v - yMin) / (yMax - yMin || 1)) * h;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...INK);
  doc.text(pdfText(title), x, y - 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.setDrawColor(216, 190, 155);
  doc.setLineWidth(0.2);
  const yStep = Math.max(1, Math.ceil((yMax - yMin) / 5));
  for (let v = yMin; v <= yMax; v += yStep) {
    doc.line(x, py(v), x + w, py(v));
    doc.text(`${v}`, x - 1.5, py(v) + 1, { align: 'right' });
  }
  const xStep = xMax <= 12 ? 1 : xMax <= 24 ? 3 : 6;
  for (let v = 0; v <= xMax; v += xStep) doc.text(`${v}`, px(v), y + h + 3.5, { align: 'center' });
  doc.text(pdfText(`Usia (bulan) · ${unit}`), x + w, y + h + 7, { align: 'right' });

  const line = (pts: { x: number; y: number }[], rgb: [number, number, number], width: number, dash?: number[]) => {
    doc.setDrawColor(...rgb);
    doc.setLineWidth(width);
    doc.setLineDashPattern(dash ?? [], 0);
    for (let i = 1; i < pts.length; i++) doc.line(px(pts[i - 1].x), py(pts[i - 1].y), px(pts[i].x), py(pts[i].y));
    doc.setLineDashPattern([], 0);
  };
  const keys = [
    { k: 'sd3', c: [188, 156, 114], wd: 0.25, d: [0.6, 1] },
    { k: 'sd2', c: [142, 114, 80], wd: 0.3, d: [1.5, 1] },
    { k: 'sd0', c: [63, 111, 105], wd: 0.5 },
    { k: 'sd-2', c: [142, 114, 80], wd: 0.3, d: [1.5, 1] },
    { k: 'sd-3', c: [188, 156, 114], wd: 0.25, d: [0.6, 1] },
  ] as const;
  for (const s of keys) {
    const pts = curves.map((c) => ({ x: c.x, y: c[s.k] }));
    line(pts, s.c as unknown as [number, number, number], s.wd, 'd' in s ? [...s.d] : undefined);
    const last = pts[pts.length - 1];
    if (last) doc.text(s.k === 'sd0' ? 'Median' : `${s.k.startsWith('sd-') ? '' : '+'}${s.k.replace('sd', '')} SD`, px(last.x) + 1, py(last.y) + 1);
  }
  line(points, ROSE, 0.6);
  doc.setFillColor(...ROSE);
  for (const p of points) doc.circle(px(p.x), py(p.y), 0.9, 'F');
  doc.setTextColor(...INK);
}

export async function growthReportPdf(profile: ChildProfile, items: GrowthMeasurement[], who: WhoData | null): Promise<Blob> {
  const { doc, autoTable } = await load();
  let y = header(doc, 'Laporan Pertumbuhan', profile);
  const sorted = [...items].sort((a, b) => a.date.localeCompare(b.date));
  y = paragraph(
    doc,
    y,
    `Data lahir: berat ${profile.birthWeightKg !== undefined ? `${n(profile.birthWeightKg)} kg` : '-'}, panjang ${
      profile.birthLengthCm !== undefined ? `${n(profile.birthLengthCm, 1)} cm` : '-'
    }, lingkar kepala ${profile.birthHeadCm !== undefined ? `${n(profile.birthHeadCm, 1)} cm` : '-'}. Jumlah pengukuran: ${sorted.length}.`,
    9.5,
    INK,
  );
  y = sectionTitle(doc, y + 2, 'Riwayat pengukuran');
  const body = sorted.map((m) => {
    const days = ageInDays(profile.birthDate, m.date);
    const z = who
      ? computeZScores(who, { sex: profile.sex, ageDays: days, weightKg: m.weightKg, lengthCm: m.lengthCm, lengthMethod: m.lengthMethod, headCm: m.headCm, muacCm: m.muacCm })
      : null;
    return [
      formatDate(m.date, 'dd/MM/yyyy'),
      formatAgeShort(profile.birthDate, m.date),
      n(m.weightKg),
      m.lengthCm === undefined ? '-' : `${n(m.lengthCm, 1)}${m.lengthMethod === 'standing' ? ' (B)' : ''}`,
      n(m.headCm, 1),
      n(m.muacCm, 1),
      z2(z?.wfa),
      z2(z?.lhfa),
      z2(z?.wflh),
      z2(z?.hcfa),
      z2(z?.acfa),
    ];
  });
  y = table(doc, autoTable, y, ['Tanggal', 'Usia', 'BB (kg)', 'PB/TB (cm)', 'LK (cm)', 'LILA (cm)', 'z BB/U', 'z PB/U', 'z BB/PB', 'z LK/U', 'z LiLA/U'], body.length ? body : [['Belum ada data', '', '', '', '', '', '', '', '', '', '']]);
  y = paragraph(doc, y - 4, '(B) = diukur berdiri. Z-score dihitung dengan WHO Child Growth Standards 2006.', 7.5);

  const maxDays = Math.max(30, ...sorted.map((m) => ageInDays(profile.birthDate, m.date)));
  const xMax = Math.min(60, Math.max(6, Math.ceil(maxDays / DAYS_PER_MONTH) + 1));
  const charts: { ind: Indicator; title: string; unit: string; get: (m: GrowthMeasurement) => number | undefined; birth?: number }[] = [
    { ind: 'wfa', title: 'Berat badan menurut umur', unit: 'kg', get: (m) => m.weightKg, birth: profile.birthWeightKg },
    { ind: 'lhfa', title: 'Panjang/tinggi badan menurut umur', unit: 'cm', get: (m) => m.lengthCm, birth: profile.birthLengthCm },
    { ind: 'hcfa', title: 'Lingkar kepala menurut umur', unit: 'cm', get: (m) => m.headCm, birth: profile.birthHeadCm },
  ];
  const drawable = charts
    .map((c) => {
      const pts = sorted
        .filter((m) => c.get(m) !== undefined)
        .map((m) => ({ x: ageInDays(profile.birthDate, m.date) / DAYS_PER_MONTH, y: c.get(m)! }));
      if (c.birth !== undefined && !sorted.some((m) => m.date === profile.birthDate)) pts.unshift({ x: 0, y: c.birth });
      return { ...c, pts };
    })
    .filter((c) => c.pts.length > 0);
  if (drawable.length) {
    doc.addPage();
    y = sectionTitle(doc, 20, 'Grafik pertumbuhan');
    y += 8;
    for (const c of drawable) {
      if (y + 70 > 280) {
        doc.addPage();
        y = 24;
      }
      drawChart(doc, MARGIN + 8, y, 160, 58, c.title, c.unit, c.pts, who, c.ind, profile.sex, xMax);
      y += 78;
    }
    y = paragraph(doc, y - 6, 'Titik & garis merah: pengukuran anak. Garis abu-abu: median, +/-2 SD, dan +/-3 SD standar WHO.', 7.5);
  }
  y = paragraph(
    doc,
    y + 2,
    `Sumber standar: WHO Child Growth Standards (2006), tabel LMS dari paket R resmi WHO "anthro"${who ? ` v${who.meta.rPackageVersion} (commit ${who.meta.commit.slice(0, 7)})` : ''}. ` +
      'Z-score hanya informasi pembanding, bukan diagnosis. Konsultasikan hasil kepada tenaga kesehatan.',
    8,
  );
  footer(doc);
  return doc.output('blob');
}

export async function healthReportPdf(profile: ChildProfile, health: HealthEntry[], vaccines: VaccineRecord[]): Promise<Blob> {
  const { doc, autoTable } = await load();
  let y = header(doc, 'Laporan Kesehatan & Vaksinasi', profile);
  y = sectionTitle(doc, y, 'Riwayat kesehatan');
  const hBody = [...health]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((h) => [
      `${formatDate(h.date, 'dd/MM/yyyy')}${h.time ? ` ${h.time}` : ''}`,
      h.symptoms,
      h.temperatureC === undefined ? '-' : `${n(h.temperatureC, 1)} °C`,
      h.medications.map((m) => [m.name, m.dose, m.time].filter(Boolean).join(' · ')).join('\n') || '-',
      [h.provider, h.consultation].filter(Boolean).join(': ') || '-',
      h.notes ?? '',
    ]);
  y = table(doc, autoTable, y, ['Tanggal', 'Keluhan/gejala', 'Suhu', 'Obat/suplemen (dosis sesuai catatan)', 'Konsultasi', 'Catatan'], hBody.length ? hBody : [['Belum ada catatan', '', '', '', '', '']]);
  y = sectionTitle(doc, y, 'Vaksinasi');
  const vBody = [...vaccines]
    .sort((a, b) => (a.givenDate ?? a.scheduledDate ?? '9').localeCompare(b.givenDate ?? b.scheduledDate ?? '9'))
    .map((v) => [
      v.name,
      v.dose ?? '-',
      VACCINE_STATUSES.find((s) => s.value === effectiveStatus(v))?.label ?? v.status,
      v.scheduledDate ? formatDate(v.scheduledDate, 'dd/MM/yyyy') : '-',
      v.givenDate ? formatDate(v.givenDate, 'dd/MM/yyyy') : '-',
      [v.place, v.provider].filter(Boolean).join(' · ') || '-',
      v.reaction ?? '-',
      v.nextDoseDate ? formatDate(v.nextDoseDate, 'dd/MM/yyyy') : '-',
    ]);
  y = table(doc, autoTable, y, ['Vaksin', 'Dosis', 'Status', 'Jadwal', 'Diberikan', 'Tempat/Nakes', 'Reaksi', 'Dosis berikut'], vBody.length ? vBody : [['Belum ada data', '', '', '', '', '', '', '']]);
  paragraph(doc, y, 'Laporan ini berisi catatan orang tua dan tidak menggantikan rekam medis atau buku KIA resmi.', 8);
  footer(doc);
  return doc.output('blob');
}

export interface PeriodData {
  growth: GrowthMeasurement[];
  meals: MealEntry[];
  health: HealthEntry[];
  vaccines: VaccineRecord[];
  milestones: Milestone[];
  documents: DocumentationItem[];
  mediaKinds: Map<string, 'image' | 'video'>;
}

export async function periodSummaryPdf(profile: ChildProfile, from: string, to: string, d: PeriodData): Promise<Blob> {
  const { doc, autoTable } = await load();
  const inRange = (date?: string) => !!date && date >= from && date <= to;
  let y = header(doc, 'Ringkasan Perkembangan', profile, `Periode ${formatDate(from, 'd MMMM yyyy')} - ${formatDate(to, 'd MMMM yyyy')} · dibuat ${formatDateTime(new Date().toISOString())}`);
  y = paragraph(doc, y, `Usia pada akhir periode: ${formatAgeShort(profile.birthDate, to)}.`, 9.5, INK);

  // Pertumbuhan
  y = sectionTitle(doc, y + 2, 'Pertumbuhan');
  const g = d.growth.filter((m) => inRange(m.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!g.length) y = paragraph(doc, y + 2, 'Tidak ada pengukuran pada periode ini.');
  else {
    const first = g[0];
    const last = g[g.length - 1];
    const diff = (k: 'weightKg' | 'lengthCm' | 'headCm' | 'muacCm', u: string) =>
      first[k] !== undefined && last[k] !== undefined && first !== last ? `${(last[k]! - first[k]! >= 0 ? '+' : '') + fmtNum(last[k]! - first[k]!, 2)} ${u}` : '-';
    y = table(doc, autoTable, y, ['Ukuran', `Awal (${formatDate(first.date, 'dd/MM')})`, `Akhir (${formatDate(last.date, 'dd/MM')})`, 'Perubahan'], [
      ['Berat badan', n(first.weightKg), n(last.weightKg), diff('weightKg', 'kg')],
      ['Panjang/tinggi', n(first.lengthCm, 1), n(last.lengthCm, 1), diff('lengthCm', 'cm')],
      ['Lingkar kepala', n(first.headCm, 1), n(last.headCm, 1), diff('headCm', 'cm')],
      ['LILA', n(first.muacCm, 1), n(last.muacCm, 1), diff('muacCm', 'cm')],
    ]);
    y = paragraph(doc, y - 5, `${g.length} pengukuran pada periode ini.`, 8);
  }

  // MPASI
  y = sectionTitle(doc, y + 2, 'MPASI');
  const meals = d.meals.filter((m) => inRange(m.date));
  if (!meals.length) y = paragraph(doc, y + 2, 'Tidak ada catatan MPASI pada periode ini.');
  else {
    const hist = ingredientHistory(d.meals).filter((h) => inRange(h.firstDate));
    const reactions = meals.filter((m) => m.reaction);
    y = paragraph(doc, y + 2, `${meals.length} catatan makan pada ${new Set(meals.map((m) => m.date)).size} hari. ${hist.length} bahan pertama kali dicoba. ${reactions.length} catatan dengan reaksi teramati.`, 9, INK);
    if (hist.length) y = table(doc, autoTable, y, ['Bahan baru', 'Kategori', 'Pertama dicoba'], hist.map((h) => [h.name, foodCategoryLabel(h.category), formatDate(h.firstDate, 'dd/MM/yyyy')]));
    if (reactions.length) y = table(doc, autoTable, y, ['Tanggal', 'Menu', 'Reaksi teramati'], reactions.map((m) => [formatDate(m.date, 'dd/MM/yyyy'), m.menu, m.reaction ?? '']));
  }

  // Kesehatan
  y = sectionTitle(doc, y + 2, 'Kesehatan');
  const h = d.health.filter((x) => inRange(x.date)).sort((a, b) => a.date.localeCompare(b.date));
  y = h.length
    ? table(doc, autoTable, y, ['Tanggal', 'Keluhan', 'Suhu', 'Obat'], h.map((x) => [formatDate(x.date, 'dd/MM/yyyy'), x.symptoms, x.temperatureC === undefined ? '-' : `${n(x.temperatureC, 1)} °C`, x.medications.map((m) => m.name).join(', ') || '-']))
    : paragraph(doc, y + 2, 'Tidak ada catatan kesehatan pada periode ini.');

  // Vaksinasi
  y = sectionTitle(doc, y + 2, 'Vaksinasi');
  const vGiven = d.vaccines.filter((v) => v.status === 'sudah' && inRange(v.givenDate));
  const vSched = d.vaccines.filter((v) => v.status !== 'sudah' && inRange(v.scheduledDate));
  const vRows = [
    ...vGiven.map((v) => [v.name, v.dose ?? '-', 'Diberikan', formatDate(v.givenDate, 'dd/MM/yyyy')]),
    ...vSched.map((v) => [v.name, v.dose ?? '-', VACCINE_STATUSES.find((s) => s.value === effectiveStatus(v))?.label ?? '', formatDate(v.scheduledDate, 'dd/MM/yyyy')]),
  ];
  y = vRows.length ? table(doc, autoTable, y, ['Vaksin', 'Dosis', 'Status', 'Tanggal'], vRows) : paragraph(doc, y + 2, 'Tidak ada vaksinasi pada periode ini.');

  // Milestone
  y = sectionTitle(doc, y + 2, 'Milestone');
  const ms = d.milestones.filter((m) => inRange(m.achievedDate)).sort((a, b) => a.achievedDate!.localeCompare(b.achievedDate!));
  y = ms.length
    ? table(doc, autoTable, y, ['Tanggal', 'Kategori', 'Aktivitas', 'Catatan'], ms.map((m) => [formatDate(m.achievedDate, 'dd/MM/yyyy'), milestoneCategoryLabel(m.category), m.title, m.notes ?? '']))
    : paragraph(doc, y + 2, 'Tidak ada milestone tercatat pada periode ini.');

  // Dokumentasi
  y = sectionTitle(doc, y + 2, 'Dokumentasi');
  const docs = d.documents.filter((x) => inRange(x.date));
  const videos = docs.filter((x) => d.mediaKinds.get(x.mediaId) === 'video').length;
  y = paragraph(doc, y + 2, docs.length ? `${docs.length - videos} foto dan ${videos} video didokumentasikan.` : 'Tidak ada dokumentasi pada periode ini.', 9, INK);

  paragraph(doc, y + 4, 'Ringkasan ini disusun otomatis dari catatan orang tua dan bukan penilaian medis atau perkembangan.', 8);
  footer(doc);
  return doc.output('blob');
}
