import React, { useEffect, useState } from 'react';
import { BannerPlacement, LanguageCode, SponsorBanner } from '../types';
import { fetchPublicActiveSponsorBanners } from '../services/monetizationService';
import { ExternalLink, Megaphone } from 'lucide-react';

interface SponsorBannerStripProps {
  placement: BannerPlacement;
  lang: LanguageCode;
}

export const SponsorBannerStrip: React.FC<SponsorBannerStripProps> = ({ placement, lang }) => {
  const [banners, setBanners] = useState<SponsorBanner[]>([]);

  useEffect(() => {
    let active = true;
    fetchPublicActiveSponsorBanners(placement).then((res) => {
      if (active) setBanners(res);
    });
    return () => {
      active = false;
    };
  }, [placement]);

  if (banners.length === 0) return null;

  return (
    <div className="my-5 space-y-3" aria-label="Sponsored Banners">
      {banners.map((banner) => {
        const safeHref =
          banner.linkUrl && banner.linkUrl.startsWith('https://') ? banner.linkUrl : null;

        const inner = (
          <div className="relative overflow-hidden rounded-2xl border border-[#DFD9CA] bg-white shadow-xs group">
            <img
              src={banner.imageUrl}
              alt={banner.sponsorName}
              loading="lazy"
              decoding="async"
              className="w-full h-32 sm:h-44 object-cover transition-transform duration-300 group-hover:scale-[1.01]"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-black/75 text-[#E8C962] text-[10px] font-bold tracking-wide uppercase">
              <Megaphone className="w-3 h-3 shrink-0" />
              <span>Beeksisa</span>
            </div>
            <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-white">
              <div className="min-w-0">
                <span className="text-[10px] uppercase tracking-wider text-white/80 block">
                  {lang === 'om' ? 'Deeggaraa (Sponsor)' : lang === 'am' ? 'ስፖንሰር' : 'Sponsored'}
                </span>
                <p className="text-sm font-bold truncate font-display">{banner.sponsorName}</p>
              </div>
              {safeHref && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/95 text-[#006B3F] text-[11px] font-bold shrink-0">
                  <span>{lang === 'om' ? 'Bani' : lang === 'am' ? 'ክፈት' : 'Visit'}</span>
                  <ExternalLink className="w-3 h-3" />
                </span>
              )}
            </div>
          </div>
        );

        return safeHref ? (
          <a
            key={banner.id}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006B3F] rounded-2xl"
          >
            {inner}
          </a>
        ) : (
          <div key={banner.id}>{inner}</div>
        );
      })}
    </div>
  );
};
