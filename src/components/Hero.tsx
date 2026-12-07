import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { ArrowRight, MapPin, CheckCircle2, Building2 } from 'lucide-react';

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
    <section className="relative overflow-hidden bg-[#f4f1ea] border-b border-[#e6dfd1]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Column: Copy & Actions */}
          <div className="lg:col-span-7 flex flex-col justify-center">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#143521] tracking-wider uppercase mb-3">
              <span className="w-2 h-2 rounded-full bg-[#c2953e]"></span>
              <span>{t.heroBadge}</span>
              <span aria-hidden="true" className="text-[#a4b0a7]">·</span>
              <span className="text-[#59665c] font-normal">{serviceArea}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight text-[#143521] font-display leading-[1.15] mb-4 text-balance">
              {t.heroTitle}
            </h1>

            <p className="text-sm sm:text-base lg:text-lg text-[#4f5c51] leading-relaxed mb-7 max-w-2xl">
              {t.heroSubtitle}
            </p>

            {/* CTAs: B2C Retail, B2B Wholesale, Inquiry */}
            <div className="flex flex-wrap items-center gap-3 mb-8">
              <button
                onClick={onExploreRetail}
                className="flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#143521] hover:bg-[#0c2416] active:scale-[0.98] rounded-xl transition-all shadow-sm group whitespace-nowrap min-h-[44px]"
              >
                <span>{t.heroCtaRetail}</span>
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
              </button>

              <button
                onClick={onExploreWholesale}
                className="flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#143521] bg-[#f7edd6] hover:bg-[#f0e0ba] border border-[#dfc383] active:scale-[0.98] rounded-xl transition-all shadow-xs whitespace-nowrap min-h-[44px]"
              >
                <Building2 className="w-4 h-4 text-[#9a6f1e]" />
                <span>{t.heroCtaWholesale}</span>
              </button>

              <button
                onClick={onInquire}
                className="flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#143521] bg-white hover:bg-[#f8f6f0] border border-[#d6cec0] active:scale-[0.98] rounded-xl transition-all shadow-xs whitespace-nowrap min-h-[44px]"
              >
                <span>{t.heroCtaInquire}</span>
              </button>
            </div>

            {/* Proof points */}
            <div className="pt-5 border-t border-[#dfd7c7] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#4a574d]">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#256338] shrink-0" />
                <span className="font-medium">{t.heroFeature1}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#256338] shrink-0" />
                <span className="font-medium">{t.heroFeature2}</span>
              </div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#256338] shrink-0" />
                <span className="font-medium">{t.heroFeature3}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Visual Card */}
          <div className="lg:col-span-5 relative flex items-center">
            <div className="relative w-full h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden shadow-md border border-[#dfd7c7] bg-[#e8e2d4]">
              <img
                src="/src/assets/images/hero_hararghe_khat_1793212059551.jpg"
                alt="Fresh Hararghe khat bundled in banana leaves"
                className="w-full h-full object-cover object-center"
                loading="eager"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent"></div>

              <div className="absolute top-4 right-4 flex items-center gap-2 bg-black/55 backdrop-blur-md p-1.5 rounded-xl border border-white/20 shadow-sm">
                <img
                  src="/assets/aistudio/1793998966054_cfa561e1.jpg"
                  alt="Tacoree Hararghe"
                  className="w-9 h-9 rounded-lg object-cover border border-white/40"
                  referrerPolicy="no-referrer"
                />
                <img
                  src="/assets/aistudio/f7f71e07d82ded56c375e768339eb271_2_c0ec3936.jpg"
                  alt="Liyyu Hararghe"
                  className="w-9 h-9 rounded-lg object-cover border border-white/40"
                  referrerPolicy="no-referrer"
                />
                <div className="px-2 text-[10px] text-white font-medium pr-1">
                  <span className="block text-[#f0d494] font-bold">
                    {lang === 'om' ? 'Harargee ➔ Finfinnee' : lang === 'am' ? 'ከሐረርጌ ወደ አዲስ አበባ' : 'Direct Hararghe'}
                  </span>
                  <span className="text-[9px] text-white/80">6 Firii + Tacoree Kg</span>
                </div>
              </div>

              <div className="absolute bottom-4 left-4 right-4 text-white p-3.5 bg-black/55 backdrop-blur-md rounded-xl border border-white/20">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#f0d494] mb-0.5">
                  <MapPin className="w-3.5 h-3.5" />
                  <span>{serviceArea}</span>
                </div>
                <p className="text-xs text-white/90">{t.freshnessGuarantee}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
