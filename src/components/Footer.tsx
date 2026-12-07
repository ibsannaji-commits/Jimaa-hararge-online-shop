import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { AppTab } from './Header';
import { Lock, Mail, MessageSquare, MapPin, Shield } from 'lucide-react';

interface FooterProps {
  lang: LanguageCode;
  onNavigate: (tab: AppTab) => void;
  onOpenCoinTerms?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ lang, onNavigate, onOpenCoinTerms }) => {
  const t = translations[lang];

  return (
    <footer className="bg-[#143521] text-[#d6e3d9] border-t border-[#0b1f13] mt-16 pb-20 md:pb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          <div className="md:col-span-2 space-y-3">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold font-display text-white tracking-tight">
                {BUSINESS_CONFIG.shopName}
              </span>
              <span className="text-xs font-semibold text-[#f0d494] uppercase tracking-wider">
                Finfinnee
              </span>
            </div>
            <p className="text-xs text-[#a2b4a7] max-w-sm leading-relaxed">
              {lang === 'om'
                ? 'Gabaa dijitaalaa zero-inventory dhiyeessitoota Harargee, daldaltoota jumlaa (B2B), bakka bu\'oota fi maamiltoota Finfinnee (B2C) walqunnamsiisu.'
                : lang === 'am'
                ? 'የሐረርጌ ጫት አቅራቢዎችን፣ ወኪሎችን፣ የጅምላ ገዢዎችን (B2B) እና የግል ደንበኞችን (B2C) በአዲስ አበባ የሚያገናኝ ዲጂታል ገበያ።'
                : 'Zero-inventory digital marketplace connecting Hararghe suppliers, agents, B2B wholesalers, and retail customers across Addis Ababa.'}
            </p>
            <div className="pt-2 text-xs text-[#f0d494]">
              <strong>{t.businessOwnerLabel}:</strong> {BUSINESS_CONFIG.ownerName}
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3 font-display">
              {lang === 'om' ? 'Kutaalee Website' : lang === 'am' ? 'የገጽ ክፍሎች' : 'Marketplace'}
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button onClick={() => onNavigate('retail')} className="hover:text-white transition-colors">
                  {t.navRetail}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('wholesale')} className="hover:text-white transition-colors">
                  {t.navWholesale}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('basmati')} className="hover:text-[#f0d494] transition-colors">
                  {t.navBasmati}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('directory')} className="hover:text-[#f0d494] transition-colors">
                  {t.dailyPriceBoardTitle} & {t.navDirectory}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('live')} className="hover:text-[#f0d494] transition-colors font-semibold">
                  {t.navLive} ({t.livePageTitle})
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('p2p')} className="hover:text-white transition-colors">
                  {t.navP2P}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('plans')} className="hover:text-[#f0d494] transition-colors font-semibold">
                  {t.navPlans}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('portal')} className="hover:text-white transition-colors">
                  {t.navPortal}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('about')} className="hover:text-white transition-colors">
                  {t.navAbout}
                </button>
              </li>
              <li>
                <button onClick={() => onNavigate('contact')} className="hover:text-white transition-colors">
                  {t.navContact}
                </button>
              </li>
              <li>
                <button
                  onClick={() => onNavigate('admin')}
                  className="hover:text-[#f0d494] transition-colors flex items-center gap-1 text-[#d6e3d9]"
                >
                  <Shield className="w-3 h-3 text-[#f0d494]" />
                  <span>{t.navAdmin}</span>
                </button>
              </li>
              {onOpenCoinTerms && (
                <li>
                  <button
                    onClick={onOpenCoinTerms}
                    className="hover:text-[#f0d494] transition-colors text-[#f0d494]/90 underline"
                  >
                    {t.coinTermsTitle}
                  </button>
                </li>
              )}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3 font-display">
              {t.navContact}
            </h4>
            <ul className="space-y-2.5 text-xs text-[#b8c9bd]">
              <li className="flex items-start gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-[#f0d494] shrink-0 mt-0.5" />
                <button
                  type="button"
                  onClick={() => onNavigate('directory')}
                  className="text-left hover:text-white underline"
                >
                  {t.chatSellerBtn} ({t.coinsLabel})
                </button>
              </li>
              <li className="flex items-start gap-2 text-[11px] text-[#a2b4a7]">
                <Lock className="w-3.5 h-3.5 text-[#f0d494] shrink-0 mt-0.5" />
                <span>{t.contactViaCoinsNotice}</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#f0d494] shrink-0" />
                <a href={`mailto:${BUSINESS_CONFIG.email}`} className="hover:text-white">
                  {BUSINESS_CONFIG.email}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#f0d494] shrink-0" />
                <span>{BUSINESS_CONFIG.serviceAreaEn}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#87998c]">
          <p>
            © {new Date().getFullYear()} {BUSINESS_CONFIG.shopName} — {BUSINESS_CONFIG.ownerName}. All rights reserved.
          </p>
          <p className="text-[11px]">{t.businessMotto}</p>
        </div>
      </div>
    </footer>
  );
};
