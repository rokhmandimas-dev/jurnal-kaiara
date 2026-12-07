import { Link } from 'react-router-dom';
import { Baby, BedDouble, Cloud, CircleDashed, ChevronRight, Download, Droplets, Images, Settings, Sparkles, Syringe, type LucideIcon } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { IosInstallGuide } from '../../components/install/IosInstallGuide';

const ITEMS: { to: string; label: string; desc: string; icon: LucideIcon; tone: string }[] = [
  { to: '/sinkron', label: 'Sinkronisasi Keluarga', desc: 'Akun orang tua, undangan, sinkron Ayah & Ibu', icon: Cloud, tone: 'bg-forest-50 text-forest-500' },
  { to: '/tidur', label: 'Tidur & Wake Window', desc: 'Sleep tracker, target tidur, rolling 24 jam', icon: BedDouble, tone: 'bg-strong text-gold-300' },
  { to: '/bab', label: 'Jurnal BAB', desc: 'Warna, tekstur, frekuensi, kaitan MPASI', icon: Droplets, tone: 'bg-clay-100 text-clay-600' },
  { to: '/popok', label: 'Jurnal Popok', desc: 'Waktu ganti popok, tingkat pipis, jeda', icon: CircleDashed, tone: 'bg-gold-100 text-gold-700' },
  { to: '/profil', label: 'Profil Anak', desc: 'Data lahir, foto, dan catatan', icon: Baby, tone: 'bg-clay-100 text-clay-600' },
  { to: '/vaksinasi', label: 'Vaksinasi', desc: 'Jadwal dan riwayat imunisasi', icon: Syringe, tone: 'bg-forest-50 text-forest-500' },
  { to: '/milestone', label: 'Milestone', desc: 'Catatan perkembangan', icon: Sparkles, tone: 'bg-tile-strong text-forest-500' },
  { to: '/dokumentasi', label: 'Dokumentasi', desc: 'Galeri foto dan video', icon: Images, tone: 'bg-sand-200 text-sand-700' },
  { to: '/pengaturan', label: 'Pengaturan & Backup', desc: 'Backup, restore, ekspor, penyimpanan', icon: Settings, tone: 'bg-forest-50 text-forest-500' },
];

export default function MorePage() {
  const { canInstall, installed, install } = useInstallPrompt();
  return (
    <>
      <PageHeader title="Lainnya" />
      <div className="mb-3 empty:hidden">
        <IosInstallGuide variant="full" />
      </div>
      {canInstall && !installed && (
        <div className="card-forest mb-3 flex items-center gap-3 p-4">
          <Download className="shrink-0 text-gold-300" />
          <p className="flex-1 text-sm text-on-strong">Pasang Jurnal Kaiara di layar utama agar bisa dibuka seperti aplikasi, juga saat offline.</p>
          <Button size="sm" variant="soft" className="!bg-gold-400 !text-on-gold hover:!bg-gold-300" onClick={install}>
            Pasang
          </Button>
        </div>
      )}
      <ul className="space-y-2">
        {ITEMS.map(({ to, label, desc, icon: Icon, tone }) => (
          <li key={to}>
            <Link to={to} className="card group flex items-center gap-4 p-4 transition-colors hover:border-gold-300">
              <span className={`flex h-11 w-11 items-center justify-center rounded-full ${tone}`}>
                <Icon size={22} />
              </span>
              <span className="flex-1">
                <span className="block font-display text-[17px] font-semibold tracking-tight">{label}</span>
                <span className="block text-sm text-muted">{desc}</span>
              </span>
              <ChevronRight size={18} className="text-clay-500 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
