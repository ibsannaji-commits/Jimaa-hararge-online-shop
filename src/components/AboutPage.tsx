import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { CheckCircle2, ShieldCheck, Lock, Mail, Award } from 'lucide-react';

interface AboutPageProps {
  lang: LanguageCode;
  onExploreProducts: () => void;
}

export const AboutPage: React.FC<AboutPageProps> = ({ lang, onExploreProducts }) => {
  const t = translations[lang];

  const serviceArea =
    lang === 'om'
      ? BUSINESS_CONFIG.serviceAreaOm
      : lang === 'am'
      ? BUSINESS_CONFIG.serviceAreaAm
      : BUSINESS_CONFIG.serviceAreaEn;

  return (
    <article className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto">
      <div className="mb-12 text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8A6D1B] uppercase tracking-wider mb-2">
          <span>{BUSINESS_CONFIG.shopName}</span>
          <span aria-hidden="true">·</span>
          <span>{serviceArea}</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1C211E] font-display mb-4 text-balance">
          {t.aboutTitle}
        </h1>
        <p className="text-base sm:text-lg text-[#4B5750] leading-relaxed">{t.aboutLead}</p>
      </div>

      <div className="mb-12 p-6 sm:p-8 bg-[#F3EFE4] rounded-3xl border border-[#DFD9CA]">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#006B3F] mb-2 font-display">
          {lang === 'om' ? 'Kaayyoo Keenya' : lang === 'am' ? 'ዓላማችን' : 'Our Zero-Inventory Model'}
        </h2>
        <p className="text-sm sm:text-base text-[#37433B] leading-relaxed">{t.aboutPurpose}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
        <div className="p-6 sm:p-8 bg-white rounded-3xl border border-[#DFD9CA] shadow-xs flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-[#EDF6F0] flex items-center justify-center text-[#006B3F] mb-4">
              <Award className="w-5 h-5" />
            </div>
            <h3 className="text-xl font-bold text-[#1C211E] font-display mb-3">{t.visionTitle}</h3>
            <p className="text-sm text-[#4B5750] leading-relaxed">{t.visionText}</p>
          </div>
          <div className="mt-6 pt-4 border-t border-[#EAE4D4] text-xs text-[#4B5750]">{serviceArea}</div>
        </div>

        <div className="p-6 sm:p-8 bg-white rounded-3xl border border-[#DFD9CA] shadow-xs">
          <div className="w-10 h-10 rounded-xl bg-[#FCF7E8] flex items-center justify-center text-[#8A6D1B] mb-4">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <h3 className="text-xl font-bold text-[#1C211E] font-display mb-3">{t.missionTitle}</h3>
          <ul className="space-y-2.5 text-xs sm:text-sm text-[#4B5750]">
            {t.missionList.map((m, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#2E8B57] shrink-0 mt-0.5" />
                <span>{m}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mb-12 p-6 sm:p-8 bg-white rounded-3xl border border-[#DFD9CA] shadow-xs">
        <h3 className="text-xl font-bold text-[#1C211E] font-display mb-4">{t.servicesTitle}</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {t.servicesList.map((service, idx) => (
            <div
              key={idx}
              className="p-4 bg-[#FAF8F2] rounded-2xl border border-[#EAE4D4] flex items-start gap-3"
            >
              <span className="text-xs font-bold text-[#8A6D1B] font-mono-numbers mt-0.5">
                0{idx + 1}.
              </span>
              <p className="text-xs sm:text-sm text-[#37433B] leading-relaxed">{service}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 7 Varieties Showcase */}
      <div className="mb-12 p-6 sm:p-8 bg-[#006B3F] text-white rounded-3xl shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-white/15">
          <div>
            <span className="text-xs font-semibold text-[#E8C962] uppercase tracking-wider block mb-1">
              {t.varietiesHeading}
            </span>
            <h3 className="text-xl sm:text-2xl font-bold font-display text-white">
              Hararghe Regional Excellence
            </h3>
          </div>
          <button
            type="button"
            onClick={onExploreProducts}
            className="px-5 py-2.5 text-xs font-bold text-[#006B3F] bg-white hover:bg-[#FAF8F2] active:scale-[0.98] rounded-xl transition-all self-start sm:self-auto whitespace-nowrap min-h-[44px]"
          >
            {t.heroCtaRetail}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs sm:text-sm font-medium">
          <div className="p-3 bg-white/10 rounded-xl">1. Shafaa Madhichoo (Firii)</div>
          <div className="p-3 bg-white/10 rounded-xl">2. Shafaa Booke (Firii)</div>
          <div className="p-3 bg-white/10 rounded-xl">3. Tacoree (Kg)</div>
          <div className="p-3 bg-white/10 rounded-xl">4. Galamsoo (Firii)</div>
          <div className="p-3 bg-white/10 rounded-xl">5. Liyyu (Firii)</div>
          <div className="p-3 bg-white/10 rounded-xl">6. Maxxagasha (Firii)</div>
          <div className="p-3 bg-white/10 rounded-xl">7. Niqili (Firii)</div>
        </div>
      </div>

      <div className="p-6 bg-[#F3EFE4] rounded-2xl border border-[#DFD9CA] text-center">
        <div className="text-xs text-[#4B5750] mb-1">{t.businessOwnerLabel}</div>
        <div className="text-lg font-bold text-[#1C211E] font-display mb-2">
          {BUSINESS_CONFIG.ownerName}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-[#1C211E] mb-3">
          <span className="inline-flex items-center gap-1.5 text-[#4B5750]">
            <Lock className="w-3.5 h-3.5 text-[#8A6D1B]" />
            <span>{t.contactViaCoinsNotice}</span>
          </span>
          <span className="text-[#8A978E]">·</span>
          <a href={`mailto:${BUSINESS_CONFIG.email}`} className="flex items-center gap-1.5 font-mono-numbers hover:underline text-[#006B3F]">
            <Mail className="w-3.5 h-3.5 text-[#8A6D1B]" />
            <span>{BUSINESS_CONFIG.email}</span>
          </a>
        </div>

        <p className="text-xs text-[#4B5750] italic max-w-xl mx-auto">"{t.businessMotto}"</p>
      </div>
    </article>
  );
};
