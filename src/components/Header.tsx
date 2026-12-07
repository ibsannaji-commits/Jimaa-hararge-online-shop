import React from 'react';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { LanguageCode } from '../types';
import { useAuth } from '../contexts/AuthContext';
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

  const tagline =
    lang === 'om'
      ? BUSINESS_CONFIG.taglineOm
      : lang === 'am'
      ? BUSINESS_CONFIG.taglineAm
      : BUSINESS_CONFIG.taglineEn;

  const roleShortLabel =
    effectiveRole === 'super_admin'
      ? 'Super Admin'
      : effectiveRole === 'supplier'
      ? 'Supplier'
      : effectiveRole === 'agent'
      ? 'Agent'
      : effectiveRole === 'peer_seller'
      ? 'Peer Seller'
      : effectiveRole === 'b2b_customer'
      ? 'B2B'
      : effectiveRole === 'b2c_customer'
      ? 'B2C'
      : null;

  return (
    <header className="sticky top-0 z-40 bg-[#fcfbf9]/95 backdrop-blur-md border-b border-[#e8e2d5] transition-all">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 min-h-16 sm:h-20 py-2 sm:py-0">
          {/* Zone 1: Brand Title */}
          <div className="flex items-center gap-2 min-w-0 shrink">
            <button
              onClick={() => setCurrentTab('retail')}
              className="text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-[#143521] rounded min-w-0"
            >
              <div className="flex items-baseline gap-2">
                <span className="text-base sm:text-2xl font-bold tracking-tight text-[#143521] font-display whitespace-nowrap">
                  {BUSINESS_CONFIG.shopName}
                </span>
                <span className="hidden sm:inline-block text-[11px] font-semibold text-[#c2953e] uppercase tracking-wider">
                  Hararghe
                </span>
              </div>
              <p className="text-[11px] text-[#637267] hidden lg:block whitespace-nowrap">
                {tagline}
              </p>
            </button>
          </div>

          {/* Zone 2: Desktop Single-Line Navigation */}
          <nav className="hidden md:flex items-center gap-3.5 lg:gap-5 text-xs lg:text-sm font-medium text-[#465348] overflow-x-auto">
            <button
              onClick={() => setCurrentTab('retail')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'retail'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.navRetail}
            </button>

            <button
              onClick={() => setCurrentTab('wholesale')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'wholesale'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.navWholesale}
            </button>

            <button
              onClick={() => setCurrentTab('basmati')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'basmati'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.navBasmati}
            </button>

            <button
              onClick={() => setCurrentTab('directory')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'directory'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.dailyPriceBoardTitle}
            </button>

            <button
              onClick={() => setCurrentTab('live')}
              className={`flex items-center gap-1 whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'live'
                  ? 'text-[#991b1b] font-bold border-b-2 border-[#991b1b]'
                  : 'hover:text-[#143521]'
              }`}
            >
              <Radio className="w-3.5 h-3.5 text-[#991b1b]" />
              <span>{t.navLive}</span>
            </button>

            <button
              onClick={() => setCurrentTab('p2p')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'p2p'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.navP2P}
            </button>

            <button
              onClick={() => setCurrentTab('plans')}
              className={`flex items-center gap-1 whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'plans'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              <Crown className="w-3.5 h-3.5 text-[#c2953e]" />
              <span>{t.navPlans}</span>
            </button>

            <button
              onClick={() => setCurrentTab('about')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'about'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.navAbout}
            </button>

            <button
              onClick={() => setCurrentTab('contact')}
              className={`whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'contact'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {t.navContact}
            </button>

            <button
              onClick={() => setCurrentTab('portal')}
              className={`flex items-center gap-1.5 whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'portal'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : 'hover:text-[#143521]'
              }`}
            >
              {firebaseUser ? (
                <UserCheck className="w-3.5 h-3.5 text-[#256338]" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-[#5b695e]" />
              )}
              <span>
                {roleShortLabel ? `${profile?.account.displayName.split(' ')[0] || 'Account'} (${roleShortLabel})` : t.navPortal}
              </span>
            </button>

            <button
              onClick={() => setCurrentTab('admin')}
              className={`flex items-center gap-1.5 whitespace-nowrap transition-colors py-1.5 ${
                currentTab === 'admin'
                  ? 'text-[#143521] font-bold border-b-2 border-[#143521]'
                  : isSuperAdmin
                  ? 'text-[#143521] font-semibold'
                  : 'hover:text-[#143521]'
              }`}
            >
              <Shield className="w-3.5 h-3.5 text-[#c2953e]" />
              <span>{t.navAdmin}</span>
            </button>
          </nav>

          {/* Zone 3: Language Switcher + Wallet Balance + Primary CTA */}
          <div className="flex flex-wrap items-center justify-end gap-1.5 sm:gap-2.5 shrink-0 max-w-full">
            {firebaseUser && (
              <button
                type="button"
                onClick={onOpenWallet}
                className="flex items-center gap-1 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-bold text-[#143521] bg-[#fdf8ec] hover:bg-[#f7eccd] border border-[#e5c987] rounded-lg transition-colors whitespace-nowrap"
                title={t.walletTitle}
              >
                <Coins className="w-3.5 h-3.5 text-[#c2953e] shrink-0" />
                <span className="font-mono-numbers">{coinBalance}</span>
                <span className="hidden sm:inline">{t.coinsLabel}</span>
              </button>
            )}

            <div className="flex items-center bg-[#f1ede4] p-0.5 rounded-lg border border-[#e5dfd1]">
              <button
                onClick={() => setLang('om')}
                className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                  lang === 'om'
                    ? 'bg-white text-[#143521] shadow-xs'
                    : 'text-[#637267] hover:text-[#143521]'
                }`}
                title="Afaan Oromoo"
              >
                <span className="sm:hidden">OM</span>
                <span className="hidden sm:inline">Oromoo</span>
              </button>
              <button
                onClick={() => setLang('am')}
                className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                  lang === 'am'
                    ? 'bg-white text-[#143521] shadow-xs'
                    : 'text-[#637267] hover:text-[#143521]'
                }`}
                title="አማርኛ"
              >
                <span className="sm:hidden">አማ</span>
                <span className="hidden sm:inline">አማርኛ</span>
              </button>
              <button
                onClick={() => setLang('en')}
                className={`px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-white text-[#143521] shadow-xs'
                    : 'text-[#637267] hover:text-[#143521]'
                }`}
                title="English"
              >
                EN
              </button>
            </div>

            <button
              onClick={onOpenOrderModal}
              className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white bg-[#143521] hover:bg-[#0e2718] active:scale-[0.98] rounded-lg transition-all shadow-xs whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#89e09d] shrink-0" />
              <span className="hidden sm:inline">{t.orderWhatsApp}</span>
              <span className="sm:hidden">
                {lang === 'om' ? 'Ajaji' : lang === 'am' ? 'ይዘዙ' : 'Order'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};
