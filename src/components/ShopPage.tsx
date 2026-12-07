import React, { useEffect, useState } from 'react';
import { LanguageCode, OrderType, Product, PublicPremiumBadge } from '../types';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import { startOrGetSellerCoinChat } from '../services/coinChatService';
import { fetchPublicActivePremiumMap } from '../services/monetizationService';
import { SellerProfileModal } from './SellerProfileModal';
import { P2PChatModal } from './P2PChatModal';
import { SponsorBannerStrip } from './SponsorBannerStrip';
import { FeaturedListingsStrip } from './FeaturedListingsStrip';
import { Search, MessageCircle, MessageSquare, MapPin, Building2, Lock, ArrowRight, TrendingUp } from 'lucide-react';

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
  onOpenDirectory,
  onOpenBuyCoins,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, effectiveRole, isApproved, isSuperAdmin, isAccountActive } = useAuth();
  const [sellerModalTarget, setSellerModalTarget] = useState<{ uid: string; name: string } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatModalOpen, setChatModalOpen] = useState(false);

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
    fetchPublicActivePremiumMap().then(setPremiumMap);
  }, []);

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
      {/* Header + Retail / Wholesale Mode Toggle */}
      <div className="mb-8 text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#256338] uppercase tracking-wider mb-3">
          <span>Jimaa Hararge</span>
          <span aria-hidden="true">·</span>
          <span>6 Firii + Tacoree (Kg)</span>
        </div>

        {/* Mode Switcher */}
        <div className="flex justify-center mb-5">
          <div className="inline-flex items-center p-1 bg-[#f1ede4] rounded-2xl border border-[#ded7ca]">
            <button
              type="button"
              onClick={() => onModeChange('retail')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all min-h-[40px] ${
                mode === 'retail'
                  ? 'bg-[#143521] text-white shadow-xs'
                  : 'text-[#556358] hover:text-[#143521]'
              }`}
            >
              {t.navRetail}
            </button>
            <button
              type="button"
              onClick={() => onModeChange('wholesale')}
              className={`px-4 py-2 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 min-h-[40px] ${
                mode === 'wholesale'
                  ? 'bg-[#143521] text-white shadow-xs'
                  : 'text-[#556358] hover:text-[#143521]'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 text-[#c2953e]" />
              <span>{t.navWholesale}</span>
            </button>
          </div>
        </div>

        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#143521] font-display mb-2.5 text-balance">
          {mode === 'wholesale' ? t.wholesaleTitle : t.catalogTitle}
        </h2>
        <p className="text-sm sm:text-base text-[#5c685f] leading-relaxed">
          {mode === 'wholesale' ? t.wholesaleSubtitle : t.catalogSubtitle}
        </p>
      </div>

      {/* B2B Gate Banner when on Wholesale and not yet verified B2B */}
      {mode === 'wholesale' && !canViewWholesalePrices && (
        <div className="mb-6 p-4 bg-[#fdf8ec] border border-[#e5c987] rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Lock className="w-5 h-5 text-[#9a6f1e] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs sm:text-sm font-bold text-[#143521]">
                {lang === 'om'
                  ? 'Gatii Jumlaa (B2B) Maamiltoota Mirkanaa’aniif'
                  : lang === 'am'
                  ? 'የጅምላ (B2B) ዋጋ ለተረጋገጡ ገዢዎች'
                  : 'B2B Wholesale Pricing Access'}
              </p>
              <p className="text-xs text-[#6e5a2c] mt-0.5">{t.b2bAccessBanner}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenPortal}
            className="px-4 py-2 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl transition-colors flex items-center gap-1.5 shrink-0 min-h-[40px]"
          >
            <span>{t.navPortal}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="mb-8 flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between bg-[#f4f1ea] p-3 rounded-2xl border border-[#e5ded0]">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#8a998e]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-[#d6cec0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#143521] placeholder:text-[#99a69d]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-white rounded-xl border border-[#d6cec0] shrink-0 overflow-x-auto">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              filterType === 'all'
                ? 'bg-[#143521] text-white shadow-xs'
                : 'text-[#637267] hover:text-[#143521]'
            }`}
          >
            {t.filterAll}
          </button>
          <button
            onClick={() => setFilterType('priced')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              filterType === 'priced'
                ? 'bg-[#143521] text-white shadow-xs'
                : 'text-[#637267] hover:text-[#143521]'
            }`}
          >
            {t.filterPriced}
          </button>
          <button
            onClick={() => setFilterType('unpriced')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              filterType === 'unpriced'
                ? 'bg-[#143521] text-white shadow-xs'
                : 'text-[#637267] hover:text-[#143521]'
            }`}
          >
            {t.filterNeedsPrice}
          </button>
          {onOpenDirectory && (
            <button
              type="button"
              onClick={onOpenDirectory}
              className="px-3 py-1.5 text-xs font-bold text-[#9a6f1e] bg-[#fdf8ec] hover:bg-[#f7eccd] rounded-lg transition-colors whitespace-nowrap flex items-center gap-1"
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
        <div className="text-center py-16 bg-white rounded-2xl border border-[#ded7ca] p-8">
          <p className="text-sm font-medium text-[#6e7d72]">
            {lang === 'om'
              ? 'Gosi jimaa barbaaddan hin argamne.'
              : lang === 'am'
              ? 'የፈለጉት ዝርያ አልተገኘም።'
              : 'No khat varieties matched your search.'}
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setFilterType('all');
            }}
            className="mt-3 text-xs font-semibold text-[#143521] underline hover:no-underline"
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
                className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md group"
              >
                {/* Media Container */}
                <div className="relative aspect-[4/3] w-full bg-[#f1ede4] overflow-hidden">
                  {product.image_url && (
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  )}
                  <div className="absolute inset-0 -z-10 flex flex-col items-center justify-center p-4 text-center bg-gradient-to-br from-[#ebe6da] to-[#dfd7c5] text-[#718074]">
                    <span className="font-display font-bold text-lg text-[#143521]">{product.name}</span>
                    <span className="text-xs">{product.origin}</span>
                  </div>

                  {/* Minimal non-pill metadata */}
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-black/65 text-white font-mono-numbers">
                      {product.code}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/95 text-[#143521] font-semibold">
                      {product.salesUnit.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Body */}
                <div className="p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1">
                      <h3 className="text-lg font-bold text-[#143521] font-display group-hover:text-[#256338] transition-colors">
                        {product.name}
                      </h3>
                      <span className="text-[11px] text-[#6d7c70] shrink-0">{product.origin}</span>
                    </div>

                    <p className="text-xs text-[#5e6b61] leading-relaxed line-clamp-2 mb-4">
                      {product.description || 'Premium Hararghe khat variety.'}
                    </p>

                    {/* Pricing & Unit Panel */}
                    <div className="p-3.5 bg-[#faf9f6] rounded-xl border border-[#eee8db] mb-4 space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs text-[#637267]">
                          {mode === 'wholesale' ? 'B2B' : 'B2C'} · {unitLabel}
                        </span>

                        {mode === 'wholesale' && !canViewWholesalePrices ? (
                          <button
                            type="button"
                            onClick={onOpenPortal}
                            className="text-xs font-bold text-[#9a6f1e] hover:underline"
                          >
                            {lang === 'om' ? 'B2B Seeni' : lang === 'am' ? 'B2B ይግቡ' : 'Sign in for B2B'}
                          </button>
                        ) : isPriced ? (
                          <div className="text-right">
                            <span className="text-lg font-bold text-[#143521] font-mono-numbers tabular-nums">
                              {Number(activePrice).toLocaleString('en-ET')}
                            </span>
                            <span className="text-xs font-semibold text-[#256338] ml-1">
                              ETB/{product.salesUnit}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-[#b45309] bg-[#fef3c7] px-2 py-0.5 rounded">
                            {lang === 'om' ? 'Gatii gaafadhu' : `Gatii gaafadhu · ${t.priceNotSet}`}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#637267] pt-1.5 border-t border-[#f0eae0]">
                        {mode === 'wholesale' ? (
                          <span>
                            {t.minOrderLabel}:{' '}
                            <strong className="font-mono-numbers text-[#143521]">
                              {product.wholesaleMinQty || 10} {product.salesUnit}
                            </strong>
                          </span>
                        ) : (
                          <span>
                            Unit: <strong className="text-[#143521]">{unitLabel}</strong>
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
                            className="font-bold text-[#1e582e] hover:underline truncate"
                          >
                            {product.approvedSupplierName || t.supplierVerified} ({t.verifiedBadgeLabel})
                          </button>
                        ) : (
                          <span className="text-[#4a5a4e]">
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
                      className="w-full py-2.5 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] active:scale-[0.98] rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 min-h-[44px]"
                    >
                      <span>{t.askOrder}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onSelectProductForOrder(product, mode === 'wholesale' ? 'b2b' : 'b2c', 'WHATSAPP')
                      }
                      className="w-full py-2 px-3 text-xs font-semibold text-[#1e582e] hover:bg-[#eaf4eb] border border-[#c4e4c8] active:scale-[0.98] rounded-xl transition-colors flex items-center justify-center gap-1.5 min-h-[40px]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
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

      {/* Delivery Guarantee Footer Notice (No open phone numbers shown) */}
      <div className="mt-10 p-4 bg-[#f8f6f1] rounded-2xl border border-[#ded7ca] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#526054]">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-[#c2953e] shrink-0" />
          <span>{t.deliveryNotice}</span>
        </div>
        <div className="flex items-center gap-2 font-medium text-[#143521]">
          <MessageSquare className="w-3.5 h-3.5 text-[#256338] shrink-0" />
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
