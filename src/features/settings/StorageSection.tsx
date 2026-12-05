import { useState } from 'react';
import { HardDrive, ShieldCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { Card, CardHeader } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useToast } from '../../components/ui/Toast';
import { useStorageInfo } from '../../hooks/useStorageInfo';
import { requestPersistentStorage, STORAGE_WARN_RATIO } from '../../lib/storage';
import { fmtBytes } from '../../lib/format';
import { deleteMedia } from '../../db/media';
import { findOrphanMedia } from '../backup/backup';

export function StorageSection() {
  const { info, refresh } = useStorageInfo();
  const toast = useToast();
  const [orphans, setOrphans] = useState<{ ids: string[]; bytes: number } | null>(null);
  const [confirm, setConfirm] = useState(false);

  return (
    <Card>
      <CardHeader title="Penyimpanan & privasi" icon={<HardDrive size={18} className="text-sage-500" />} />
      <div className="space-y-3 text-sm">
        <p className="text-ink/80">
          Semua data (termasuk foto & video) tersimpan <strong>hanya di browser perangkat ini</strong> (IndexedDB). Tidak ada data
          yang dikirim ke server, analitik, atau layanan AI.
        </p>
        {info?.supported ? (
          <div className={`rounded-2xl p-3 ${info.ratio >= STORAGE_WARN_RATIO ? 'bg-rose-100 text-rose-600' : 'bg-beige-50'}`}>
            <div className="flex justify-between text-xs font-semibold">
              <span>Terpakai</span>
              <span>
                {fmtBytes(info.usage)} dari {fmtBytes(info.quota)} ({Math.round(info.ratio * 100)}%)
              </span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white">
              <div className={`h-full ${info.ratio >= STORAGE_WARN_RATIO ? 'bg-rose-500' : 'bg-sage-400'}`} style={{ width: `${Math.min(100, Math.max(1, info.ratio * 100))}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-muted">Kuota ditentukan browser berdasarkan ruang kosong perangkat (perkiraan).</p>
          </div>
        ) : (
          <p className="text-xs text-muted">Browser tidak menyediakan informasi kuota penyimpanan.</p>
        )}
        {info?.persisted ? (
          <p className="flex items-center gap-2 rounded-2xl bg-sage-50 p-3 text-sage-700">
            <ShieldCheck size={18} className="shrink-0" /> Penyimpanan permanen aktif — browser tidak akan menghapus data otomatis saat ruang menipis.
          </p>
        ) : (
          <div className="rounded-2xl bg-beige-50 p-3">
            <p className="flex items-start gap-2 text-beige-600">
              <ShieldAlert size={18} className="mt-0.5 shrink-0" />
              Penyimpanan belum permanen. Browser dapat menghapus data bila ruang perangkat penuh.
            </p>
            <Button
              size="sm"
              variant="soft"
              className="mt-2"
              onClick={async () => {
                const r = await requestPersistentStorage();
                refresh();
                toast(r ? 'Penyimpanan permanen diaktifkan' : 'Browser belum mengizinkan. Pasang aplikasi ke layar utama lalu coba lagi.', r ? 'success' : 'error');
              }}
            >
              Minta penyimpanan permanen
            </Button>
          </div>
        )}
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-600">
          <strong>Penting:</strong> menghapus data situs/cache browser, menghapus instalasi aplikasi, atau mereset ponsel akan
          menghapus seluruh jurnal. Buat backup ZIP secara berkala dan simpan di tempat lain (mis. penyimpanan pribadi Anda).
        </div>
        <div>
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              const o = await findOrphanMedia();
              setOrphans(o);
              if (!o.ids.length) toast('Tidak ada media yatim');
            }}
          >
            Periksa media tak terpakai
          </Button>
          {orphans && orphans.ids.length > 0 && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-beige-50 p-2 text-xs">
              <span>
                {orphans.ids.length} media tidak dipakai catatan mana pun ({fmtBytes(orphans.bytes)}).
              </span>
              <Button size="sm" variant="ghost" icon={<Trash2 size={14} />} onClick={() => setConfirm(true)}>
                Hapus
              </Button>
            </div>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Hapus media tak terpakai?"
        message="Media ini tidak terhubung ke catatan mana pun. Penghapusan tidak dapat dibatalkan."
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          if (orphans) await deleteMedia(orphans.ids);
          setOrphans(null);
          setConfirm(false);
          refresh();
          toast('Media tak terpakai dihapus');
        }}
      />
    </Card>
  );
}
