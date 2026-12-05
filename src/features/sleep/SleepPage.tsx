import { useMemo, useState } from 'react';
import { format, startOfDay } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { BarChart3, BedDouble, Pencil, Plus, Target, Trash2 } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button, IconButton } from '../../components/ui/Button';
import { Card, CardHeader } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Disclaimer } from '../../components/ui/Disclaimer';
import { EmptyState } from '../../components/ui/EmptyState';
import { DecimalField } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { Segmented } from '../../components/ui/Segmented';
import { Spinner } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { useToast } from '../../components/ui/Toast';
import { setSetting, SETTING_KEYS } from '../../db/settings';
import { useNow } from '../../hooks/useNow';
import { fmtNum, numToInput, parseDecimal } from '../../lib/format';
import type { SleepSession } from '../../types';
import {
  AASM_GROUPS,
  AASM_SOURCE,
  achievement,
  daySegments,
  fmtClock,
  fmtDuration,
  rollingStats,
  sessionDurationMs,
  sortSessions,
  wakeWindows,
  type SleepRecommendation,
  type TargetInfo,
} from './logic';
import { SleepCharts } from './SleepCharts';
import { SleepControlCard } from './SleepControlCard';
import { SleepForm } from './SleepForm';
import { deleteSleep } from './repo';
import { useSleepData } from './useSleepData';

type Tab = 'ringkasan' | 'riwayat';

export default function SleepPage() {
  const now = useNow();
  const data = useSleepData(now);
  const [tab, setTab] = useState<Tab>('ringkasan');
  const [editing, setEditing] = useState<SleepSession | 'new' | null>(null);
  const [targetOpen, setTargetOpen] = useState(false);

  if (!data) return <Spinner />;
  const { sessions, rec, target, settings } = data;

  return (
    <>
      <PageHeader
        title="Tidur"
        subtitle="Sleep tracker & wake window"
        back
        action={
          <Button size="sm" variant="secondary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>
            Catat
          </Button>
        }
      />
      <div className="space-y-4">
        <SleepControlCard sessions={sessions} now={now} target={target} />
        <Segmented<Tab> ariaLabel="Bagian tidur" value={tab} onChange={setTab} options={[{ value: 'ringkasan', label: 'Ringkasan' }, { value: 'riwayat', label: 'Riwayat' }]} />
        {tab === 'ringkasan' ? (
          <Summary sessions={sessions} now={now} target={target} rec={rec} onTarget={() => setTargetOpen(true)} />
        ) : (
          <History sessions={sessions} now={now} onEdit={setEditing} onAdd={() => setEditing('new')} />
        )}
      </div>
      {editing && <SleepForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {targetOpen && <TargetDialog rec={rec} useAge={settings.useAge} customHours={settings.customHours} target={target} onClose={() => setTargetOpen(false)} />}
    </>
  );
}

/* ───────────── Ringkasan ───────────── */

function Summary({
  sessions,
  now,
  target,
  rec,
  onTarget,
}: {
  sessions: SleepSession[];
  now: number;
  target: TargetInfo;
  rec: SleepRecommendation | null;
  onTarget: () => void;
}) {
  const r = rollingStats(sessions, now);
  const { percent, remainingMs } = achievement(r.totalMs, target.hours);
  const recMarks = rec ? { min: (rec.minHours / target.hours) * 100, max: (rec.maxHours / target.hours) * 100 } : null;
  const barMax = Math.max(100, recMarks?.max ?? 100, percent);
  const range = `${format(r.from, 'EEE HH.mm', { locale: localeId })} – ${format(r.to, 'EEE HH.mm', { locale: localeId })}`;

  return (
    <>
      <Card>
        <CardHeader
          title="24 jam terakhir"
          icon={<BedDouble size={18} />}
          action={
            <button type="button" onClick={onTarget} className="flex items-center gap-1 rounded-full px-2 py-1 text-[13px] font-semibold text-clay-600 hover:bg-clay-50">
              <Target size={15} /> Atur target
            </button>
          }
        />
        <p className="-mt-1 mb-3 text-xs text-muted">Rolling 24 jam: {range} (bukan per tanggal kalender).</p>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="font-display text-4xl font-semibold leading-none text-ink">{fmtDuration(r.totalMs)}</p>
            <p className="mt-1 text-sm text-muted">
              dari target <strong className="text-ink">{fmtNum(target.hours, 1)} jam</strong>
              {target.source === 'age' ? ' (titik tengah rekomendasi usia)' : target.source === 'custom' ? ' (target pribadi)' : ''}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-3xl font-semibold text-forest-500">{fmtNum(percent, 1)}%</p>
            <p className="text-xs text-muted">pencapaian</p>
          </div>
        </div>
        <div className="relative mt-4 h-3 rounded-full bg-tile-strong" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-label="Pencapaian target tidur">
          <div className="h-full rounded-full bg-forest-500 transition-all" style={{ width: `${Math.min(100, (percent / barMax) * 100)}%` }} />
          <span className="absolute -top-1 h-5 w-0.5 rounded bg-gold-600" style={{ left: `${(100 / barMax) * 100}%` }} title="Target" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-tile px-3 py-2">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-clay-600">Sisa menuju target</p>
            <p className="font-display text-lg font-semibold">{remainingMs > 0 ? fmtDuration(remainingMs) : 'Target tercapai'}</p>
          </div>
          <div className="rounded-2xl bg-tile px-3 py-2">
            <p className="text-[10.5px] font-bold uppercase tracking-wider text-clay-600">Rekomendasi usia</p>
            <p className="font-display text-lg font-semibold">{rec ? `${rec.minHours}–${rec.maxHours} jam` : 'Belum tersedia'}</p>
            <p className="text-[11px] text-muted">{rec ? `Kelompok ${rec.label}` : 'AASM mulai usia 4 bulan'}</p>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Statistik 24 jam" icon={<BarChart3 size={18} />} />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stat label="Jumlah sesi" value={String(r.sessionCount)} />
          <Stat label="Rata-rata sesi" value={fmtDuration(r.averageMs)} />
          <Stat label="Sesi terpanjang" value={fmtDuration(r.longestMs)} />
          <Stat label="Tidur siang" value={fmtDuration(r.siangMs)} />
          <Stat label="Tidur malam" value={fmtDuration(r.malamMs)} />
          <Stat label="Rata-rata wake window" value={fmtDuration(r.averageWakeMs)} />
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Durasi sesi yang memotong batas 24 jam hanya dihitung bagian di dalam rentang. Wake window lebih dari 12 jam tidak dirata-rata
          (kemungkinan ada tidur yang tidak tercatat).
        </p>
      </Card>

      <Card>
        <CardHeader title="Grafik" icon={<BarChart3 size={18} />} />
        <SleepCharts sessions={sessions} now={now} targetHours={target.hours} />
      </Card>

      <Disclaimer>
        Rekomendasi: <strong>{AASM_SOURCE}</strong> Durasi termasuk tidur siang. Persentase hanya pembanding terhadap target yang Anda pilih —
        bukan penilaian kesehatan atau diagnosis. Setiap anak berbeda; diskusikan pola tidur dengan dokter/bidan bila ada kekhawatiran.
      </Disclaimer>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-cream-200/70 bg-tile px-3 py-2.5">
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-clay-600">{label}</p>
      <p className="mt-0.5 font-display text-xl font-semibold">{value}</p>
    </div>
  );
}

/* ───────────── Riwayat ───────────── */

function History({
  sessions,
  now,
  onEdit,
  onAdd,
}: {
  sessions: SleepSession[];
  now: number;
  onEdit: (s: SleepSession) => void;
  onAdd: () => void;
}) {
  const toast = useToast();
  const [del, setDel] = useState<SleepSession | null>(null);
  const [limit, setLimit] = useState(14);

  const { days, wakeAfter } = useMemo(() => {
    const sorted = sortSessions(sessions).reverse();
    const map = new Map<number, SleepSession[]>();
    for (const s of sorted) {
      const k = startOfDay(new Date(s.startAt)).getTime();
      map.set(k, [...(map.get(k) ?? []), s]);
    }
    // Wake window setelah setiap sesi (jeda ke sesi berikutnya).
    const wins = wakeWindows(sessions, now);
    const wakeAfter = new Map<string, { ms: number; ongoing: boolean; suspect: boolean }>();
    for (const s of sessions) {
      if (!s.endAt) continue;
      const end = Date.parse(s.endAt);
      const w = wins.find((x) => x.start === end);
      if (w) wakeAfter.set(s.id, w);
    }
    return { days: [...map.entries()], wakeAfter };
  }, [sessions, now]);

  if (!sessions.length)
    return (
      <Card>
        <EmptyState
          icon={<BedDouble />}
          title="Belum ada catatan tidur"
          description="Tekan Mulai Tidur saat Kaiara tertidur dan Bangun saat terjaga. Catatan yang terlewat bisa ditambahkan manual."
          action={<Button variant="secondary" onClick={onAdd}>Tambah catatan manual</Button>}
        />
      </Card>
    );

  return (
    <>
      {days.slice(0, limit).map(([dayStart, list]) => (
        <section key={dayStart}>
          <h2 className="eyebrow mb-2">{format(dayStart, 'EEEE, d MMMM yyyy', { locale: localeId })}</h2>
          <DayTimeline sessions={sessions} dayStart={dayStart} now={now} />
          <ul className="mt-2 space-y-2">
            {list.map((s) => {
              const w = wakeAfter.get(s.id);
              return (
                <li key={s.id}>
                  <article className="card p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-[17px] font-semibold leading-snug">
                          {fmtClock(s.startAt)} – {s.endAt ? fmtClock(s.endAt) : 'sekarang'}
                          {s.endAt && format(new Date(s.endAt), 'yyyy-MM-dd') !== format(new Date(s.startAt), 'yyyy-MM-dd') && (
                            <span className="ml-1 text-xs font-sans font-semibold text-muted">(+1 hari)</span>
                          )}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm">
                          <Badge className={s.type === 'malam' ? 'bg-forest-50 text-forest-500' : 'bg-clay-50 text-clay-700'}>Tidur {s.type}</Badge>
                          <span className="font-semibold">{fmtDuration(sessionDurationMs(s, now))}</span>
                          {!s.endAt && <Badge className="bg-gold-400 text-on-gold">Sedang berjalan</Badge>}
                        </div>
                        {s.notes && <p className="mt-1.5 whitespace-pre-wrap text-sm text-ink/80">{s.notes}</p>}
                      </div>
                      <div className="flex shrink-0">
                        <IconButton label="Edit" onClick={() => onEdit(s)}>
                          <Pencil size={17} />
                        </IconButton>
                        <IconButton label="Hapus" onClick={() => setDel(s)}>
                          <Trash2 size={17} />
                        </IconButton>
                      </div>
                    </div>
                  </article>
                  {w && (
                    <p className="mt-1.5 pl-4 text-xs text-muted">
                      ↓ Wake window <strong className="text-ink">{fmtDuration(w.ms)}</strong>
                      {w.ongoing ? ' (sedang berjalan)' : ''}
                      {w.suspect ? ' · mungkin ada tidur yang tidak tercatat' : ''}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {days.length > limit && (
        <Button variant="secondary" className="w-full" onClick={() => setLimit((l) => l + 14)}>
          Tampilkan hari sebelumnya
        </Button>
      )}
      <ConfirmDialog
        open={!!del}
        title="Hapus sesi tidur?"
        message={del ? `Sesi ${fmtClock(del.startAt)}–${del.endAt ? fmtClock(del.endAt) : 'sekarang'} akan dihapus permanen.` : ''}
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await deleteSleep(del.id);
          setDel(null);
          toast('Sesi tidur dihapus');
        }}
      />
    </>
  );
}

/** Garis waktu 24 jam satu hari (00.00–24.00); sesi yang melewati tengah malam terpotong di batas hari. */
function DayTimeline({ sessions, dayStart, now }: { sessions: SleepSession[]; dayStart: number; now: number }) {
  const segs = daySegments(sessions, dayStart, now);
  return (
    <div aria-hidden>
      <div className="relative h-5 overflow-hidden rounded-full bg-tile-strong">
        {segs.map((g, i) => (
          <span
            key={i}
            className={`absolute inset-y-0 ${g.type === 'malam' ? 'bg-forest-500' : 'bg-clay-400'} ${g.active ? 'animate-pulse' : ''}`}
            style={{ left: `${g.left}%`, width: `${Math.max(g.width, 0.6)}%` }}
          />
        ))}
      </div>
      <div className="mt-0.5 flex justify-between text-[10px] text-muted">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
    </div>
  );
}

/* ───────────── Target ───────────── */

function TargetDialog({
  rec,
  useAge,
  customHours,
  target,
  onClose,
}: {
  rec: SleepRecommendation | null;
  useAge: boolean;
  customHours?: number;
  target: TargetInfo;
  onClose: () => void;
}) {
  const toast = useToast();
  const [age, setAge] = useState(useAge);
  const [hours, setHours] = useState(numToInput(customHours ?? target.hours));
  const [error, setError] = useState<string>();

  async function save() {
    const h = parseDecimal(hours);
    if (!age && (h === undefined || h < 4 || h > 20)) {
      setError('Target harus antara 4 dan 20 jam');
      return;
    }
    await setSetting(SETTING_KEYS.sleepUseAgeRecommendation, age);
    if (h !== undefined && h >= 4 && h <= 20) await setSetting(SETTING_KEYS.sleepTargetHours, h);
    toast('Target tidur disimpan');
    onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Target tidur"
      footer={
        <>
          <Button variant="secondary" className="flex-1" onClick={onClose}>
            Batal
          </Button>
          <Button className="flex-1" onClick={save}>
            Simpan
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-2xl bg-tile p-3">
          <p className="eyebrow">Rekomendasi saat ini</p>
          {rec ? (
            <p className="mt-1">
              Usia <strong>{rec.label}</strong>: <strong>{rec.minHours}–{rec.maxHours} jam</strong> per 24 jam (titik tengah{' '}
              {fmtNum((rec.minHours + rec.maxHours) / 2, 1)} jam).
            </p>
          ) : (
            <p className="mt-1">AASM belum memberikan rekomendasi untuk usia di bawah 4 bulan. Gunakan target pribadi.</p>
          )}
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={age} onChange={(e) => setAge(e.target.checked)} />
          <span>
            <strong>Ikuti rekomendasi usia otomatis</strong>
            <span className="block text-xs text-muted">Target = titik tengah rentang AASM dan berganti sendiri saat Kaiara masuk kelompok usia berikutnya.</span>
          </span>
        </label>
        {!age && (
          <DecimalField label="Target pribadi" unit="jam" value={hours} onChange={(v) => (setHours(v), setError(undefined))} error={error} placeholder="mis. 14" />
        )}
        <details className="text-xs text-muted">
          <summary className="cursor-pointer font-semibold text-clay-600">Semua kelompok usia AASM</summary>
          <ul className="mt-2 space-y-1">
            {AASM_GROUPS.map((g) => (
              <li key={g.label} className={rec?.label === g.label ? 'font-bold text-ink' : ''}>
                {g.label}: {g.minHours}–{g.maxHours} jam{rec?.label === g.label ? ' (berlaku sekarang)' : ''}
              </li>
            ))}
          </ul>
        </details>
        <p className="text-xs text-muted">Target adalah acuan pribadi, bukan kewajiban medis. Sumber: {AASM_SOURCE}</p>
      </div>
    </Modal>
  );
}
