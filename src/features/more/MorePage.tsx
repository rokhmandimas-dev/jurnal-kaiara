import { Link } from 'react-router-dom';
import { Baby, ChevronRight, Images, Settings, Sparkles, Syringe, type LucideIcon } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';

const ITEMS: { to: string; label: string; desc: string; icon: LucideIcon; tone: string }[] = [
  { to: '/profil', label: 'Profil Anak', desc: 'Data lahir, foto, dan catatan', icon: Baby, tone: 'bg-rose-100 text-rose-500' },
  { to: '/vaksinasi', label: 'Vaksinasi', desc: 'Jadwal dan riwayat imunisasi', icon: Syringe, tone: 'bg-sage-100 text-sage-600' },
  { to: '/milestone', label: 'Milestone', desc: 'Catatan perkembangan', icon: Sparkles, tone: 'bg-beige-100 text-beige-600' },
  { to: '/dokumentasi', label: 'Dokumentasi', desc: 'Galeri foto dan video', icon: Images, tone: 'bg-rose-50 text-rose-500' },
  { to: '/pengaturan', label: 'Pengaturan & Backup', desc: 'Backup, restore, ekspor, penyimpanan', icon: Settings, tone: 'bg-line text-ink/70' },
];

export default function MorePage() {
  return (
    <>
      <PageHeader title="Lainnya" />
      <ul className="space-y-2">
        {ITEMS.map(({ to, label, desc, icon: Icon, tone }) => (
          <li key={to}>
            <Link to={to} className="card flex items-center gap-3 p-4 hover:bg-beige-50">
              <span className={`flex h-11 w-11 items-center justify-center rounded-2xl ${tone}`}>
                <Icon size={22} />
              </span>
              <span className="flex-1">
                <span className="block font-bold">{label}</span>
                <span className="block text-sm text-muted">{desc}</span>
              </span>
              <ChevronRight size={18} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
