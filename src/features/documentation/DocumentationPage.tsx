import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Images, Upload } from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Spinner } from '../../components/ui/Spinner';
import { MediaThumb } from '../../components/media/MediaThumb';
import { db } from '../../db';
import { useStorageInfo } from '../../hooks/useStorageInfo';
import { formatMonthYear } from '../../lib/dates';
import { fmtBytes } from '../../lib/format';
import { STORAGE_WARN_RATIO } from '../../lib/storage';
import type { DocumentationItem } from '../../types';
import { UploadDialog } from './UploadDialog';
import { DocDetail } from './DocDetail';

export default function DocumentationPage() {
  const docs = useLiveQuery(() => db.documents.toArray(), []);
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[] | null>(null);
  const [month, setMonth] = useState('');
  const [category, setCategory] = useState('');
  const [open, setOpen] = useState<DocumentationItem | null>(null);
  const { info } = useStorageInfo([docs?.length]);

  const months = useMemo(() => [...new Set((docs ?? []).map((d) => d.date.slice(0, 7)))].sort().reverse(), [docs]);
  const categories = useMemo(() => [...new Set((docs ?? []).map((d) => d.category))].sort(), [docs]);
  const groups = useMemo(() => {
    const list = (docs ?? [])
      .filter((d) => (!month || d.date.startsWith(month)) && (!category || d.category === category))
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    const map = new Map<string, DocumentationItem[]>();
    for (const d of list) map.set(d.date.slice(0, 7), [...(map.get(d.date.slice(0, 7)) ?? []), d]);
    return [...map.entries()];
  }, [docs, month, category]);

  if (!docs) return <Spinner />;

  return (
    <>
      <PageHeader
        title="Dokumentasi"
        back
        action={
          <Button size="sm" icon={<Upload size={16} />} onClick={() => inputRef.current?.click()}>
            Unggah
          </Button>
        }
      />
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          const list = Array.from(e.target.files ?? []);
          if (list.length) setFiles(list);
          e.target.value = '';
        }}
      />
      <div className="space-y-4">
        {info?.supported && (
          <div className={`rounded-2xl px-3 py-2 text-xs ${info.ratio >= STORAGE_WARN_RATIO ? 'bg-rose-100 text-rose-600' : 'bg-beige-50 text-muted'}`}>
            <div className="flex justify-between font-semibold">
              <span>Penyimpanan browser terpakai</span>
              <span>
                {fmtBytes(info.usage)} / {fmtBytes(info.quota)}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white">
              <div className={`h-full ${info.ratio >= STORAGE_WARN_RATIO ? 'bg-rose-500' : 'bg-sage-400'}`} style={{ width: `${Math.min(100, Math.max(1, info.ratio * 100))}%` }} />
            </div>
            {info.ratio >= STORAGE_WARN_RATIO && <p className="mt-1">Ruang hampir penuh. Buat backup dan hapus video besar yang tidak diperlukan.</p>}
          </div>
        )}
        {docs.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <select className="input py-2 text-sm" aria-label="Filter bulan" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="">Semua bulan</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {formatMonthYear(`${m}-01`)}
                </option>
              ))}
            </select>
            <select className="input py-2 text-sm" aria-label="Filter kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">Semua kategori</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        )}
        {docs.length === 0 ? (
          <Card>
            <EmptyState
              icon={<Images />}
              title="Belum ada dokumentasi"
              description="Unggah foto dan video momen si kecil. Semua tersimpan hanya di perangkat ini."
              action={<Button onClick={() => inputRef.current?.click()}>Unggah foto/video</Button>}
            />
          </Card>
        ) : groups.length === 0 ? (
          <Card>
            <EmptyState compact title="Tidak ada media untuk filter ini" />
          </Card>
        ) : (
          groups.map(([m, list]) => (
            <section key={m}>
              <h2 className="mb-2 text-sm font-bold capitalize text-muted">
                {formatMonthYear(`${m}-01`)} · {list.length}
              </h2>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                {list.map((d) => (
                  <MediaThumb key={d.id} id={d.mediaId} className="aspect-square w-full rounded-xl" onClick={() => setOpen(d)} />
                ))}
              </div>
            </section>
          ))
        )}
      </div>
      {files && <UploadDialog files={files} onClose={() => setFiles(null)} />}
      {open && <DocDetail doc={open} onClose={() => setOpen(null)} />}
    </>
  );
}
