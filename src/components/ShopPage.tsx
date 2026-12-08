import React, { useEffect, useState } from 'react';
import {
  LanguageCode,
  MarketplaceOrder,
  OrderType,
  Product,
  PublicPremiumBadge,
  SellerPublicProfile,
} from '../types';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import { startOrGetSellerCoinChat } from '../services/coinChatService';
import { fetchPublicActivePremiumMap } from '../services/monetizationService';
import { fetchPublicSellerProfiles } from '../services/trustDirectoryService';
import { fetchOrdersForRole } from '../services/marketplaceService';
import { SellerProfileModal } from './SellerProfileModal';
import { P2PChatModal } from './P2PChatModal';
import { SponsorBannerStrip } from './SponsorBannerStrip';
import { FeaturedListingsStrip } from './FeaturedListingsStrip';
import { OrderTrackingCard } from './OrderTrackingCard';
import khatTacoreeImg from '../assets/images/khat_tacoree_1793212061095.jpg';
import {
  Search,
  MessageCircle,
  MessageSquare,
  MapPin,
  Building2,
  Lock,
  ArrowRight,
  TrendingUp,
  CheckCircle2,
  Star,
  Leaf,
  Package,
} from 'lucide-react';

interface ShopPageProps {
  products: Product[];
  lang: LanguageCode;
  mode: 'retail' | 'wholesale';
  onModeChange: (mode: 'retail' | 'wholesale') => void;
  onSelectProductForOrder: (
    product: Product,
    orderType: OrderType,
    channel?: 'WEBSITE' | 'WHATSAPP'
  ) => void;
  onOpenPortal: () => void;
  onOpenBasmati?: () => void;
  onOpenDirectory?: () => void;
  onOpenBuyCoins?: () => void;
}

export const ShopPage: React.FC<ShopPageProps> = ({
  products,
  lang,
  mode,
  onModeChange,
  onSelectProductForOrder,
  onOpenPortal,
  onOpenBasmati,
  onOpenDirectory,
  onOpenBuyCoins,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, effectiveRole, isApproved, isSuperAdmin, isAccountActive } = useAuth();
  const [sellerModalTarget, setSellerModalTarget] = useState<{ uid: string; name: string } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatModalOpen, setChatModalOpen] = useState(false);

  const [verifiedSellers, setVerifiedSellers] = useState<SellerPublicProfile[]>([]);
  const [sellersLoading, setSellersLoading] = useState(true);
  const [latestOrder, setLatestOrder] = useState<MarketplaceOrder | null>(null);

  const handleOpenProductChat = async (params: {
    referenceId: string;
    title: string;
    unit: 'firii' | 'kg' | 'piece';
    approvedPrice: number | null;
    sellerId: string;
    sellerName: string;
  }) => {
    if (!firebaseUser || !profile || !isAccountActive) {
      onOpenPortal();
      return;
    }
    try {
      const chat = await startOrGetSellerCoinChat({
        referenceId: params.referenceId,
        title: params.title,
        unit: params.unit,
        approvedPrice: params.approvedPrice,
        sellerId: params.sellerId,
        sellerName: params.sellerName,
        buyerUid: firebaseUser.uid,
        buyerName: profile.account.displayName,
      });
      setSellerModalTarget(null);
      setActiveChatId(chat.id);
      setChatModalOpen(true);
    } catch {
      // Fall back to Portal if unable to create chat
    }
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'priced' | 'unpriced'>('all');
  const [premiumMap, setPremiumMap] = useState<Record<string, PublicPremiumBadge>>({});

  useEffect(() => {
    fetchPublicActivePremiumMap().then(setPremiumMap).catch(() => {});
    fetchPublicSellerProfiles()
      .then((all) => {
        setVerifiedSellers(
          all.filter((s) => s.verificationStatus === 'VERIFIED' && s.isActive)
        );
      })
      .catch(() => {
        setVerifiedSellers([]);
      })
      .finally(() => setSellersLoading(false));
  }, []);

  useEffect(() => {
    if (!firebaseUser || !effectiveRole || effectiveRole === 'guest' || !isAccountActive) {
      setLatestOrder(null);
      return;
    }
    fetchOrdersForRole(effectiveRole, firebaseUser.uid)
      .then((orders) => {
        setLatestOrder(orders.length > 0 ? orders[0] : null);
      })
      .catch(() => {
        setLatestOrder(null);
      });
  }, [firebaseUser, effectiveRole, isAccountActive]);

  const canViewWholesalePrices =
    isSuperAdmin ||
    (isApproved && (effectiveRole === 'b2b_customer' || effectiveRole === 'agent' || effectiveRole === 'supplier'));

  const getActivePrice = (product: Product): number | null => {
    if (mode === 'wholesale') {
      return canViewWholesalePrices ? product.approvedWholesalePrice : null;
    }
    return product.approvedRetailPrice;
  };

  const filteredProducts = products
    .filter((product) => {
      if (product.category === 'basmati' || product.id.startsWith('bas-')) return false;
      if (!product.is_available) return false;

      const matchesSearch =
        product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (product.description && product.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
        product.code.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      const price = getActivePrice(product);
      const hasPrice = price !== null && price !== undefined && price >= 0;

      if (filterType === 'priced') return hasPrice;
      if (filterType === 'unpriced') return !hasPrice;
      return true;
    })
    .sort((a, b) => {
      const aPrem = a.approvedSupplierId && premiumMap[a.approvedSupplierId]?.priorityInSearch ? 1 : 0;
      const bPrem = b.approvedSupplierId && premiumMap[b.approvedSupplierId]?.priorityInSearch ? 1 : 0;
      return bPrem - aPrem;
    });

  return (
    <section className="py-10 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Phase 12: Categories (Fresh Jimaa & Basmati) */}
      <div className="mb-10">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-xl sm:text-2xl font-bold text-[#1C211E] font-display">
            {t.homeCategoriesTitle}
          </h2>
          {onOpenDirectory && (
            <button
              type="button"
              onClick={onOpenDirectory}
              className="text-xs font-bold text-[#006B3F] hover:text-[#2E8B57] flex items-center gap-1"
            >
              <span>{t.dailyPriceBoardTitle}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
          <button
            type="button"
            onClick={() => {
              onModeChange('retail');
              document.getElementById('fresh-catalog-grid')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="text-left group bg-white rounded-2xl border border-[#DFD9CA] hover:border-[#006B3F] overflow-hidden flex items-stretch transition-all shadow-xs hover:shadow-md"
          >
            <div className="w-28 sm:w-36 shrink-0 bg-[#EDE8DC] overflow-hidden relative">
              <img
                src={khatTacoreeImg}
                alt={t.categoryFreshTitle}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#006B3F] uppercase tracking-wider mb-1">
                  <Leaf className="w-3.5 h-3.5 text-[#2E8B57]" />
                  <span>{t.navRetail} · {t.navWholesale}</span>
                </div>
                <h3 className="text-lg font-bold text-[#1C211E] font-display group-hover:text-[#006B3F] transition-colors">
                  {t.categoryFreshTitle}
                </h3>
                <p className="text-xs text-[#4B5750] mt-1">{t.categoryFreshDesc}</p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#006B3F]">
                <span>{t.heroCtaBrowse}</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenBasmati?.()}
            className="text-left group bg-white rounded-2xl border border-[#DFD9CA] hover:border-[#006B3F] overflow-hidden flex items-stretch transition-all shadow-xs hover:shadow-md"
          >
            <div className="w-28 sm:w-36 shrink-0 bg-[#EDE8DC] overflow-hidden relative">
              <img
                src="/assets/basmati/basmati_green_no1_1796581792471.jpg"
                alt={t.navBasmati}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
            <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#8A6D1B] uppercase tracking-wider mb-1">
                  <Package className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>5 Grades · KG</span>
                </div>
                <h3 className="text-lg font-bold text-[#1C211E] font-display group-hover:text-[#006B3F] transition-colors">
                  {t.navBasmati}
                </h3>
                <p className="text-xs text-[#4B5750] mt-1">{t.categoryBasmatiDesc}</p>
              </div>
              <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#006B3F]">
                <span>{t.heroCtaBrowse}</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* Signed-in User Latest Real Order Tracking Card */}
      {latestOrder && (
        <div className="mb-10">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-lg font-bold text-[#1C211E] font-display flex items-center gap-2">
              <Package className="w-4 h-4 text-[#006B3F]" />
              <span>{t.orderTrackingTitle}</span>
            </h2>
            <button
              type="button"
              onClick={onOpenPortal}
              className="text-xs font-bold text-[#006B3F] hover:underline flex items-center gap-1"
            >
              <span>{t.navPortal}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <OrderTrackingCard order={latestOrder} lang={lang} />
        </div>
      )}

      {/* Header + Retail / Wholesale Mode Toggle */}
      <div id="fresh-catalog-grid" className="mb-8 text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#006B3F] uppercase tracking-wider mb-3">
          <span>Jimaa Hararge</span>
          <span aria-hidden="true" className="text-[#8A6D1B]">·</span>
          <span>6 Firii + Tacoree (Kg)</span>
        </div>

        {/* Mode Switcher */}
        <div className="flex justify-center mb-5">
          <div className="inline-flex items-center p-1 bg-[#F1EDE4] rounded-2xl border border-[#DFD9CA]">
            <button
              type="button"
              onClick={() => onModeChange('retail')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all min-h-[40px] ${
                mode === 'retail'
                  ? 'bg-[#006B3F] text-white shadow-xs'
                  : 'text-[#4B5750] hover:text-[#006B3F]'
              }`}
            >
              {t.navRetail}
            </button>
            <button
              type="button"
              onClick={() => onModeChange('wholesale')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 min-h-[40px] ${
                mode === 'wholesale'
                  ? 'bg-[#006B3F] text-white shadow-xs'
                  : 'text-[#4B5750] hover:text-[#006B3F]'
              }`}
            >
              <Building2 className={`w-3.5 h-3.5 ${mode === 'wholesale' ? 'text-[#D4AF37]' : 'text-[#8A6D1B]'}`} />
              <span>{t.navWholesale}</span>
            </button>
          </div>
        </div>

        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#1C211E] font-display mb-2.5 text-balance">
          {mode === 'wholesale' ? t.wholesaleTitle : t.catalogTitle}
        </h2>
        <p className="text-sm sm:text-base text-[#4B5750] leading-relaxed">
          {mode === 'wholesale' ? t.wholesaleSubtitle : t.catalogSubtitle}
        </p>
      </div>

      {/* B2B Gate Banner when on Wholesale and not yet verified B2B */}
      {mode === 'wholesale' && !canViewWholesalePrices && (
        <div className="mb-6 p-4 bg-[#FCF7E8] border border-[#D4AF37] rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#8A6D1B] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#1C211E]">
                {lang === 'om'
                  ? 'Gatii Jumlaa (B2B) Maamiltoota Mirkanaa’aniif'
                  : lang === 'am'
                  ? 'የጅምላ (B2B) ዋጋ ለተረጋገጡ ገዢዎች'
                  : 'B2B Wholesale Pricing Access'}
              </p>
              <p className="text-xs text-[#5E4A16] mt-0.5">{t.b2bAccessBanner}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPortal}
            className="px-4 py-2 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl transition-colors flex items-center gap-1.5 shrink-0 min-h-[40px]"
          >
            <span>{t.navPortal}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="mb-8 flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between bg-[#F3EFE4] p-3 rounded-2xl border border-[#DFD9CA]">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5A675E]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#D4CCB8] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#006B3F] placeholder:text-[#78857C]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-[#D4CCB8] shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
              filterType === 'all'
                ? 'bg-[#006B3F] text-white shadow-xs'
                : 'text-[#4B5750] hover:text-[#006B3F]'
            }`}
          >
            {t.filterAll}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('priced')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
              filterType === 'priced'
                ? 'bg-[#006B3F] text-white shadow-xs'
                : 'text-[#4B5750] hover:text-[#006B3F]'
            }`}
          >
            {t.filterPriced}
          </button>
          <button
            type="button"
            onClick={() => setFilterType('unpriced')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap min-h-[36px] ${
              filterType === 'unpriced'
                ? 'bg-[#006B3F] text-white shadow-xs'
                : 'text-[#4B5750] hover:text-[#006B3F]'
            }`}
          >
            {t.filterNeedsPrice}
          </button>
          {onOpenDirectory && (
            <button
              type="button"
              onClick={onOpenDirectory}
              className="px-3 py-1.5 text-xs font-bold text-[#8A6D1B] bg-[#FCF7E8] hover:bg-[#F7ECCD] rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 min-h-[36px]"
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>{t.dailyPriceBoardTitle}</span>
            </button>
          )}
        </div>
      </div>

      {/* Phase 11: Admin-Managed Sponsor Banners ('Beeksisa') + Featured Listings ('Filatamaa') */}
      <SponsorBannerStrip placement="HOME_PAGE" lang={lang} />
      <FeaturedListingsStrip
        placement="HOME_PAGE"
        categoryFilter="fresh"
        products={products}
        lang={lang}
        orderType={mode === 'wholesale' ? 'b2b' : 'b2c'}
        canViewWholesale={canViewWholesalePrices}
        onSelectProductForOrder={onSelectProductForOrder}
      />
      <SponsorBannerStrip placement="CATEGORY_TOP" lang={lang} />

      {/* Product Grid */}
      {filteredProducts.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-2xl border border-[#DFD9CA] p-8">
          <p className="text-sm font-medium text-[#4B5750]">
            {lang === 'om'
              ? 'Gosi jimaa barbaaddan hin argamne.'
              : lang === 'am'
              ? 'የፈለጉት ዝርያ አልተገኘም።'
              : 'No khat varieties matched your search.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilterType('all');
            }}
            className="mt-3 text-xs font-semibold text-[#006B3F] underline hover:no-underline"
          >
            {lang === 'om' ? 'Filtara deebisi' : lang === 'am' ? 'ማጣሪያ አጽዳ' : 'Clear filters'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
          {filteredProducts.map((product) => {
            const activePrice = getActivePrice(product);
            const isPriced = activePrice !== null && activePrice !== undefined;
            const unitLabel = product.salesUnit === 'kg' ? t.unitKg : t.unitFirii;

            return (
              <article
                key={product.id}
                className="bg-white rounded-2xl border border-[#DFD9CA] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md group"
              >
                {/* Media Container */}
                <div className="relative aspect-[4/3] w-full bg-[#EDE8DC] overflow-hidden">
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  )}
                  <div className="absolute inset-0 -z-10 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#EBE6DA] to-[#DFD7C5] text-[#4B5750]">
                    <span className="font-display font-bold text-lg text-[#006B3F]">{product.name}</span>
                    <span className="text-xs">{product.origin}</span>
                  </div>

                  {/* Minimal grade/code & unit badges */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-black/70 text-white font-mono-numbers">
                      {product.code}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/95 text-[#006B3F] font-bold">
                      {product.salesUnit.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <h3 className="text-lg font-bold text-[#1C211E] font-display group-hover:text-[#006B3F] transition-colors">
                        {product.name}
                      </h3>
                      <span className="text-[11px] text-[#4B5750] shrink-0">{product.origin}</span>
                    </div>

                    <p className="text-xs text-[#4B5750] leading-relaxed line-clamp-2 mb-4">
                      {product.description || 'Hararghe khat variety.'}
                    </p>

                    {/* Pricing & Unit Panel */}
                    <div className="p-3.5 bg-[#FAF8F2] rounded-xl border border-[#EAE4D4] mb-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-[#4B5750]">
                          {mode === 'wholesale' ? 'B2B' : 'B2C'} · {unitLabel}
                        </span>

                        {mode === 'wholesale' && !canViewWholesalePrices ? (
                          <button
                            type="button"
                            onClick={onOpenPortal}
                            className="text-xs font-bold text-[#8A6D1B] hover:underline"
                          >
                            {lang === 'om' ? 'B2B Seeni' : lang === 'am' ? 'B2B ይግቡ' : 'Sign in for B2B'}
                          </button>
                        ) : isPriced ? (
                          <div className="text-right">
                            <span className="text-lg font-bold text-[#006B3F] font-mono-numbers tabular-nums">
                              {Number(activePrice).toLocaleString('en-ET')}
                            </span>
                            <span className="text-xs font-semibold text-[#2E8B57] ml-1">
                              ETB/{product.salesUnit}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-[#8A6D1B] bg-[#FEF3C7] px-2 py-0.5 rounded">
                            {lang === 'om' ? 'Gatii gaafadhu' : `Gatii gaafadhu · ${t.priceNotSet}`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#4B5750] pt-1.5 border-t border-[#EAE4D4]">
                        {mode === 'wholesale' ? (
                          <span>
                            {t.minOrderLabel}:{' '}
                            <strong className="font-mono-numbers text-[#1C211E]">
                              {product.wholesaleMinQty || 10} {product.salesUnit}
                            </strong>
                          </span>
                        ) : (
                          <span>
                            Unit: <strong className="text-[#1C211E]">{unitLabel}</strong>
                          </span>
                        )}

                        {product.approvedSupplierId ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSellerModalTarget({
                                uid: product.approvedSupplierId!,
                                name: product.approvedSupplierName || t.supplierVerified,
                              })
                            }
                            className="font-bold text-[#006B3F] hover:underline truncate"
                          >
                            {product.approvedSupplierName || t.supplierVerified} ({t.verifiedBadgeLabel})
                          </button>
                        ) : (
                          <span className="text-[#4B5750]">
                            {product.approvedSupplierName
                              ? `${t.supplierVerified}`
                              : lang === 'om'
                              ? 'Admin mirkaneessa'
                              : lang === 'am'
                              ? 'በአስተዳዳሪ ይጸድቃል'
                              : 'Admin Approved'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectProductForOrder(product, mode === 'wholesale' ? 'b2b' : 'b2c', 'WEBSITE')
                      }
                      className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] active:scale-[0.98] rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 min-h-[44px]"
                    >
                      <span>{t.askOrder}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectProductForOrder(product, mode === 'wholesale' ? 'b2b' : 'b2c', 'WHATSAPP')
                      }
                      className="w-full py-2 px-3 text-xs font-semibold text-[#006B3F] hover:bg-[#EDF6F0] border border-[#BBDAC6] active:scale-[0.98] rounded-xl transition-colors flex items-center justify-center gap-1.5 min-h-[40px]"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#2E8B57]" />
                      <span>
                        {lang === 'om'
                          ? 'WhatsApp’n Ajaji'
                          : lang === 'am'
                          ? 'በዋትስአፕ ይዘዙ'
                          : 'Order via WhatsApp'}
                      </span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Phase 12: Strictly Verified Suppliers Directory Cards (Real Data Only, Zero Placeholders) */}
      <div className="mt-12 pt-8 border-t border-[#DFD9CA]">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#1C211E] font-display flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#006B3F]" />
              <span>{t.verifiedSuppliersTitle}</span>
            </h2>
          </div>
          {onOpenDirectory && (
            <button
              type="button"
              onClick={onOpenDirectory}
              className="text-xs font-bold text-[#006B3F] hover:text-[#2E8B57] flex items-center gap-1"
            >
              <span>{t.navDirectory}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {sellersLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((k) => (
              <div
                key={k}
                className="h-28 rounded-2xl bg-[#F1EDE4] animate-pulse border border-[#DFD9CA]"
              />
            ))}
          </div>
        ) : verifiedSellers.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#DFD9CA] p-6 text-center text-xs text-[#4B5750]">
            {t.verifiedSuppliersEmpty}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {verifiedSellers.slice(0, 6).map((seller) => (
              <button
                key={seller.uid}
                type="button"
                onClick={() =>
                  setSellerModalTarget({ uid: seller.uid, name: seller.displayName })
                }
                className="text-left bg-white rounded-2xl border border-[#DFD9CA] hover:border-[#006B3F] p-4 sm:p-5 transition-all hover:shadow-sm flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-[#1C211E] font-display truncate">
                      {seller.displayName}
                    </h3>
                    <p className="text-xs text-[#4B5750] flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-[#8A6D1B] shrink-0" />
                      <span className="truncate">{seller.town}</span>
                    </p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EDF6F0] text-[#006B3F] border border-[#BBDAC6] text-[11px] font-bold">
                    <CheckCircle2 className="w-3 h-3 text-[#2E8B57]" />
                    <span>{t.verifiedBadgeLabel}</span>
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs pt-2 border-t border-[#EAE4D4] text-[#4B5750]">
                  <span className="inline-flex items-center gap-1 font-mono-numbers">
                    <Star className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <strong className="text-[#1C211E]">
                      {seller.ratingCount > 0 ? seller.averageRating.toFixed(1) : '—'}
                    </strong>
                    <span>({seller.ratingCount})</span>
                  </span>
                  <span className="font-mono-numbers">
                    {t.completedOrdersLabel}:{' '}
                    <strong className="text-[#006B3F]">{seller.completedOrdersCount}</strong>
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Delivery Guarantee Footer Notice (No open phone numbers shown) */}
      <div className="mt-10 p-4 bg-[#F3EFE4] rounded-2xl border border-[#DFD9CA] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#4B5750]">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#8A6D1B] shrink-0" />
          <span>{t.deliveryNotice}</span>
        </div>
        <div className="flex items-center gap-2 font-medium text-[#1C211E]">
          <MessageSquare className="w-3.5 h-3.5 text-[#2E8B57] shrink-0" />
          <span>{t.contactViaCoinsNotice}</span>
        </div>
      </div>

      {sellerModalTarget && (
        <SellerProfileModal
          lang={lang}
          sellerId={sellerModalTarget.uid}
          sellerNameFallback={sellerModalTarget.name}
          onClose={() => setSellerModalTarget(null)}
          onStartCoinChat={(seller) =>
            handleOpenProductChat({
              referenceId: seller.uid,
              title: `${seller.displayName} (${seller.town})`,
              unit: 'firii',
              approvedPrice: null,
              sellerId: seller.uid,
              sellerName: seller.displayName,
            })
          }
        />
      )}

      {chatModalOpen && (
        <P2PChatModal
          lang={lang}
          initialChatId={activeChatId}
          onClose={() => setChatModalOpen(false)}
          onOpenBuyCoins={() => {
            setChatModalOpen(false);
            onOpenBuyCoins?.();
          }}
        />
      )}
    </section>
  );
};
