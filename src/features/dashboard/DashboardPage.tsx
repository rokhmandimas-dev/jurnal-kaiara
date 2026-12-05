import { IosInstallGuide } from '../../components/install/IosInstallGuide';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { HeartPulse, Ruler, Soup, Sparkles, Syringe, TrendingUp } from 'lucide-react';
import { Card, CardHeader } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { Badge } from '../../components/ui/Badge';
import { db } from '../../db';
import { useProfile } from '../../hooks/useProfile';
import { ageInDays, ageParts, DAYS_PER_MONTH, formatAgeShort, formatDate, todayISO } from '../../lib/dates';
import { fmtNum } from '../../lib/format';
import { milestoneCategoryLabel } from '../../lib/constants';
import { ProfileAvatar } from '../profile/ProfileAvatar';
import { GrowthChart } from '../growth/GrowthChart';
import { buildPoints, latestWith } from '../growth/logic';
import { useWhoData } from '../growth/useWhoData';
import { upcomingVaccines } from '../vaccination/logic';
import { DataSafetyBanner } from './DataSafetyBanner';
import { Botanical } from '../../components/ui/Botanical';
import { useNow } from '../../hooks/useNow';
import { SleepControlCard } from '../sleep/SleepControlCard';
import { useSleepData } from '../sleep/useSleepData';
import { StoolSummaryCard } from '../stool/StoolSummaryCard';
import { DiaperSummaryCard } from '../diaper/DiaperSummaryCard';

export default function DashboardPage() {
  const profile = useProfile();
  const growth = useLiveQuery(() => db.growth.toArray(), []);
  const vaccines = useLiveQuery(() => db.vaccines.toArray(), []);
  const health = useLiveQuery(() => db.health.orderBy('date').reverse().limit(2).toArray(), []);
  const milestones = useLiveQuery(() => db.milestones.where('achievedDate').above('').reverse().sortBy('achievedDate'), []);
  const meals = useLiveQuery(() => {
    const since = new Date();
    since.setDate(since.getDate() - 6);
    return db.meals.where('date').aboveOrEqual(since.toISOString().slice(0, 10)).toArray();
  }, []);
  const { who } = useWhoData();
  const now = useNow();
  const sleep = useSleepData(now);

  const wfaPoints = useMemo(() => (profile && growth ? buildPoints(growth, profile, who, 'wfa', true) : []), [profile, growth, who]);

  if (profile === undefined || growth === undefined) return <Spinner />;
  if (!profile) {
    return (
      <Card className="mt-6">
        <EmptyState title="Selamat datang di Jurnal Kaiara" description="Profil anak belum ada." action={<Link className="font-semibold text-forest-600" to="/profil">Buat profil</Link>} />
      </Card>
    );
  }

  const age = ageParts(profile.birthDate);
  const weight = latestWith(growth, 'weightKg');
  const length = latestWith(growth, 'lengthCm');
  const head = latestWith(growth, 'headCm');
  const muac = latestWith(growth, 'muacCm');
  const upcoming = vaccines ? upcomingVaccines(vaccines).slice(0, 2) : [];
  const ageM = ageInDays(profile.birthDate, todayISO()) / DAYS_PER_MONTH;
  const mealDays = new Set(meals?.map((m) => m.date)).size;
  const newFoods = new Set(meals?.flatMap((m) => m.ingredients.map((i) => i.name.toLowerCase())));
  const reactions = meals?.filter((m) => m.reaction).length ?? 0;

  return (
    <div className="space-y-4 pt-5">
      <Link to="/profil" className="card-forest relative block overflow-hidden p-6">
        <Botanical className="absolute -right-12 -top-8 h-44 w-44 text-gold-300 opacity-35" />
        <div aria-hidden className="absolute -bottom-16 -left-10 h-40 w-40 rounded-full bg-clay-400/20 blur-2xl" />
        <div className="relative flex items-center gap-4">
          <ProfileAvatar mediaId={profile.photoMediaId} name={profile.fullName} />
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-gold-300">Jurnal tumbuh kembang</p>
            <h1 className="display mt-1 line-clamp-3 text-[22px] leading-[1.15] text-on-strong">{profile.nickname || profile.fullName}</h1>
          </div>
        </div>
        <div className="relative mt-5 flex items-end justify-between gap-3 border-t border-white/15 pt-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-on-strong-muted">Usia</p>
            <p className="font-display text-xl font-semibold text-on-strong">
              {age.years > 0 && <>{age.years}<span className="text-sm text-on-strong-muted"> th </span></>}
              {age.months}<span className="text-sm text-on-strong-muted"> bln </span>
              {age.days}<span className="text-sm text-on-strong-muted"> hr</span>
            </p>
          </div>
          <div className="text-right">
            <span className="inline-flex rounded-full bg-gold-400 px-3 py-1 text-xs font-bold text-on-gold">Hari ke-{age.totalDays + 1}</span>
            <p className="mt-1.5 text-[11px] text-on-strong-muted">Lahir {formatDate(profile.birthDate, 'd MMMM yyyy')}</p>
          </div>
        </div>
      </Link>

      <IosInstallGuide variant="dashboard" />

      {sleep && <SleepControlCard compact sessions={sleep.sessions} now={now} target={sleep.target} />}

      <DataSafetyBanner />

      <Card>
        <CardHeader title="Pengukuran terakhir" icon={<Ruler size={18} />} to="/pertumbuhan" linkLabel="Detail" />
        {!weight && !length && !head && !muac ? (
          <EmptyState compact title="Belum ada pengukuran" description="Catat berat dan panjang badan di menu Pertumbuhan." />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Berat badan" value={weight?.weightKg} unit="kg" date={weight?.date} />
            <Stat label={length?.lengthMethod === 'standing' ? 'Tinggi badan' : 'Panjang badan'} value={length?.lengthCm} unit="cm" date={length?.date} digits={1} />
            <Stat label="Lingkar kepala" value={head?.headCm} unit="cm" date={head?.date} digits={1} />
            <Stat label="LILA" value={muac?.muacCm} unit="cm" date={muac?.date} digits={1} />
          </div>
        )}
      </Card>

      {wfaPoints.length > 0 && (
        <Card>
          <CardHeader title="Berat badan menurut umur" icon={<TrendingUp size={18} />} to="/pertumbuhan" linkLabel="Grafik" />
          <GrowthChart compact height={180} points={wfaPoints} indicator="wfa" who={who} sex={profile.sex} xDomain={[0, Math.max(6, Math.ceil(ageM + 1))]} />
          <p className="mt-1 text-[11px] text-muted">Area hijau: rentang −2 s.d. +2 SD standar WHO 2006. Bukan alat diagnosis.</p>
        </Card>
      )}

      <Card>
        <CardHeader title="Vaksinasi terdekat" icon={<Syringe size={18} />} to="/vaksinasi" />
        {upcoming.length === 0 ? (
          <EmptyState compact title="Tidak ada jadwal mendatang" description="Tambahkan jadwal vaksinasi sesuai arahan tenaga kesehatan." />
        ) : (
          <ul className="space-y-2">
            {upcoming.map((u) => {
              const days = differenceInCalendarDays(parseISO(u.date), new Date());
              return (
                <li key={u.record.id + u.kind} className="flex items-center justify-between rounded-2xl border border-cream-200 bg-tile px-3.5 py-2.5">
                  <div>
                    <p className="font-semibold">
                      {u.record.name}
                      {u.kind === 'scheduled' && u.record.dose ? ` · ${u.record.dose}` : ''}
                    </p>
                    <p className="text-xs text-muted">
                      {u.kind === 'nextDose' ? 'Dosis berikutnya · ' : ''}
                      {formatDate(u.date, 'EEEE, d MMM yyyy')}
                    </p>
                  </div>
                  <Badge className="bg-gold-400 text-on-gold">{days === 0 ? 'Hari ini' : `${days} hari lagi`}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="MPASI 7 hari terakhir" icon={<Soup size={18} />} to="/mpasi" />
        {!meals?.length ? (
          <EmptyState compact title="Belum ada catatan MPASI minggu ini" />
        ) : (
          <div className="grid grid-cols-3 gap-2 text-center">
            <MiniStat label="Catatan makan" value={meals.length} />
            <MiniStat label="Hari tercatat" value={mealDays} />
            <MiniStat label="Bahan berbeda" value={newFoods.size} />
            {reactions > 0 && <p className="col-span-3 rounded-2xl bg-danger-soft text-on-danger-soft px-3 py-2 text-left text-xs font-semibold">{reactions} catatan dengan reaksi teramati — lihat detail di MPASI.</p>}
          </div>
        )}
      </Card>

      <DiaperSummaryCard now={now} />

      <StoolSummaryCard />

      <Card>
        <CardHeader title="Catatan kesehatan terbaru" icon={<HeartPulse size={18} />} to="/kesehatan" />
        {!health?.length ? (
          <EmptyState compact title="Belum ada catatan kesehatan" />
        ) : (
          <ul className="space-y-2">
            {health.map((h) => (
              <li key={h.id} className="rounded-2xl border-l-4 border-clay-400 bg-tile px-3.5 py-2.5">
                <p className="text-xs text-muted">{formatDate(h.date)}{h.temperatureC !== undefined && ` · ${fmtNum(h.temperatureC, 1)} °C`}</p>
                <p className="line-clamp-2 text-sm font-semibold">{h.symptoms}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Milestone terbaru" icon={<Sparkles size={18} />} to="/milestone" />
        {!milestones?.length ? (
          <EmptyState compact title="Belum ada milestone tercatat" />
        ) : (
          <ul className="space-y-2">
            {milestones.slice(0, 3).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-2xl bg-tile px-3.5 py-2.5">
                <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-gold-400" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{m.title}</p>
                  <p className="text-xs text-muted">{milestoneCategoryLabel(m.category)}</p>
                </div>
                <span className="shrink-0 text-xs text-muted">{m.achievedDate && formatAgeShort(profile.birthDate, m.achievedDate)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value, unit, date, digits = 2 }: { label: string; value?: number; unit: string; date?: string; digits?: number }) {
  return (
    <div className="rounded-2xl border border-cream-200/70 bg-tile px-3.5 py-3">
      <p className="text-[11px] font-bold uppercase tracking-wider text-clay-600">{label}</p>
      {value === undefined ? (
        <p className="text-sm text-muted/80">Belum ada</p>
      ) : (
        <>
          <p className="mt-0.5 font-display text-2xl font-semibold leading-tight text-ink">
            {fmtNum(value, digits)} <span className="text-sm font-semibold text-muted">{unit}</span>
          </p>
          <p className="text-[11px] text-muted">{formatDate(date)}</p>
        </>
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl bg-forest-50 py-3">
      <p className="font-display text-2xl font-semibold text-forest-500">{value}</p>
      <p className="text-[11px] font-semibold text-muted">{label}</p>
    </div>
  );
}
