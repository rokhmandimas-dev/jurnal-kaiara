import { Film, ImageOff } from 'lucide-react';
import { useMediaRecord, useObjectUrl } from '../../hooks/useObjectUrl';
import type { MediaRecord } from '../../types';

export function MediaThumbBlob({ media, className = '', onClick }: { media: MediaRecord; className?: string; onClick?: () => void }) {
  const url = useObjectUrl(media.blob);
  const Wrapper = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={onClick ? `Buka ${media.kind === 'video' ? 'video' : 'foto'}` : undefined}
      className={`relative overflow-hidden bg-beige-100 ${className}`}
    >
      {url && media.kind === 'image' && <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />}
      {url && media.kind === 'video' && (
        <>
          <video src={url} className="h-full w-full object-cover" muted playsInline preload="metadata" />
          <span className="absolute bottom-1 left-1 rounded-full bg-ink/60 p-1 text-white">
            <Film size={12} />
          </span>
        </>
      )}
    </Wrapper>
  );
}

export function MediaThumb({ id, className = '', onClick }: { id: string; className?: string; onClick?: () => void }) {
  const rec = useMediaRecord(id);
  if (rec === undefined) return <div className={`animate-pulse bg-beige-100 ${className}`} />;
  if (rec === null) {
    return (
      <div className={`flex items-center justify-center bg-beige-100 text-muted ${className}`}>
        <ImageOff size={18} />
      </div>
    );
  }
  return <MediaThumbBlob media={rec} className={className} onClick={onClick} />;
}
