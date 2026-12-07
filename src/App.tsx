/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { LanguageCode, OrderType, Product } from './types';
import { fetchMarketplaceProducts } from './services/marketplaceService';
import { testFirebaseConnection } from './lib/firebase';
import { Header, AppTab } from './components/Header';
import { Hero } from './components/Hero';
import { ShopPage } from './components/ShopPage';
import { AboutPage } from './components/AboutPage';
import { ContactPage } from './components/ContactPage';
import { MarketplacePortal } from './components/MarketplacePortal';
import { AdminDashboard } from './components/AdminDashboard';
import { P2PMarketplacePage } from './components/P2PMarketplacePage';
import { BasmatiPage } from './components/BasmatiPage';
import { DirectoryBoardPage } from './components/DirectoryBoardPage';
import { LiveEventsPage } from './components/LiveEventsPage';
import { PlansPage } from './components/PlansPage';
import { OrderInquiryModal } from './components/OrderInquiryModal';
import { CoinWalletModal, WalletModalTab } from './components/CoinWalletModal';
import { Footer } from './components/Footer';
import { Store, Building2, ShoppingBag, UserCheck, TrendingUp, Shield, Leaf, Radio, Crown } from 'lucide-react';

export default function App() {
  const [currentTab, setCurrentTab] = useState<AppTab>('retail');
  const [lang, setLang] = useState<LanguageCode>('om');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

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

  const openWalletModal = (tab: WalletModalTab = 'wallet') => {
    setWalletModalTab(tab);
    setWalletModalOpen(true);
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
    <div className="min-h-screen flex flex-col bg-[#fcfbf9] text-[#1a221b]">
      <Header
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        lang={lang}
        setLang={setLang}
        onOpenOrderModal={() => handleOpenOrderModal()}
        onOpenWallet={() => openWalletModal('wallet')}
      />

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
                  <div className="w-8 h-8 border-3 border-[#143521] border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
                  <p className="text-xs text-[#637267]">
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
                  onOpenDirectory={() => setCurrentTab('directory')}
                  onOpenBuyCoins={() => openWalletModal('buy')}
                />
              )}
            </div>
          </>
        )}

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
          />
        )}

        {currentTab === 'admin' && (
          <AdminDashboard products={products} onProductsUpdated={loadProducts} lang={lang} />
        )}
      </main>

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

      <Footer
        lang={lang}
        onNavigate={(tab) => {
          setCurrentTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenCoinTerms={() => openWalletModal('terms')}
      />

      {/* Android Mobile-First Compact Bottom Navigation Bar (<= 64px height, >= 44px tap targets) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#fcfbf9]/95 backdrop-blur-md border-t border-[#e8e2d5] flex items-center justify-between overflow-x-auto px-1"
      >
        <button
          type="button"
          onClick={() => setCurrentTab('retail')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'retail' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <Store className="w-4 h-4 mb-0.5" />
          <span>B2C</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('wholesale')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'wholesale' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <Building2 className="w-4 h-4 mb-0.5 text-[#c2953e]" />
          <span>B2B</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('basmati')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'basmati' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <Leaf className="w-4 h-4 mb-0.5 text-[#1e582e]" />
          <span>Basmati</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('live')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'live' ? 'text-[#991b1b]' : 'text-[#6c7b70]'
          }`}
        >
          <Radio className="w-4 h-4 mb-0.5 text-[#991b1b]" />
          <span>Live</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('p2p')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'p2p' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <ShoppingBag className="w-4 h-4 mb-0.5 text-[#256338]" />
          <span>P2P</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('portal')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'portal' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <UserCheck className="w-4 h-4 mb-0.5" />
          <span>Portal</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('directory')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'directory' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <TrendingUp className="w-4 h-4 mb-0.5 text-[#c2953e]" />
          <span>Gatii</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('plans')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'plans' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <Crown className="w-4 h-4 mb-0.5 text-[#c2953e]" />
          <span>Plans</span>
        </button>

        <button
          type="button"
          onClick={() => setCurrentTab('admin')}
          className={`flex-1 min-w-[44px] flex flex-col items-center justify-center min-h-[44px] text-[9px] font-bold ${
            currentTab === 'admin' ? 'text-[#143521]' : 'text-[#6c7b70]'
          }`}
        >
          <Shield className="w-4 h-4 mb-0.5 text-[#c2953e]" />
          <span>Admin</span>
        </button>
      </nav>
    </div>
  );
}
