import { useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import { prepareMedia, MediaError } from '../../db/media';
import type { MediaChanges } from '../../db/repo';
import type { MediaRecord } from '../../types';
import { MediaThumb, MediaThumbBlob } from './MediaThumb';
import { useToast } from '../ui/Toast';

export interface MediaPickerState {
  existing: string[];
  added: MediaRecord[];
  removed: string[];
}

export const initialMediaState = (existing: string[] = []): MediaPickerState => ({ existing, added: [], removed: [] });

export function toMediaChanges(s: MediaPickerState): MediaChanges {
  return { added: s.added, removed: s.removed };
}

/** Pemilih foto/video untuk formulir. Media baru disimpan saat formulir disimpan. */
export function MediaPicker({
  label = 'Foto',
  state,
  onChange,
  allowVideo = false,
  max = 10,
}: {
  label?: string;
  state: MediaPickerState;
  onChange: (s: MediaPickerState) => void;
  allowVideo?: boolean;
  max?: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const kept = state.existing.filter((id) => !state.removed.includes(id));
  const count = kept.length + state.added.length;

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    const added: MediaRecord[] = [];
    try {
      for (const f of Array.from(files).slice(0, Math.max(0, max - count))) {
        try {
          added.push(await prepareMedia(f, allowVideo));
        } catch (e) {
          toast(e instanceof MediaError ? e.message : 'Gagal memproses file', 'error');
        }
      }
      onChange({ ...state, added: [...state.added, ...added] });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-2">
        {kept.map((id) => (
          <div key={id} className="relative">
            <MediaThumb id={id} className="h-20 w-20 rounded-2xl" />
            <RemoveBtn onClick={() => onChange({ ...state, removed: [...state.removed, id] })} />
          </div>
        ))}
        {state.added.map((m) => (
          <div key={m.id} className="relative">
            <MediaThumbBlob media={m} className="h-20 w-20 rounded-2xl" />
            <RemoveBtn onClick={() => onChange({ ...state, added: state.added.filter((x) => x.id !== m.id) })} />
          </div>
        ))}
        {count < max && (
          <button
            type="button"
            disabled={busy}
            onClick={() => input.current?.click()}
            className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-sand-300 text-xs font-semibold text-muted transition-colors hover:border-gold-400 hover:bg-gold-50 hover:text-ink"
          >
            <Camera size={20} />
            {busy ? 'Memproses…' : 'Tambah'}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        hidden
        multiple={max > 1}
        accept={allowVideo ? 'image/*,video/*' : 'image/*'}
        onChange={(e) => onFiles(e.target.files)}
      />
    </div>
  );
}

function RemoveBtn({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label="Hapus media"
      onClick={onClick}
      className="absolute -right-1.5 -top-1.5 rounded-full bg-strong p-1 text-on-strong shadow"
    >
      <X size={12} />
    </button>
  );
}
