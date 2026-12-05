import { Baby } from 'lucide-react';
import { useMediaRecord, useObjectUrl } from '../../hooks/useObjectUrl';

export function ProfileAvatar({ mediaId, name, size = 'md', blob }: { mediaId?: string; name: string; size?: 'sm' | 'md' | 'lg'; blob?: Blob }) {
  const rec = useMediaRecord(blob ? undefined : mediaId);
  const url = useObjectUrl(blob ?? rec?.blob);
  const dim = size === 'lg' ? 'h-28 w-28' : size === 'md' ? 'h-16 w-16' : 'h-10 w-10';
  return (
    <div className={`${dim} shrink-0 overflow-hidden rounded-full bg-rose-100 ring-4 ring-white`}>
      {url ? (
        <img src={url} alt={`Foto ${name}`} className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-rose-400">
          <Baby size={size === 'lg' ? 48 : size === 'md' ? 30 : 20} />
        </div>
      )}
    </div>
  );
}
