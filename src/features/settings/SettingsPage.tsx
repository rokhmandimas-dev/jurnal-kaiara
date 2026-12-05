import { useLiveQuery } from 'dexie-react-hooks';
import { Info, SlidersHorizontal } from 'lucide-react';
import { Segmented } from '../../components/ui/Segmented';
import { useTheme } from '../../hooks/useTheme';
import type { ThemePref } from '../../lib/theme';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import { db } from '../../db';
import { SETTING_KEYS, setSetting } from '../../db/settings';
import { APP_VERSION, BACKUP_FORMAT_VERSION } from '../backup/backup';
import { BackupSection } from './BackupSection';
import { ExportSection } from './ExportSection';
import { StorageSection } from './StorageSection';

export default function SettingsPage() {
  const theme = useTheme();
  const compress = useLiveQuery(async () => ((await db.settings.get(SETTING_KEYS.compressPhotos))?.value as boolean | undefined) ?? true, []);
  return (
    <>
      <PageHeader title="Pengaturan" back />
      <div className="space-y-4">
        <BackupSection />
        <StorageSection />
        <ExportSection />
        <Card>
          <CardHeader title="Preferensi" icon={<SlidersHorizontal size={18} />} />
          <div className="mb-4">
            <p className="label">Tampilan</p>
            <Segmented<ThemePref>
              ariaLabel="Mode tampilan"
              value={theme.pref}
              onChange={theme.setPref}
              options={[
                { value: 'system', label: 'Ikuti sistem' },
                { value: 'light', label: 'Terang' },
                { value: 'dark', label: 'Gelap' },
              ]}
            />
            <p className="mt-1.5 text-xs text-muted">Disimpan hanya di perangkat ini. Laporan PDF tetap berwarna terang.</p>
          </div>
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4 accent-primary"
              checked={compress ?? true}
              onChange={(e) => setSetting(SETTING_KEYS.compressPhotos, e.target.checked)}
            />
            <span>
              <strong>Perkecil ukuran foto saat disimpan</strong>
              <span className="block text-xs text-muted">
                Foto besar diubah ke maks. 2048 px (JPEG) agar penyimpanan lebih hemat. Video tidak diubah.
              </span>
            </span>
          </label>
        </Card>
        <Card>
          <CardHeader title="Tentang" icon={<Info size={18} />} />
          <div className="space-y-2 text-sm text-ink/80">
            <p>
              <strong>Jurnal Kaiara</strong> v{APP_VERSION} · format backup v{BACKUP_FORMAT_VERSION}
            </p>
            <p>Aplikasi pribadi untuk mencatat tumbuh kembang anak. Bekerja offline, tanpa akun, tanpa server.</p>
            <p className="text-xs text-muted">
              Standar pertumbuhan: WHO Child Growth Standards (2006), data LMS dari paket R resmi WHO “anthro”
              (github.com/WorldHealthOrganization/anthro). Aplikasi ini bukan perangkat medis dan tidak memberikan diagnosis.
            </p>
          </div>
        </Card>
      </div>
    </>
  );
}
