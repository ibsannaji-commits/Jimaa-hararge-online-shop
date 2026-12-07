import React, { useEffect, useRef } from 'react';
import { BasmatiMediaItem, LanguageCode } from '../types';
import { X, ChevronLeft, ChevronRight, Film, Image as ImageIcon, PlayCircle } from 'lucide-react';

interface MediaLightboxModalProps {
  items: BasmatiMediaItem[];
  currentIndex: number;
  lang: LanguageCode;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

export function getLocalizedMediaCaption(item: BasmatiMediaItem, lang: LanguageCode): string {
  if (lang === 'om' && item.captionOm) return item.captionOm;
  if (lang === 'am' && item.captionAm) return item.captionAm;
  return item.caption || item.captionOm || item.captionAm || '';
}

export const MediaLightboxModal: React.FC<MediaLightboxModalProps> = ({
  items,
  currentIndex,
  lang,
  onChangeIndex,
  onClose,
}) => {
  const touchStartXRef = useRef<number | null>(null);
  const touchDeltaXRef = useRef<number>(0);

  const safeIndex = Math.max(0, Math.min(currentIndex, items.length - 1));
  const item = items[safeIndex];

  const handlePrev = () => {
    if (items.length <= 1) return;
    onChangeIndex((safeIndex - 1 + items.length) % items.length);
  };

  const handleNext = () => {
    if (items.length <= 1) return;
    onChangeIndex((safeIndex + 1) % items.length);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') handlePrev();
      if (e.key === 'ArrowRight') handleNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!item) return null;

  const captionText = getLocalizedMediaCaption(item, lang);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/92 backdrop-blur-xs flex flex-col justify-between select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Basmati Media Viewer"
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
        touchDeltaXRef.current = 0;
      }}
      onTouchMove={(e) => {
        if (touchStartXRef.current === null) return;
        touchDeltaXRef.current = (e.touches[0]?.clientX ?? 0) - touchStartXRef.current;
      }}
      onTouchEnd={() => {
        const delta = touchDeltaXRef.current;
        touchStartXRef.current = null;
        touchDeltaXRef.current = 0;
        if (Math.abs(delta) >= 48) {
          if (delta > 0) handlePrev();
          else handleNext();
        }
      }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-6 py-3 bg-gradient-to-b from-black/80 to-transparent text-white">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          {item.mediaType === 'photo' ? (
            <ImageIcon className="w-4 h-4 text-[#f0d494] shrink-0" />
          ) : item.mediaType === 'video' ? (
            <Film className="w-4 h-4 text-[#89e09d] shrink-0" />
          ) : (
            <PlayCircle className="w-4 h-4 text-[#f0d494] shrink-0" />
          )}
          <span className="font-bold truncate">
            {item.scope === 'grade' && item.gradeName
              ? item.gradeName
              : lang === 'om'
              ? 'Galarii Basmati'
              : lang === 'am'
              ? 'የባስማቲ ጋለሪ'
              : 'Basmati Gallery'}
          </span>
          <span className="text-white/60 font-mono-numbers shrink-0">
            {safeIndex + 1} / {items.length}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
          aria-label="Close viewer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Media Stage */}
      <div className="relative flex-1 flex items-center justify-center px-2 sm:px-14 py-2 overflow-hidden">
        {items.length > 1 && (
          <button
            type="button"
            onClick={handlePrev}
            className="hidden sm:flex absolute left-3 z-10 w-11 h-11 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
            aria-label="Previous media"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}

        <div className="w-full max-w-4xl max-h-[72vh] flex items-center justify-center">
          {item.mediaType === 'photo' && (
            <img
              src={item.mediaUrl}
              alt={captionText || item.gradeName || 'Basmati dried khat'}
              className="max-w-full max-h-[72vh] w-auto h-auto object-contain rounded-xl shadow-2xl"
            />
          )}

          {item.mediaType === 'video' && (
            <video
              key={item.id}
              src={item.mediaUrl}
              poster={item.thumbnailUrl || undefined}
              controls
              playsInline
              autoPlay={false}
              muted
              preload="metadata"
              className="max-w-full max-h-[72vh] w-full rounded-xl bg-black shadow-2xl"
            />
          )}

          {item.mediaType === 'video_link' && item.embedUrl && (
            <div className="w-full max-w-3xl aspect-video bg-black rounded-xl overflow-hidden shadow-2xl">
              <iframe
                key={item.id}
                src={item.embedUrl}
                title={captionText || 'Basmati Video'}
                className="w-full h-full border-0"
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            onClick={handleNext}
            className="hidden sm:flex absolute right-3 z-10 w-11 h-11 items-center justify-center rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors"
            aria-label="Next media"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        )}
      </div>

      {/* Bottom Caption + Mobile Swipe Controls */}
      <div className="px-4 sm:px-8 py-3 bg-gradient-to-t from-black/85 to-transparent text-white space-y-2">
        <div className="max-w-3xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            {captionText && (
              <p className="text-xs sm:text-sm font-medium text-white leading-snug">{captionText}</p>
            )}
            <p className="text-[11px] text-white/65">
              {item.uploaderName}
              {item.durationSeconds ? ` · ${Math.round(item.durationSeconds)}s` : ''}
            </p>
          </div>

          {items.length > 1 && (
            <div className="flex sm:hidden items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handlePrev}
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-1"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>{lang === 'om' ? 'Dura' : lang === 'am' ? 'ቀዳሚ' : 'Prev'}</span>
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="flex-1 min-h-[44px] px-3 py-2 rounded-xl bg-white/15 text-xs font-bold text-white flex items-center justify-center gap-1"
              >
                <span>{lang === 'om' ? 'Itti Aanu' : lang === 'am' ? 'ቀጣይ' : 'Next'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
