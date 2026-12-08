import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { AppTab } from './Header';
import { PWAInstallButton } from './PWAInstallControls';
import { Lock, Mail, MessageSquare, MapPin, Shield } from 'lucide-react';

interface FooterProps {
  lang: LanguageCode;
  onNavigate: (tab: AppTab) => void;
  onOpenCoinTerms?: () => void;
  onOpenLegal?: (docTab: 'terms' | 'privacy') => void;
}

export const Footer: React.FC<FooterProps> = ({
  lang,
  onNavigate,
  onOpenCoinTerms,
  onOpenLegal,
}) => {
  const t = translations[lang];

  return (
    <footer className="bg-[#006B3F] text-[#EDF5F0] border-t border-[#004D2D] mt-16 pb-20 md:pb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-12">
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-3">
              <img
                src="/icon.svg"
                alt="Jimaa Hararge"
                width={44}
                height={44}
                loading="lazy"
                className="w-11 h-11 rounded-xl border border-[#D4AF37]/80 shrink-0"
              />
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold font-display text-white tracking-tight">
                    {BUSINESS_CONFIG.shopName}
                  </span>
                  <span className="text-xs font-semibold text-[#E8C962] uppercase tracking-wider">
                    Finfinnee
                  </span>
                </div>
                <p className="text-[11px] text-[#CBE2D5]">
                  {lang === 'om'
                    ? BUSINESS_CONFIG.taglineOm
                    : lang === 'am'
                    ? BUSINESS_CONFIG.taglineAm
                    : BUSINESS_CONFIG.taglineEn}
                </p>
              </div>
            </div>

            <p className="text-xs text-[#D6EAE0] max-w-sm leading-relaxed">
              {lang === 'om'
                ? 'Gabaa dijitaalaa zero-inventory dhiyeessitoota Harargee, daldaltoota jumlaa (B2B), bakka bu\'oota fi maamiltoota Finfinnee (B2C) walqunnamsiisu.'
                : lang === 'am'
                ? 'የሐረርጌ ጫት አቅራቢዎችን፣ ወኪሎችን፣ የጅምላ ገዢዎችን (B2B) እና የግል ደንበኞችን (B2C) በአዲስ አበባ የሚያገናኝ ዲጂታል ገበያ።'
                : 'Zero-inventory digital marketplace connecting Hararghe suppliers, agents, B2B wholesalers, and retail customers across Addis Ababa.'}
            </p>

            <div className="pt-1 text-xs text-[#E8C962]">
              <strong>{t.businessOwnerLabel}:</strong> {BUSINESS_CONFIG.ownerName}
            </div>

            {/* Installable Web App prompt (No App Store / Google Play badges) */}
            <div className="pt-2">
              <PWAInstallButton lang={lang} />
            </div>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3 font-display">
              {lang === 'om' ? 'Kutaalee Website' : lang === 'am' ? 'የገጽ ክፍሎች' : 'Marketplace'}
            </h4>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => onNavigate('retail')} className="hover:text-white transition-colors">
                  {t.navRetail}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('wholesale')} className="hover:text-white transition-colors">
                  {t.navWholesale}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('basmati')} className="hover:text-[#E8C962] transition-colors">
                  {t.navBasmati}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('directory')} className="hover:text-[#E8C962] transition-colors">
                  {t.dailyPriceBoardTitle} &amp; {t.navDirectory}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('live')} className="hover:text-[#E8C962] transition-colors font-semibold">
                  {t.navLive} ({t.livePageTitle})
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('p2p')} className="hover:text-white transition-colors">
                  {t.navP2P}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('plans')} className="hover:text-[#E8C962] transition-colors font-semibold">
                  {t.navPlans}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('portal')} className="hover:text-white transition-colors">
                  {t.navPortal}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('about')} className="hover:text-white transition-colors">
                  {t.navAbout}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('contact')} className="hover:text-white transition-colors">
                  {t.navContact}
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-[#E8C962] transition-colors flex items-center gap-1 text-[#EDF5F0]"
                >
                  <Shield className="w-3 h-3 text-[#E8C962]" />
                  <span>{t.navAdmin}</span>
                </button>
              </li>
              {onOpenCoinTerms && (
                <li>
                  <button
                    type="button"
                    onClick={onOpenCoinTerms}
                    className="hover:text-[#E8C962] transition-colors text-[#E8C962] underline"
                  >
                    {t.coinTermsTitle}
                  </button>
                </li>
              )}
              {onOpenLegal && (
                <>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenLegal('terms')}
                      className="hover:text-[#E8C962] transition-colors text-[#EDF5F0] underline"
                    >
                      {lang === 'om'
                        ? 'Seera fi Haalduree (DRAFT)'
                        : lang === 'am'
                        ? 'የአገልግሎት ውል (DRAFT)'
                        : 'Terms & Conditions (DRAFT)'}
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onOpenLegal('privacy')}
                      className="hover:text-[#E8C962] transition-colors text-[#EDF5F0] underline"
                    >
                      {lang === 'om'
                        ? 'Imaammata Mateenyaa (DRAFT)'
                        : lang === 'am'
                        ? 'የግላዊነት ፖሊሲ (DRAFT)'
                        : 'Privacy Policy (DRAFT)'}
                    </button>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3 font-display">
              {t.navContact}
            </h4>
            <ul className="space-y-2.5 text-xs text-[#D6EAE0]">
              <li className="flex items-start gap-2">
                <MessageSquare className="w-3.5 h-3.5 text-[#E8C962] shrink-0 mt-0.5" />
                <button
                  type="button"
                  onClick={() => onNavigate('directory')}
                  className="text-left hover:text-white underline"
                >
                  {t.chatSellerBtn} ({t.coinsLabel})
                </button>
              </li>
              <li className="flex items-start gap-2 text-[11px] text-[#CBE2D5]">
                <Lock className="w-3.5 h-3.5 text-[#E8C962] shrink-0 mt-0.5" />
                <span>{t.contactViaCoinsNotice}</span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="w-3.5 h-3.5 text-[#E8C962] shrink-0" />
                <a href={`mailto:${BUSINESS_CONFIG.email}`} className="hover:text-white">
                  {BUSINESS_CONFIG.email}
                </a>
              </li>
              <li className="flex items-center gap-2">
                <MapPin className="w-3.5 h-3.5 text-[#E8C962] shrink-0" />
                <span>{BUSINESS_CONFIG.serviceAreaEn}</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-8 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#CBE2D5]">
          <p>
            © {new Date().getFullYear()} {BUSINESS_CONFIG.shopName} — {BUSINESS_CONFIG.ownerName}.
          </p>
          <p className="text-[11px] text-[#E8C962]">{t.businessMotto}</p>
        </div>
      </div>
    </footer>
  );
};
