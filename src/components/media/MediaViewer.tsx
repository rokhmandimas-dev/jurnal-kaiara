import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useMediaRecord, useObjectUrl } from '../../hooks/useObjectUrl';

export function MediaViewer({
  ids,
  index,
  onIndex,
  onClose,
  caption,
}: {
  ids: string[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
  caption?: string;
}) {
  const rec = useMediaRecord(ids[index]);
  const url = useObjectUrl(rec?.blob);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && index < ids.length - 1) onIndex(index + 1);
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, ids.length, onClose, onIndex]);

  return createPortal(
    <div className="fixed inset-0 z-[55] flex flex-col bg-black/95" role="dialog" aria-modal="true" aria-label="Pratinjau media">
      <div className="flex items-center justify-between p-3 text-white">
        <span className="text-sm opacity-80">
          {index + 1} / {ids.length}
        </span>
        <button type="button" aria-label="Tutup" onClick={onClose} className="rounded-full p-2 hover:bg-white/10">
          <X size={24} />
        </button>
      </div>
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-2">
        {url && rec?.kind === 'image' && <img src={url} alt={caption ?? ''} className="max-h-full max-w-full object-contain" />}
        {url && rec?.kind === 'video' && <video src={url} controls autoPlay playsInline className="max-h-full max-w-full" />}
        {!rec && <p className="text-white/70">Media tidak ditemukan</p>}
        {index > 0 && (
          <button type="button" aria-label="Sebelumnya" onClick={() => onIndex(index - 1)} className="absolute left-2 rounded-full bg-white/10 p-2 text-white">
            <ChevronLeft />
          </button>
        )}
        {index < ids.length - 1 && (
          <button type="button" aria-label="Berikutnya" onClick={() => onIndex(index + 1)} className="absolute right-2 rounded-full bg-white/10 p-2 text-white">
            <ChevronRight />
          </button>
        )}
      </div>
      {caption && <p className="safe-bottom px-4 py-3 text-center text-sm text-white/90">{caption}</p>}
    </div>,
    document.body,
  );
}
