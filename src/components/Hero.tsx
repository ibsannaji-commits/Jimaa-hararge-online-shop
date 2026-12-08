import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { ArrowRight, MapPin, CheckCircle2, Building2, ShoppingBag } from 'lucide-react';
import heroKhatImg from '../assets/images/hero_hararghe_khat_1793212059551.jpg';

interface HeroProps {
  lang: LanguageCode;
  onExploreRetail: () => void;
  onExploreWholesale: () => void;
  onInquire: () => void;
}

export const Hero: React.FC<HeroProps> = ({
  lang,
  onExploreRetail,
  onExploreWholesale,
  onInquire,
}) => {
  const t = translations[lang];

  const serviceArea =
    lang === 'om'
      ? BUSINESS_CONFIG.serviceAreaOm
      : lang === 'am'
      ? BUSINESS_CONFIG.serviceAreaAm
      : BUSINESS_CONFIG.serviceAreaEn;

  return (
    <section className="relative overflow-hidden bg-[#FAF8F2] border-b border-[#DFD9CA]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Column: Short Serif Headline & Actions */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#006B3F] tracking-wide mb-3">
              <span>{t.heroBadge}</span>
              <span aria-hidden="true" className="text-[#8A6D1B]">·</span>
              <span className="text-[#4B5750] font-normal">{serviceArea}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[46px] font-bold tracking-tight text-[#1C211E] font-display leading-[1.15] mb-4 text-balance">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-base text-[#4B5750] leading-relaxed mb-7 max-w-2xl">
              {t.heroSubtitle}
            </p>

            {/* Primary CTAs: "Ajaja amma" & "Gosoota ilaali" + B2B route */}
            <div className="flex flex-wrap items-center gap-3 mb-8">
              <button
                type="button"
                onClick={onInquire}
                className="flex items-center gap-2 px-5 py-3 text-sm font-bold text-white bg-[#006B3F] hover:bg-[#005230] active:scale-[0.98] rounded-xl transition-all shadow-xs group whitespace-nowrap min-h-[44px]"
              >
                <ShoppingBag className="w-4 h-4 text-[#D4AF37]" />
                <span>{t.heroCtaOrderNow}</span>
              </button>

              <button
                type="button"
                onClick={onExploreRetail}
                className="flex items-center gap-2 px-5 py-3 text-sm font-bold text-[#1C211E] bg-white hover:bg-[#F3EFE4] border border-[#D4AF37] active:scale-[0.98] rounded-xl transition-all shadow-xs group whitespace-nowrap min-h-[44px]"
              >
                <span>{t.heroCtaBrowse}</span>
                <ArrowRight className="w-4 h-4 text-[#006B3F] transition-transform group-hover:translate-x-1" />
              </button>

              <button
                type="button"
                onClick={onExploreWholesale}
                className="flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold text-[#006B3F] bg-[#EDF6F0] hover:bg-[#DCEFE3] border border-[#BBDAC6] active:scale-[0.98] rounded-xl transition-all whitespace-nowrap min-h-[44px]"
              >
                <Building2 className="w-4 h-4 text-[#2E8B57]" />
                <span>{t.navWholesale}</span>
              </button>
            </div>

            {/* Proof points */}
            <div className="pt-5 border-t border-[#DFD9CA] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#37433B]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0" />
                <span className="font-medium">{t.heroFeature1}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0" />
                <span className="font-medium">{t.heroFeature2}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0" />
                <span className="font-medium">{t.heroFeature3}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Real Product Photo */}
          <div className="lg:col-span-5 relative flex items-center">
            <div className="relative w-full h-full min-h-[260px] sm:min-h-[320px] lg:min-h-[400px] rounded-2xl overflow-hidden shadow-md border border-[#DFD9CA] bg-[#EDE8DC]">
              <img
                src={heroKhatImg}
                alt="Fresh Hararghe khat bundled in banana leaves"
                className="w-full h-full object-cover object-center"
                loading="eager"
                fetchPriority="high"
                decoding="async"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

              <div className="absolute top-3.5 right-3.5 flex items-center gap-2 bg-[#004D2D]/90 backdrop-blur-md p-1.5 rounded-xl border border-[#D4AF37]/50 shadow-sm">
                <img
                  src="/assets/aistudio/1793998966054_cfa561e1.jpg"
                  alt="Tacoree Hararghe"
                  loading="eager"
                  decoding="async"
                  className="w-8 h-8 rounded-lg object-cover border border-white/40"
                  referrerPolicy="no-referrer"
                />
                <img
                  src="/assets/aistudio/f7f71e07d82ded56c375e768339eb271_2_c0ec3936.jpg"
                  alt="Liyyu Hararghe"
                  loading="eager"
                  decoding="async"
                  className="w-8 h-8 rounded-lg object-cover border border-white/40"
                  referrerPolicy="no-referrer"
                />
                <div className="px-1.5 text-[10px] text-white font-medium">
                  <span className="block text-[#E8C962] font-bold">
                    {lang === 'om'
                      ? 'Harargee ➔ Finfinnee'
                      : lang === 'am'
                      ? 'ከሐረርጌ ወደ አዲስ አበባ'
                      : 'Hararghe ➔ Addis'}
                  </span>
                  <span className="text-[9px] text-white/85">6 Firii + Tacoree Kg</span>
                </div>
              </div>

              <div className="absolute bottom-3.5 left-3.5 right-3.5 text-white p-3.5 bg-black/65 backdrop-blur-md rounded-xl border border-white/15">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#E8C962] mb-0.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span>{serviceArea}</span>
                </div>
                <p className="text-xs text-white/95">{t.freshnessGuarantee}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
