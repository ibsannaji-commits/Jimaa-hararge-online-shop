import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { PWAInstallButton } from './PWAInstallControls';
import { MessageCircle, Shield, UserCheck, LogIn, Coins, Radio, Crown } from 'lucide-react';

export type AppTab =
  | 'retail'
  | 'wholesale'
  | 'basmati'
  | 'directory'
  | 'live'
  | 'p2p'
  | 'plans'
  | 'about'
  | 'contact'
  | 'portal'
  | 'admin';

interface HeaderProps {
  currentTab: AppTab;
  setCurrentTab: (tab: AppTab) => void;
  lang: LanguageCode;
  setLang: (lang: LanguageCode) => void;
  onOpenOrderModal: () => void;
  onOpenWallet: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  setCurrentTab,
  lang,
  setLang,
  onOpenOrderModal,
  onOpenWallet,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, coinBalance, effectiveRole, isSuperAdmin } = useAuth();

  const roleShortLabel =
    effectiveRole === 'super_admin'
      ? 'Admin'
      : effectiveRole === 'supplier'
      ? 'Supplier'
      : effectiveRole === 'agent'
      ? 'Agent'
      : effectiveRole === 'peer_seller'
      ? 'Seller'
      : effectiveRole === 'b2b_customer'
      ? 'B2B'
      : effectiveRole === 'b2c_customer'
      ? 'B2C'
      : null;

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F2]/95 backdrop-blur-md border-b border-[#DFD9CA] transition-all">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 min-h-16 sm:h-20 py-2 sm:py-0">
          {/* Zone 1: Brand Lockup */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setCurrentTab('retail')}
              className="flex items-center gap-2.5 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#006B3F] rounded-lg min-h-[44px]"
            >
              <img
                src="/icon.svg"
                alt="Jimaa Hararge"
                width={36}
                height={36}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg shrink-0 border border-[#D4AF37]/60"
              />
              <span className="text-base sm:text-xl font-bold tracking-tight text-[#006B3F] font-display whitespace-nowrap">
                {BUSINESS_CONFIG.shopName}
              </span>
            </button>
          </div>

          {/* Zone 2: Desktop Single-Line Navigation (all existing routes preserved) */}
          <nav className="hidden md:flex items-center gap-3 lg:gap-4 text-xs lg:text-[13px] font-medium text-[#37433B] overflow-x-auto">
            <button
              type="button"
              onClick={() => setCurrentTab('retail')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'retail'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.navRetail}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('wholesale')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'wholesale'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.navWholesale}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('basmati')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'basmati'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.navBasmati}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('directory')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'directory'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.dailyPriceBoardTitle}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('live')}
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'live'
                  ? 'text-[#991B1B] font-bold border-b-2 border-[#991B1B]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-[#991B1B]" />
              <span>{t.navLive}</span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('p2p')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'p2p'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.navP2P}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('plans')}
              className={`flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'plans'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-[#8A6D1B]" />
              <span>{t.navPlans}</span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('about')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'about'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.navAbout}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('contact')}
              className={`whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'contact'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {t.navContact}
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('portal')}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'portal'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              {firebaseUser ? (
                <UserCheck className="w-3.5 h-3.5 text-[#2E8B57]" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-[#4B5750]" />
              )}
              <span>
                {roleShortLabel
                  ? `${profile?.account.displayName.split(' ')[0] || 'Account'} (${roleShortLabel})`
                  : t.navPortal}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setCurrentTab('admin')}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors py-1.5 ${
                currentTab === 'admin'
                  ? 'text-[#006B3F] font-bold border-b-2 border-[#006B3F]'
                  : isSuperAdmin
                  ? 'text-[#006B3F] font-semibold'
                  : 'hover:text-[#006B3F]'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-[#8A6D1B]" />
              <span>{t.navAdmin}</span>
            </button>
          </nav>

          {/* Zone 3: Language Switcher, Wallet, Install Prompt & Primary CTA */}
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 max-w-full">
            {firebaseUser && (
              <button
                type="button"
                onClick={onOpenWallet}
                className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#1C211E] bg-[#FFFDF5] hover:bg-[#F5EED6] border border-[#D4AF37] rounded-lg transition-colors whitespace-nowrap min-h-[40px]"
                title={t.walletTitle}
              >
                <Coins className="w-3.5 h-3.5 text-[#8A6D1B] shrink-0" />
                <span className="font-mono-numbers">{coinBalance}</span>
                <span className="hidden xl:inline">{t.coinsLabel}</span>
              </button>
            )}

            <div className="flex items-center bg-[#EFECE1] p-0.5 rounded-lg border border-[#DFD9CA]">
              <button
                type="button"
                onClick={() => setLang('om')}
                className={`px-2 py-1 text-[10px] sm:text-[11px] font-semibold rounded transition-colors whitespace-nowrap min-h-[34px] ${
                  lang === 'om'
                    ? 'bg-white text-[#006B3F] shadow-xs'
                    : 'text-[#4B5750] hover:text-[#006B3F]'
                }`}
                title="Afaan Oromoo"
              >
                <span className="sm:hidden">OM</span>
                <span className="hidden sm:inline">Oromoo</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('am')}
                className={`px-2 py-1 text-[10px] sm:text-[11px] font-semibold rounded transition-colors whitespace-nowrap min-h-[34px] ${
                  lang === 'am'
                    ? 'bg-white text-[#006B3F] shadow-xs'
                    : 'text-[#4B5750] hover:text-[#006B3F]'
                }`}
                title="አማርኛ"
              >
                <span className="sm:hidden">አማ</span>
                <span className="hidden sm:inline">አማርኛ</span>
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2 py-1 text-[10px] sm:text-[11px] font-semibold rounded transition-colors whitespace-nowrap min-h-[34px] ${
                  lang === 'en'
                    ? 'bg-white text-[#006B3F] shadow-xs'
                    : 'text-[#4B5750] hover:text-[#006B3F]'
                }`}
                title="English"
              >
                EN
              </button>
            </div>

            <div className="hidden sm:block">
              <PWAInstallButton lang={lang} compact />
            </div>

            <button
              type="button"
              onClick={onOpenOrderModal}
              className="flex items-center gap-1 sm:gap-1.5 px-3 sm:px-4 py-2 text-[11px] sm:text-xs font-semibold text-white bg-[#006B3F] hover:bg-[#005230] active:scale-[0.98] rounded-xl transition-all shadow-xs whitespace-nowrap min-h-[40px]"
            >
              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#D4AF37] shrink-0" />
              <span className="hidden lg:inline">{t.heroCtaOrderNow}</span>
              <span className="lg:hidden">
                {lang === 'om' ? 'Ajaja amma' : lang === 'am' ? 'ይዘዙ' : 'Order'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
