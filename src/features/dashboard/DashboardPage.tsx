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

  const wfaPoints = useMemo(() => (profile && growth ? buildPoints(growth, profile, who, 'wfa', true) : []), [profile, growth, who]);

  if (profile === undefined || growth === undefined) return <Spinner />;
  if (!profile) {
    return (
      <Card className="mt-6">
        <EmptyState title="Selamat datang di Jurnal Kaiara" description="Profil anak belum ada." action={<Link className="font-semibold text-sage-600" to="/profil">Buat profil</Link>} />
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
    <div className="space-y-4 pt-4">
      <Link to="/profil" className="card flex items-center gap-4 bg-gradient-to-br from-rose-50 to-beige-50 p-5">
        <ProfileAvatar mediaId={profile.photoMediaId} name={profile.fullName} />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-500">Jurnal</p>
          <h1 className="line-clamp-2 text-xl font-extrabold leading-tight">{profile.nickname || profile.fullName}</h1>
          <p className="text-sm font-semibold text-ink/70">
            {age.years} tahun {age.months} bulan {age.days} hari
          </p>
          <p className="text-xs text-muted">Lahir {formatDate(profile.birthDate, 'd MMMM yyyy')} · hari ke-{age.totalDays + 1}</p>
        </div>
      </Link>

      <DataSafetyBanner />

      <Card>
        <CardHeader title="Pengukuran terakhir" icon={<Ruler size={18} className="text-sage-500" />} to="/pertumbuhan" linkLabel="Detail" />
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
          <CardHeader title="Berat badan menurut umur" icon={<TrendingUp size={18} className="text-sage-500" />} to="/pertumbuhan" linkLabel="Grafik" />
          <GrowthChart compact height={180} points={wfaPoints} indicator="wfa" who={who} sex={profile.sex} xDomain={[0, Math.max(6, Math.ceil(ageM + 1))]} />
          <p className="mt-1 text-[11px] text-muted">Garis abu-abu: median & ±2/±3 SD standar WHO 2006. Bukan alat diagnosis.</p>
        </Card>
      )}

      <Card>
        <CardHeader title="Vaksinasi terdekat" icon={<Syringe size={18} className="text-sage-500" />} to="/vaksinasi" />
        {upcoming.length === 0 ? (
          <EmptyState compact title="Tidak ada jadwal mendatang" description="Tambahkan jadwal vaksinasi sesuai arahan tenaga kesehatan." />
        ) : (
          <ul className="space-y-2">
            {upcoming.map((u) => {
              const days = differenceInCalendarDays(parseISO(u.date), new Date());
              return (
                <li key={u.record.id + u.kind} className="flex items-center justify-between rounded-xl bg-sage-50 px-3 py-2">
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
                  <Badge className="bg-white text-sage-700">{days === 0 ? 'Hari ini' : `${days} hari lagi`}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="MPASI 7 hari terakhir" icon={<Soup size={18} className="text-sage-500" />} to="/mpasi" />
        {!meals?.length ? (
          <EmptyState compact title="Belum ada catatan MPASI minggu ini" />
        ) : (
          <div className="grid grid-cols-3 gap-2 text-center">
            <MiniStat label="Catatan makan" value={meals.length} />
            <MiniStat label="Hari tercatat" value={mealDays} />
            <MiniStat label="Bahan berbeda" value={newFoods.size} />
            {reactions > 0 && <p className="col-span-3 rounded-xl bg-rose-50 px-3 py-2 text-left text-xs font-semibold text-rose-600">{reactions} catatan dengan reaksi teramati — lihat detail di MPASI.</p>}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="Catatan kesehatan terbaru" icon={<HeartPulse size={18} className="text-sage-500" />} to="/kesehatan" />
        {!health?.length ? (
          <EmptyState compact title="Belum ada catatan kesehatan" />
        ) : (
          <ul className="space-y-2">
            {health.map((h) => (
              <li key={h.id} className="rounded-xl bg-beige-50 px-3 py-2">
                <p className="text-xs text-muted">{formatDate(h.date)}{h.temperatureC !== undefined && ` · ${fmtNum(h.temperatureC, 1)} °C`}</p>
                <p className="line-clamp-2 text-sm font-semibold">{h.symptoms}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader title="Milestone terbaru" icon={<Sparkles size={18} className="text-sage-500" />} to="/milestone" />
        {!milestones?.length ? (
          <EmptyState compact title="Belum ada milestone tercatat" />
        ) : (
          <ul className="space-y-2">
            {milestones.slice(0, 3).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2">
                <div className="min-w-0">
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
    <div className="rounded-2xl bg-beige-50 px-3 py-2.5">
      <p className="text-[11px] font-semibold text-muted">{label}</p>
      {value === undefined ? (
        <p className="text-sm text-muted/80">Belum ada</p>
      ) : (
        <>
          <p className="text-lg font-extrabold leading-tight">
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
    <div className="rounded-2xl bg-sage-50 py-2">
      <p className="text-xl font-extrabold text-sage-700">{value}</p>
      <p className="text-[11px] font-semibold text-muted">{label}</p>
    </div>
  );
}
