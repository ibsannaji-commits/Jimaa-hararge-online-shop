/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { LanguageCode, OrderType, Product } from './types';
import { fetchMarketplaceProducts } from './services/marketplaceService';
import { testFirebaseConnection } from './lib/firebase';
import { useAuth } from './contexts/AuthContext';
import { Header, AppTab } from './components/Header';
import { Hero } from './components/Hero';
import { ShopPage } from './components/ShopPage';
import { Footer } from './components/Footer';
import { OfflineIndicator } from './components/PWAInstallControls';
import { WalletModalTab } from './components/CoinWalletModal';
import { Store, Building2, ShoppingBag, UserCheck, TrendingUp, Shield, Leaf, Radio, Crown } from 'lucide-react';

// Code-split secondary pages and modals for fast 3G initial load
const AboutPage = lazy(() => import('./components/AboutPage').then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => import('./components/ContactPage').then((m) => ({ default: m.ContactPage })));
const MarketplacePortal = lazy(() =>
  import('./components/MarketplacePortal').then((m) => ({ default: m.MarketplacePortal }))
);
const AdminDashboard = lazy(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const P2PMarketplacePage = lazy(() =>
  import('./components/P2PMarketplacePage').then((m) => ({ default: m.P2PMarketplacePage }))
);
const BasmatiPage = lazy(() =>
  import('./components/BasmatiPage').then((m) => ({ default: m.BasmatiPage }))
);
const DirectoryBoardPage = lazy(() =>
  import('./components/DirectoryBoardPage').then((m) => ({ default: m.DirectoryBoardPage }))
);
const LiveEventsPage = lazy(() =>
  import('./components/LiveEventsPage').then((m) => ({ default: m.LiveEventsPage }))
);
const PlansPage = lazy(() =>
  import('./components/PlansPage').then((m) => ({ default: m.PlansPage }))
);
const OrderInquiryModal = lazy(() =>
  import('./components/OrderInquiryModal').then((m) => ({ default: m.OrderInquiryModal }))
);
const CoinWalletModal = lazy(() =>
  import('./components/CoinWalletModal').then((m) => ({ default: m.CoinWalletModal }))
);
const LegalPagesModal = lazy(() =>
  import('./components/LegalPagesModal').then((m) => ({ default: m.LegalPagesModal }))
);

function RouteLoadingFallback({ lang }: { lang: LanguageCode }) {
  return (
    <div className="py-20 text-center px-4">
      <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
      <p className="text-xs text-[#4B5750]">
        {lang === 'om' ? "Fe'aa jira..." : lang === 'am' ? 'በመጫን ላይ...' : 'Loading page...'}
      </p>
    </div>
  );
}

export default function App() {
  const { profile } = useAuth();
  const [currentTab, setCurrentTab] = useState<AppTab>('retail');
  const [lang, setLang] = useState<LanguageCode>('om');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncedLangUid, setSyncedLangUid] = useState<string | null>(null);

  useEffect(() => {
    const uid = profile?.account.uid || null;
    const pref = profile?.account.preferredLang;
    if (uid && pref && uid !== syncedLangUid) {
      setLang(pref);
      setSyncedLangUid(uid);
    } else if (!uid && syncedLangUid) {
      setSyncedLangUid(null);
    }
  }, [profile?.account.uid, profile?.account.preferredLang, syncedLangUid]);

  // Order modal state
  const [orderModalOpen, setOrderModalOpen] = useState(false);
  const [selectedProductForOrder, setSelectedProductForOrder] = useState<Product | null>(null);
  const [selectedOrderType, setSelectedOrderType] = useState<OrderType>('b2c');
  const [selectedOrderChannel, setSelectedOrderChannel] = useState<'WEBSITE' | 'WHATSAPP'>('WEBSITE');
  const [selectedInitialQty, setSelectedInitialQty] = useState<number | undefined>(undefined);
  const [selectedLiveEventId, setSelectedLiveEventId] = useState<string | null>(null);

  // Coins Wallet & Draft Terms modal state
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [walletModalTab, setWalletModalTab] = useState<WalletModalTab>('wallet');
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<'terms' | 'privacy'>('terms');

  const openWalletModal = (tab: WalletModalTab = 'wallet') => {
    setWalletModalTab(tab);
    setWalletModalOpen(true);
  };

  const openLegalModal = (tab: 'terms' | 'privacy' = 'terms') => {
    setLegalModalTab(tab);
    setLegalModalOpen(true);
  };

  const loadProducts = async () => {
    try {
      const data = await fetchMarketplaceProducts();
      setProducts(data);
    } catch (e) {
      console.error('Failed to load products:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    testFirebaseConnection();
    loadProducts();
  }, []);

  const handleOpenOrderModal = (
    product?: Product,
    orderType: OrderType = 'b2c',
    preferredChannel: 'WEBSITE' | 'WHATSAPP' = 'WEBSITE',
    initialQty?: number,
    liveEventId?: string | null
  ) => {
    if (product) {
      setSelectedProductForOrder(product);
      setSelectedOrderType(orderType);
      setSelectedInitialQty(initialQty);
    } else if (products.length > 0) {
      const defaultFresh = products.find((p) => p.category !== 'basmati') || products[0];
      setSelectedProductForOrder(defaultFresh);
      setSelectedOrderType(currentTab === 'wholesale' ? 'b2b' : 'b2c');
      setSelectedInitialQty(undefined);
    }
    setSelectedLiveEventId(liveEventId ?? null);
    setSelectedOrderChannel(preferredChannel);
    setOrderModalOpen(true);
  };

  const scrollToCatalog = () => {
    const el = document.getElementById('catalog');
    el?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF8F2] text-[#1C211E] pb-16 md:pb-0">
      <Header
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        lang={lang}
        setLang={setLang}
        onOpenOrderModal={() => handleOpenOrderModal()}
        onOpenWallet={() => openWalletModal('wallet')}
      />

      <OfflineIndicator lang={lang} />

      <main className="flex-1">
        {(currentTab === 'retail' || currentTab === 'wholesale') && (
          <>
            <Hero
              lang={lang}
              onExploreRetail={() => {
                setCurrentTab('retail');
                setTimeout(scrollToCatalog, 50);
              }}
              onExploreWholesale={() => {
                setCurrentTab('wholesale');
                setTimeout(scrollToCatalog, 50);
              }}
              onInquire={() => handleOpenOrderModal()}
            />
            <div id="catalog">
              {loading ? (
                <div className="py-24 text-center">
                  <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                  <p className="text-xs text-[#4B5750]">
                    {lang === 'om'
                      ? "Oomisha fe'aa jira..."
                      : lang === 'am'
                      ? 'ምርቶችን በመጫን ላይ...'
                      : 'Loading marketplace catalog...'}
                  </p>
                </div>
              ) : (
                <ShopPage
                  products={products}
                  lang={lang}
                  mode={currentTab === 'wholesale' ? 'wholesale' : 'retail'}
                  onModeChange={(m) => setCurrentTab(m)}
                  onSelectProductForOrder={(prod, ordType, ch) => handleOpenOrderModal(prod, ordType, ch)}
                  onOpenPortal={() => setCurrentTab('portal')}
                  onOpenBasmati={() => {
                    setCurrentTab('basmati');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  onOpenDirectory={() => setCurrentTab('directory')}
                  onOpenBuyCoins={() => openWalletModal('buy')}
                />
              )}
            </div>
          </>
        )}

        <Suspense fallback={<RouteLoadingFallback lang={lang} />}>
          {currentTab === 'basmati' && (
            <BasmatiPage
              products={products}
              lang={lang}
              onSelectProductForOrder={(prod, ordType, ch, qty) =>
                handleOpenOrderModal(prod, ordType, ch, qty)
              }
              onOpenPortal={() => setCurrentTab('portal')}
              onOpenDirectory={() => setCurrentTab('directory')}
              onOpenBuyCoins={() => openWalletModal('buy')}
            />
          )}

          {currentTab === 'directory' && (
            <DirectoryBoardPage
              lang={lang}
              products={products}
              onSelectProductForOrder={(prod, ordType, ch) =>
                handleOpenOrderModal(prod, ordType, ch)
              }
              onOpenPortal={() => setCurrentTab('portal')}
              onOpenBuyCoins={() => openWalletModal('buy')}
            />
          )}

          {currentTab === 'live' && (
            <LiveEventsPage
              products={products}
              lang={lang}
              onSelectProductForOrder={(prod, ordType, ch, qty, liveEvId) =>
                handleOpenOrderModal(prod, ordType, ch, qty, liveEvId)
              }
              onOpenPortal={() => setCurrentTab('portal')}
            />
          )}

          {currentTab === 'p2p' && (
            <P2PMarketplacePage
              lang={lang}
              onOpenPortal={() => setCurrentTab('portal')}
              onOpenBuyCoins={() => openWalletModal('buy')}
            />
          )}

          {currentTab === 'plans' && (
            <PlansPage
              lang={lang}
              onOpenPortal={() => setCurrentTab('portal')}
            />
          )}

          {currentTab === 'about' && (
            <AboutPage lang={lang} onExploreProducts={() => setCurrentTab('retail')} />
          )}

          {currentTab === 'contact' && (
            <ContactPage
              lang={lang}
              onOpenDirectory={() => setCurrentTab('directory')}
              onOpenPortal={() => setCurrentTab('portal')}
            />
          )}

          {currentTab === 'portal' && (
            <MarketplacePortal
              lang={lang}
              products={products}
              onGoToAdmin={() => setCurrentTab('admin')}
              onOpenWallet={(tab) => openWalletModal(tab || 'wallet')}
              onOpenPlans={() => setCurrentTab('plans')}
              onOpenLegal={(docTab) => openLegalModal(docTab)}
              onChangeLang={(next) => setLang(next)}
            />
          )}

          {currentTab === 'admin' && (
            <AdminDashboard products={products} onProductsUpdated={loadProducts} lang={lang} />
          )}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        {orderModalOpen && selectedProductForOrder && (
          <OrderInquiryModal
            product={selectedProductForOrder}
            allProducts={products}
            initialOrderType={selectedOrderType}
            initialChannel={selectedOrderChannel}
            initialQuantity={selectedInitialQty}
            liveEventId={selectedLiveEventId}
            lang={lang}
            onClose={() => {
              setOrderModalOpen(false);
              setSelectedLiveEventId(null);
            }}
            onOpenPortal={() => {
              setOrderModalOpen(false);
              setCurrentTab('portal');
            }}
            onOrderSaved={() => {
              // Order persisted to Firestore
            }}
          />
        )}

        {walletModalOpen && (
          <CoinWalletModal
            lang={lang}
            initialTab={walletModalTab}
            onClose={() => setWalletModalOpen(false)}
            onOpenPortal={() => {
              setWalletModalOpen(false);
              setCurrentTab('portal');
            }}
          />
        )}

        {legalModalOpen && (
          <LegalPagesModal
            lang={lang}
            initialTab={legalModalTab}
            onClose={() => setLegalModalOpen(false)}
          />
        )}
      </Suspense>

      <Footer
        lang={lang}
        onNavigate={(tab) => {
          setCurrentTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenCoinTerms={() => openWalletModal('terms')}
        onOpenLegal={(docTab) => openLegalModal(docTab)}
      />

      {/* Android Mobile-First Compact Bottom Navigation Bar (<= 64px height, >= 44px tap targets) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#FAF8F2]/95 backdrop-blur-md border-t border-[#DFD9CA] flex items-center justify-between overflow-x-auto px-1"
      >
        <button
          type="button"
          onClick={() => setCurrentTab('retail')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'retail' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <Store className="w-4 h-4 mb-0.5" />
          <span>B2C</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('wholesale')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'wholesale' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <Building2 className="w-4 h-4 mb-0.5 text-[#8A6D1B]" />
          <span>B2B</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('basmati')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'basmati' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <Leaf className="w-4 h-4 mb-0.5 text-[#2E8B57]" />
          <span>Basmati</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('live')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'live' ? 'text-[#991b1b]' : 'text-[#4B5750]'
          }`}
        >
          <Radio className="w-4 h-4 mb-0.5 text-[#991b1b]" />
          <span>Live</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('p2p')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'p2p' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <ShoppingBag className="w-4 h-4 mb-0.5 text-[#2E8B57]" />
          <span>P2P</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('portal')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'portal' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <UserCheck className="w-4 h-4 mb-0.5" />
          <span>Portal</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('directory')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'directory' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <TrendingUp className="w-4 h-4 mb-0.5 text-[#8A6D1B]" />
          <span>Gatii</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('plans')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'plans' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <Crown className="w-4 h-4 mb-0.5 text-[#D4AF37]" />
          <span>Plans</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('admin')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'admin' ? 'text-[#006B3F]' : 'text-[#4B5750]'
          }`}
        >
          <Shield className="w-4 h-4 mb-0.5 text-[#8A6D1B]" />
          <span>Admin</span>
        </button>
      </nav>
    </div>
  );
}
