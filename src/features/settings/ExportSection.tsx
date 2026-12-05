import { useState } from 'react';
import { FileDown, FileJson, FileSpreadsheet, FileText } from 'lucide-react';
import { subMonths } from 'date-fns';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { SelectField, TextField } from '../../components/ui/Field';
import { useToast } from '../../components/ui/Toast';
import { db } from '../../db';
import { downloadBlob, prefersShare, stampForFile, textFile, toFile } from '../../lib/download';
import { SaveFileDialog } from '../../components/files/SaveFilePanel';
import { toISODate, todayISO } from '../../lib/dates';
import { loadWhoData } from '../growth/who/zscore';
import { growthCsv, type CsvStyle } from '../reports/csv';
import { exportJson } from '../reports/json';

async function getProfile() {
  const p = await db.profile.get('main');
  if (!p) throw new Error('Profil belum ada');
  return p;
}

async function whoOrNull() {
  try {
    return await loadWhoData();
  } catch {
    return null;
  }
}

export function ExportSection() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [csvStyle, setCsvStyle] = useState<CsvStyle>('standard');
  const [from, setFrom] = useState(toISODate(subMonths(new Date(), 1)));
  const [to, setTo] = useState(todayISO());

  const [ready, setReady] = useState<File | null>(null);

  /**
   * Membuat file lalu menyimpannya:
   * - iPhone/iPad (Web Share dengan file didukung): dialog dengan tombol "Simpan / Bagikan",
   *   karena share() harus dipanggil langsung dari klik dan unduhan Blob URL tidak andal di PWA iOS.
   * - Browser lain: unduhan biasa seperti sebelumnya.
   */
  async function run(label: string, make: () => Promise<File>) {
    setBusy(label);
    try {
      const file = await make();
      if (prefersShare(file)) setReady(file);
      else {
        downloadBlob(file, file.name);
        toast('File diekspor');
      }
    } catch (e) {
      toast(e instanceof Error && e.message === 'Profil belum ada' ? e.message : 'Ekspor gagal. Coba lagi.', 'error');
    } finally {
      setBusy(null);
    }
  }

  const stamp = stampForFile();
  return (
    <Card>
      <CardHeader title="Ekspor laporan" icon={<FileDown size={18} />} />
      <div className="space-y-4 text-sm">
        <div className="space-y-2">
          <h3 className="font-display text-[17px] font-semibold tracking-tight">Data pengukuran (CSV)</h3>
          <SelectField
            label="Format CSV"
            value={csvStyle}
            onChange={(v) => setCsvStyle(v as CsvStyle)}
            hint={csvStyle === 'standard' ? 'Pemisah koma, desimal titik — untuk Google Sheets, Numbers, dll.' : 'Pemisah titik koma, desimal koma — untuk Excel berbahasa Indonesia.'}
            options={[
              { value: 'standard', label: 'Standar' },
              { value: 'excel-id', label: 'Excel Indonesia' },
            ]}
          />
          <Button
            variant="secondary"
            icon={<FileSpreadsheet size={18} />}
            disabled={!!busy}
            onClick={() =>
              run('csv', async () => {
                const csv = growthCsv(await db.growth.toArray(), await getProfile(), await whoOrNull(), csvStyle);
                return textFile(csv, `jurnal-kaiara-pengukuran-${stamp}.csv`, 'text/csv');
              })
            }
          >
            Unduh CSV pengukuran
          </Button>
        </div>
        <div className="space-y-2">
          <h3 className="font-display text-[17px] font-semibold tracking-tight">Data terstruktur (JSON)</h3>
          <p className="text-xs text-muted">Semua catatan dalam satu file JSON (tanpa foto/video). Untuk cadangan lengkap gunakan backup ZIP.</p>
          <Button variant="secondary" icon={<FileJson size={18} />} disabled={!!busy} onClick={() => run('json', async () => textFile(await exportJson(), `jurnal-kaiara-data-${stamp}.json`, 'application/json'))}>
            Unduh JSON
          </Button>
        </div>
        <div className="space-y-2">
          <h3 className="font-display text-[17px] font-semibold tracking-tight">Laporan PDF</h3>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              icon={<FileText size={18} />}
              disabled={!!busy}
              onClick={() =>
                run('pdf-growth', async () => {
                  const { growthReportPdf } = await import('../reports/pdf');
                  return toFile(await growthReportPdf(await getProfile(), await db.growth.toArray(), await whoOrNull()), `laporan-pertumbuhan-${stamp}.pdf`, 'application/pdf');
                })
              }
            >
              {busy === 'pdf-growth' ? 'Membuat…' : 'Laporan pertumbuhan'}
            </Button>
            <Button
              variant="secondary"
              icon={<FileText size={18} />}
              disabled={!!busy}
              onClick={() =>
                run('pdf-health', async () => {
                  const { healthReportPdf } = await import('../reports/pdf');
                  return toFile(await healthReportPdf(await getProfile(), await db.health.toArray(), await db.vaccines.toArray()), `laporan-kesehatan-${stamp}.pdf`, 'application/pdf');
                })
              }
            >
              {busy === 'pdf-health' ? 'Membuat…' : 'Laporan kesehatan'}
            </Button>
          </div>
        </div>
        <div className="space-y-2">
          <h3 className="font-display text-[17px] font-semibold tracking-tight">Ringkasan perkembangan per periode (PDF)</h3>
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Dari" type="date" value={from} onChange={setFrom} />
            <TextField label="Sampai" type="date" value={to} onChange={setTo} />
          </div>
          <Button
            variant="secondary"
            icon={<FileText size={18} />}
            disabled={!!busy || !from || !to || from > to}
            onClick={() =>
              run('pdf-period', async () => {
                const { periodSummaryPdf } = await import('../reports/pdf');
                const media = await db.media.toArray();
                const blob = await periodSummaryPdf(await getProfile(), from, to, {
                  growth: await db.growth.toArray(),
                  meals: await db.meals.toArray(),
                  health: await db.health.toArray(),
                  vaccines: await db.vaccines.toArray(),
                  milestones: await db.milestones.toArray(),
                  documents: await db.documents.toArray(),
                  mediaKinds: new Map(media.map((m) => [m.id, m.kind])),
                });
                return toFile(blob, `ringkasan-${from}-sd-${to}.pdf`, 'application/pdf');
              })
            }
          >
            {busy === 'pdf-period' ? 'Membuat…' : 'Unduh ringkasan'}
          </Button>
          {from > to && <p className="text-xs font-semibold text-clay-600">Tanggal awal harus sebelum tanggal akhir.</p>}
        </div>
      </div>
      {ready && <SaveFileDialog file={ready} title="Simpan file ekspor" onClose={() => setReady(null)} />}
    </Card>
  );
}
