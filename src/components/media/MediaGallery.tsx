import { useState } from 'react';
import { MediaThumb } from './MediaThumb';
import { MediaViewer } from './MediaViewer';

/** Baris thumbnail lampiran (read-only) dengan pratinjau layar penuh. */
export function MediaStrip({ ids, size = 'h-16 w-16' }: { ids: string[]; size?: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!ids.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {ids.map((id, i) => (
          <MediaThumb key={id} id={id} className={`${size} rounded-2xl`} onClick={() => setOpen(i)} />
        ))}
      </div>
      {open !== null && <MediaViewer ids={ids} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </>
  );
}
