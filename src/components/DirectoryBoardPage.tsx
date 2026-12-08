import React, { useEffect, useMemo, useState } from 'react';
import {
  ApprovedDirectoryOffer,
  ApprovedPriceHistoryEntry,
  DailyPriceBoardEntry,
  LanguageCode,
  MarketplaceDirectoryFilters,
  OrderType,
  Product,
  PublicPremiumBadge,
  SellerPublicProfile,
} from '../types';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchApprovedDirectoryOffers,
  fetchApprovedPriceHistory30Days,
  fetchDailyPriceBoard,
  fetchPublicSellerProfiles,
} from '../services/trustDirectoryService';
import { startOrGetSellerCoinChat } from '../services/coinChatService';
import { fetchPublicActivePremiumMap } from '../services/monetizationService';
import { SellerProfileModal } from './SellerProfileModal';
import { P2PChatModal } from './P2PChatModal';
import { SponsorBannerStrip } from './SponsorBannerStrip';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Filter,
  Lock,
  MapPin,
  MessageSquare,
  RefreshCw,
  ShoppingBag,
  Star,
  TrendingUp,
} from 'lucide-react';

interface DirectoryBoardPageProps {
  lang: LanguageCode;
  products: Product[];
  onSelectProductForOrder: (
    product: Product,
    orderType: OrderType,
    channel: 'WEBSITE' | 'WHATSAPP'
  ) => void;
  onOpenPortal: () => void;
  onOpenBuyCoins: () => void;
}

export const DirectoryBoardPage: React.FC<DirectoryBoardPageProps> = ({
  lang,
  products,
  onSelectProductForOrder,
  onOpenPortal,
  onOpenBuyCoins,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, effectiveRole, isSuperAdmin, isApproved, isAccountActive } =
    useAuth();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [dailyBoard, setDailyBoard] = useState<DailyPriceBoardEntry[]>([]);
  const [priceHistory, setPriceHistory] = useState<ApprovedPriceHistoryEntry[]>([]);
  const [offers, setOffers] = useState<ApprovedDirectoryOffer[]>([]);
  const [sellers, setSellers] = useState<SellerPublicProfile[]>([]);
  const [premiumMap, setPremiumMap] = useState<Record<string, PublicPremiumBadge>>({});

  // Daily Board Filters
  const [boardMarketFilter, setBoardMarketFilter] = useState('all');
  const [boardCategoryFilter, setBoardCategoryFilter] = useState<'all' | 'fresh' | 'basmati'>('all');

  // 30-day Chart Selection
  const [chartProductId, setChartProductId] = useState<string>(
    products[0]?.id || 'bas-001'
  );
  const [chartTier, setChartTier] = useState<'retail' | 'wholesale'>('retail');

  // Directory Filters
  const [filters, setFilters] = useState<MarketplaceDirectoryFilters>({
    category: 'all',
    productId: 'all',
    town: 'all',
    minQty: '',
    minPriceETB: '',
    maxPriceETB: '',
    verifiedOnly: false,
    sortBy: 'newest',
  });

  // Seller Profile Modal + Coins Chat
  const [activeSellerModal, setActiveSellerModal] = useState<{
    uid: string;
    name: string;
  } | null>(null);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatModalOpen, setChatModalOpen] = useState(false);

  const canViewWholesale =
    isSuperAdmin ||
    (isApproved &&
      (effectiveRole === 'b2b_customer' ||
        effectiveRole === 'agent' ||
        effectiveRole === 'supplier'));

  const loadDirectoryData = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [boardRes, histRes, offRes, sellerRes, premRes] = await Promise.all([
        fetchDailyPriceBoard(),
        fetchApprovedPriceHistory30Days(),
        fetchApprovedDirectoryOffers(),
        fetchPublicSellerProfiles(),
        fetchPublicActivePremiumMap(),
      ]);
      setDailyBoard(boardRes);
      setPriceHistory(histRes);
      setOffers(offRes);
      setSellers(sellerRes);
      setPremiumMap(premRes);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load Daily Price Board & Directory.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDirectoryData();
  }, []);

  useEffect(() => {
    if (products.length > 0 && !products.some((p) => p.id === chartProductId)) {
      setChartProductId(products[0].id);
    }
  }, [products]);

  const sellerMap = useMemo(() => {
    const m: Record<string, SellerPublicProfile> = {};
    sellers.forEach((s) => {
      m[s.uid] = s;
    });
    return m;
  }, [sellers]);

  const marketNames = useMemo(() => {
    const set = new Set<string>();
    dailyBoard.forEach((d) => {
      if (d.marketName) set.add(d.marketName);
    });
    return Array.from(set).sort();
  }, [dailyBoard]);

  const filteredBoard = useMemo(() => {
    return dailyBoard.filter((d) => {
      if (boardMarketFilter !== 'all' && d.marketName !== boardMarketFilter) return false;
      if (boardCategoryFilter !== 'all' && d.category !== boardCategoryFilter) return false;
      return true;
    });
  }, [dailyBoard, boardMarketFilter, boardCategoryFilter]);

  const lastBoardUpdateDate = useMemo(() => {
    if (dailyBoard.length === 0) return null;
    return dailyBoard.reduce(
      (latest, cur) => (cur.priceDate > latest ? cur.priceDate : latest),
      dailyBoard[0].priceDate
    );
  }, [dailyBoard]);

  // 30-day SVG Chart Points
  const chartPoints = useMemo(() => {
    const useWholesale = chartTier === 'wholesale' && canViewWholesale;
    return priceHistory
      .filter((h) => h.productId === chartProductId)
      .map((h) => ({
        ...h,
        val: useWholesale ? h.approvedWholesalePrice ?? null : h.approvedRetailPrice ?? null,
      }))
      .filter((p): p is typeof p & { val: number } => typeof p.val === 'number' && p.val > 0);
  }, [priceHistory, chartProductId, chartTier, canViewWholesale]);

  const chartStats = useMemo(() => {
    if (chartPoints.length === 0) return null;
    const vals = chartPoints.map((p) => p.val);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const padMin = Math.max(0, Math.floor(minVal * 0.9));
    const padMax = Math.ceil(maxVal * 1.1) || padMin + 100;
    const span = Math.max(1, padMax - padMin);
    const width = 560;
    const height = 190;
    const padX = 36;
    const padY = 20;

    const coords = chartPoints.map((pt, idx) => {
      const x =
        chartPoints.length === 1
          ? width / 2
          : padX + (idx / (chartPoints.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.val - padMin) / span) * (height - padY * 2);
      return { ...pt, x, y };
    });

    const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    return { width, height, padX, padY, padMin, padMax, coords, polyline };
  }, [chartPoints]);

  // Unique Towns across Directory Offers + Sellers
  const availableTowns = useMemo(() => {
    const set = new Set<string>();
    offers.forEach((o) => {
      if (o.town) set.add(o.town);
    });
    sellers.forEach((s) => {
      if (s.town) set.add(s.town);
    });
    products.forEach((p) => {
      if (p.origin) set.add(p.origin);
    });
    return Array.from(set).sort();
  }, [offers, sellers, products]);

  // Unified Directory Rows (Approved Supplier Offers + Active Catalog Products if unpriced/unoffered)
  const directoryRows = useMemo(() => {
    type Row = {
      key: string;
      product: Product;
      offer: ApprovedDirectoryOffer | null;
      seller: SellerPublicProfile | null;
      supplierId: string | null;
      supplierName: string;
      town: string;
      verificationStatus: 'UNVERIFIED' | 'VERIFIED' | 'SUSPENDED';
      retailPrice: number | null;
      wholesalePrice: number | null;
      availableQty: number | null;
      updatedMs: number;
      isPremiumPriority: boolean;
    };

    const rows: Row[] = [];
    const productsWithOffer = new Set<string>();

    offers.forEach((off) => {
      const prod = products.find((p) => p.id === off.productId);
      if (!prod || !prod.is_available) return;
      productsWithOffer.add(prod.id);
      const sel = sellerMap[off.supplierId] || null;
      const vStatus = sel?.verificationStatus || off.verificationStatus || 'UNVERIFIED';
      if (vStatus === 'SUSPENDED') return;
      rows.push({
        key: `offer-${off.id}`,
        product: prod,
        offer: off,
        seller: sel,
        supplierId: off.supplierId,
        supplierName: sel?.displayName || off.supplierName,
        town: sel?.town || off.town || prod.origin || 'Harargee',
        verificationStatus: vStatus,
        retailPrice: off.approvedRetailPrice,
        wholesalePrice: off.approvedWholesalePrice,
        availableQty: off.availableQuantity,
        updatedMs: off.approvedAtMs || 0,
        isPremiumPriority: Boolean(premiumMap[off.supplierId]?.priorityInSearch),
      });
    });

    // Include active catalog products not yet covered in approved_directory_offers
    // (preserves approved price if set on product doc, otherwise shows "Gatii gaafadhu")
    products
      .filter((p) => p.is_available && !productsWithOffer.has(p.id))
      .forEach((prod) => {
        const sel = prod.approvedSupplierId ? sellerMap[prod.approvedSupplierId] || null : null;
        rows.push({
          key: `cat-${prod.id}`,
          product: prod,
          offer: null,
          seller: sel,
          supplierId: prod.approvedSupplierId ?? null,
          supplierName: prod.approvedSupplierName || 'Hararghe Suppliers',
          town: sel?.town || prod.origin || 'Harargee',
          verificationStatus: sel?.verificationStatus || 'UNVERIFIED',
          retailPrice: prod.approvedRetailPrice ?? null,
          wholesalePrice: prod.approvedWholesalePrice ?? null,
          availableQty: null,
          updatedMs: 0,
          isPremiumPriority: Boolean(
            prod.approvedSupplierId && premiumMap[prod.approvedSupplierId]?.priorityInSearch
          ),
        });
      });

    // Apply Directory Filters
    const minQ = filters.minQty ? Number(filters.minQty) : null;
    const minP = filters.minPriceETB ? Number(filters.minPriceETB) : null;
    const maxP = filters.maxPriceETB ? Number(filters.maxPriceETB) : null;

    const filtered = rows.filter((r) => {
      const prodCat = r.product.category === 'basmati' ? 'basmati' : 'fresh';
      if (filters.category !== 'all' && prodCat !== filters.category) return false;
      if (filters.productId !== 'all' && r.product.id !== filters.productId) return false;
      if (
        filters.town !== 'all' &&
        !r.town.toLowerCase().includes(filters.town.toLowerCase())
      ) {
        return false;
      }
      if (filters.verifiedOnly && r.verificationStatus !== 'VERIFIED') return false;
      if (minQ !== null && minQ > 0) {
        if (r.availableQty === null || r.availableQty < minQ) return false;
      }

      const displayPrice =
        canViewWholesale && r.wholesalePrice !== null && r.retailPrice === null
          ? r.wholesalePrice
          : r.retailPrice;
      if (minP !== null && minP > 0) {
        if (displayPrice === null || displayPrice < minP) return false;
      }
      if (maxP !== null && maxP > 0) {
        if (displayPrice === null || displayPrice > maxP) return false;
      }
      return true;
    });

    // Sort (Active PREMIUM suppliers receive priority boost when priorityInSearch is enabled)
    filtered.sort((a, b) => {
      if (filters.sortBy === 'price_asc') {
        const pa = a.retailPrice ?? Number.MAX_SAFE_INTEGER;
        const pb = b.retailPrice ?? Number.MAX_SAFE_INTEGER;
        return pa - pb;
      }
      if (filters.sortBy === 'price_desc') {
        const pa = a.retailPrice ?? -1;
        const pb = b.retailPrice ?? -1;
        return pb - pa;
      }
      if (a.isPremiumPriority !== b.isPremiumPriority) {
        return a.isPremiumPriority ? -1 : 1;
      }
      if (b.updatedMs !== a.updatedMs) return b.updatedMs - a.updatedMs;
      return a.product.name.localeCompare(b.product.name);
    });

    return filtered;
  }, [offers, products, sellerMap, premiumMap, filters, canViewWholesale]);

  const handleChatSeller = async (params: {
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
    setNotice(null);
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
      setActiveSellerModal(null);
      setActiveChatId(chat.id);
      setChatModalOpen(true);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to start Coins Chat with seller.',
      });
    }
  };

  return (
    <section className="py-6 sm:py-10 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8 pb-24 md:pb-12">
      {/* Page Hero Header */}
      <div className="bg-gradient-to-br from-[#006B3F] to-[#1e4b30] text-white rounded-3xl p-5 sm:p-8 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] font-bold text-[#E8C962]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Basmati (KG) & Fresh Hararghe (Firii / KG)</span>
          </span>
          <button
            type="button"
            onClick={loadDirectoryData}
            disabled={loading}
            className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{lang === 'om' ? 'Haaromsi' : lang === 'am' ? 'አድስ' : 'Refresh'}</span>
          </button>
        </div>

        <h1 className="text-2xl sm:text-3xl font-bold font-display">
          {t.dailyPriceBoardTitle} & {t.navDirectory}
        </h1>
        <p className="text-xs sm:text-sm text-[#d6e3d9] max-w-3xl leading-relaxed">
          {t.dailyPriceBoardSubtitle}
        </p>

        <div className="flex items-center gap-2 text-[11px] text-[#E8C962] bg-black/20 rounded-xl px-3.5 py-2.5 border border-white/10">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.contactViaCoinsNotice}</span>
        </div>
      </div>

      <SponsorBannerStrip placement="DIRECTORY_TOP" lang={lang} />

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-[#EDF6F0] text-[#006B3F] border border-[#BBDAC6]'
              : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{notice.text}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={loadDirectoryData}
            className="px-3 py-1.5 bg-white border border-[#fecaca] rounded-lg font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 1. DAILY PRICE BOARD ("Gatii guyyaa") - NEVER LABELED "LIVE"          */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-3xl border border-[#DFD9CA] p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#eee8db]">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
              <h2 className="text-lg sm:text-xl font-bold text-[#006B3F] font-display">
                {t.dailyPriceBoardTitle}
              </h2>
            </div>
            <p className="text-xs text-[#637267] mt-0.5">{t.dailyPriceBoardSubtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            {lastBoardUpdateDate && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F2] border border-[#DFD9CA] font-mono-numbers text-[#006B3F] font-semibold">
                <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>
                  {t.lastUpdatedLabel}: {lastBoardUpdateDate}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Market + Line filters */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={boardCategoryFilter}
            onChange={(e) =>
              setBoardCategoryFilter(e.target.value as 'all' | 'fresh' | 'basmati')
            }
            className="px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-semibold min-h-[40px]"
          >
            <option value="all">
              {lang === 'om' ? 'Hunda (Basmati + Fresh)' : lang === 'am' ? 'ሁሉም (Basmati + Fresh)' : 'All Lines (Basmati + Fresh)'}
            </option>
            <option value="basmati">Basmati (KG)</option>
            <option value="fresh">Fresh Hararghe</option>
          </select>

          <select
            value={boardMarketFilter}
            onChange={(e) => setBoardMarketFilter(e.target.value)}
            className="px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-semibold min-h-[40px]"
          >
            <option value="all">
              {lang === 'om' ? 'Gabaa Hunda' : lang === 'am' ? 'ሁሉም ገበያዎች' : 'All Markets'}
            </option>
            {marketNames.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-[#637267]">Loading Gatii guyyaa...</div>
        ) : filteredBoard.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#FAF8F2] border border-[#eee8db] text-center space-y-1">
            <div className="text-sm font-bold text-[#006B3F]">{t.noPriceRecordedLabel}</div>
            <p className="text-xs text-[#637267]">
              {lang === 'om'
                ? 'Gatiin wabii guyyaa kanaaf Admin’n galmaa’e ammaaf hin jiru.'
                : lang === 'am'
                ? 'ለዚህ ዕለት በአስተዳዳሪ የተመዘገበ የዕለት ዋጋ የለም።'
                : 'No Admin reference price entries recorded yet for this selection.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-[#eee8db] rounded-2xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f8f6f1] text-[#3f4d42] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2.5 px-3.5">Grade / Product</th>
                  <th className="py-2.5 px-3.5">Market</th>
                  <th className="py-2.5 px-3.5">Reference Price</th>
                  <th className="py-2.5 px-3.5">Date</th>
                  <th className="py-2.5 px-3.5">Source Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {filteredBoard.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FAF8F2]">
                    <td className="py-2.5 px-3.5 font-bold text-[#006B3F]">
                      {entry.productName}{' '}
                      <span className="text-[10px] font-semibold uppercase text-[#6e7d72]">
                        ({entry.salesUnit})
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 font-semibold text-[#2E8B57]">
                      {entry.marketName}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono-numbers font-bold text-[#006B3F] tabular-nums whitespace-nowrap">
                      {entry.referencePriceETB.toLocaleString('en-ET')} ETB/{entry.salesUnit}
                    </td>
                    <td className="py-2.5 px-3.5 font-mono-numbers text-[#5d6a60] whitespace-nowrap">
                      {entry.priceDate}
                    </td>
                    <td className="py-2.5 px-3.5 text-[#5d6a60]">
                      {entry.sourceNote || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 2. 30-DAY ADMIN-APPROVED SUPPLIER PRICE CHART (SVG FOR 3G SPEED)      */}
      {/* ===================================================================== */}
      <div className="bg-white rounded-3xl border border-[#DFD9CA] p-4 sm:p-6 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#eee8db]">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#2E8B57]" />
              <h2 className="text-lg sm:text-xl font-bold text-[#006B3F] font-display">
                {t.chart30DaysTitle}
              </h2>
            </div>
            <p className="text-xs text-[#637267] mt-0.5">
              Admin-approved supplier prices recorded over the past 30 days.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={chartProductId}
              onChange={(e) => setChartProductId(e.target.value)}
              className="px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-semibold min-h-[40px]"
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.salesUnit})
                </option>
              ))}
            </select>

            {canViewWholesale && (
              <div className="inline-flex rounded-xl border border-[#d6cec0] overflow-hidden">
                {(['retail', 'wholesale'] as const).map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setChartTier(tier)}
                    className={`px-3 py-2 font-bold min-h-[40px] ${
                      chartTier === tier
                        ? 'bg-[#006B3F] text-white'
                        : 'bg-[#FAF8F2] text-[#4a574d]'
                    }`}
                  >
                    {tier === 'retail' ? 'B2C' : 'B2B'}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {!chartStats ? (
          <div className="p-8 rounded-2xl bg-[#FAF8F2] border border-[#eee8db] text-center space-y-1">
            <div className="text-sm font-bold text-[#006B3F]">{t.noPriceRecordedLabel}</div>
            <p className="text-xs text-[#637267]">
              No Admin-approved supplier prices were logged for this grade in the last 30 days.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 ${chartStats.width} ${chartStats.height}`}
                className="w-full min-w-[300px] max-h-56 bg-[#FAF8F2] rounded-2xl border border-[#eee8db]"
                role="img"
                aria-label="30-day approved supplier price chart"
              >
                {/* Horizontal grid lines */}
                {[0, 0.5, 1].map((pct) => {
                  const yPos =
                    chartStats.padY + pct * (chartStats.height - chartStats.padY * 2);
                  const valLabel = Math.round(
                    chartStats.padMax - pct * (chartStats.padMax - chartStats.padMin)
                  );
                  return (
                    <g key={pct}>
                      <line
                        x1={chartStats.padX}
                        y1={yPos}
                        x2={chartStats.width - chartStats.padX}
                        y2={yPos}
                        stroke="#e5dfd2"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={6}
                        y={yPos + 4}
                        fontSize="10"
                        fill="#637267"
                        fontFamily="monospace"
                      >
                        {valLabel}
                      </text>
                    </g>
                  );
                })}

                {chartStats.coords.length > 1 && (
                  <polyline
                    fill="none"
                    stroke="#006B3F"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={chartStats.polyline}
                  />
                )}

                {chartStats.coords.map((pt) => (
                  <g key={pt.id}>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r="5"
                      fill="#D4AF37"
                      stroke="#006B3F"
                      strokeWidth="1.5"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 9}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight="bold"
                      fill="#006B3F"
                      fontFamily="monospace"
                    >
                      {pt.val}
                    </text>
                    <text
                      x={pt.x}
                      y={chartStats.height - 5}
                      textAnchor="middle"
                      fontSize="9"
                      fill="#637267"
                      fontFamily="monospace"
                    >
                      {pt.priceDate.slice(5)}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* 3. UNIFIED DIRECTORY FILTERS (BASMATI + FRESH)                        */}
      {/* ===================================================================== */}
      <div className="space-y-4">
        <div className="bg-white rounded-3xl border border-[#DFD9CA] p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-[#006B3F]" />
              <h2 className="text-lg font-bold text-[#006B3F] font-display">
                {t.navDirectory} ({directoryRows.length})
              </h2>
            </div>

            <button
              type="button"
              onClick={() =>
                setFilters({
                  category: 'all',
                  productId: 'all',
                  town: 'all',
                  minQty: '',
                  minPriceETB: '',
                  maxPriceETB: '',
                  verifiedOnly: false,
                  sortBy: 'newest',
                })
              }
              className="text-xs font-bold text-[#2E8B57] hover:underline"
            >
              Reset Filters
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">Line</label>
              <select
                value={filters.category}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    category: e.target.value as MarketplaceDirectoryFilters['category'],
                    productId: 'all',
                  }))
                }
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl min-h-[40px]"
              >
                <option value="all">All (Fresh + Basmati)</option>
                <option value="basmati">Basmati Dried (KG)</option>
                <option value="fresh">Fresh Hararghe Khat</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">
                Product / Grade
              </label>
              <select
                value={filters.productId}
                onChange={(e) => setFilters((f) => ({ ...f, productId: e.target.value }))}
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl min-h-[40px]"
              >
                <option value="all">All Products & Grades</option>
                {products
                  .filter(
                    (p) =>
                      filters.category === 'all' ||
                      (p.category === 'basmati' ? 'basmati' : 'fresh') === filters.category
                  )
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.salesUnit})
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">
                Location / Town
              </label>
              <select
                value={filters.town}
                onChange={(e) => setFilters((f) => ({ ...f, town: e.target.value }))}
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl min-h-[40px]"
              >
                <option value="all">All Locations</option>
                {availableTowns.map((tw) => (
                  <option key={tw} value={tw}>
                    {tw}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">Sort By</label>
              <select
                value={filters.sortBy}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    sortBy: e.target.value as MarketplaceDirectoryFilters['sortBy'],
                  }))
                }
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl min-h-[40px]"
              >
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs items-end">
            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">
                Min Available Qty (KG / firii)
              </label>
              <input
                type="number"
                min="0"
                value={filters.minQty}
                onChange={(e) => setFilters((f) => ({ ...f, minQty: e.target.value }))}
                placeholder="e.g. 5"
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[40px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">
                Min Price (ETB, Approved)
              </label>
              <input
                type="number"
                min="0"
                value={filters.minPriceETB}
                onChange={(e) => setFilters((f) => ({ ...f, minPriceETB: e.target.value }))}
                placeholder="Min ETB"
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[40px]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#006B3F] mb-1">
                Max Price (ETB, Approved)
              </label>
              <input
                type="number"
                min="0"
                value={filters.maxPriceETB}
                onChange={(e) => setFilters((f) => ({ ...f, maxPriceETB: e.target.value }))}
                placeholder="Max ETB"
                className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers min-h-[40px]"
              />
            </div>

            <label className="flex items-center gap-2 p-2.5 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl cursor-pointer min-h-[40px]">
              <input
                type="checkbox"
                checked={filters.verifiedOnly}
                onChange={(e) =>
                  setFilters((f) => ({ ...f, verifiedOnly: e.target.checked }))
                }
                className="w-4 h-4 text-[#006B3F] rounded"
              />
              <span className="font-bold text-[#006B3F]">{t.verifiedOnlyFilter}</span>
            </label>
          </div>
        </div>

        {/* Directory Cards Grid */}
        {loading ? (
          <div className="py-12 text-center text-xs text-[#637267]">Loading directory...</div>
        ) : directoryRows.length === 0 ? (
          <div className="p-10 bg-white rounded-3xl border border-[#DFD9CA] text-center space-y-2">
            <ShoppingBag className="w-8 h-8 text-[#9ca89e] mx-auto" />
            <div className="text-sm font-bold text-[#006B3F]">
              {lang === 'om'
                ? 'Bu’aan filannoo kanaaf hin argamne.'
                : lang === 'am'
                ? 'ለዚህ ማጣሪያ ምንም ውጤት አልተገኘም።'
                : 'No matching varieties or verified offers found.'}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {directoryRows.map((row) => {
              const isVerified = row.verificationStatus === 'VERIFIED';
              return (
                <article
                  key={row.key}
                  className="bg-white rounded-2xl border border-[#DFD9CA] overflow-hidden shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="relative h-44 bg-[#f1ede4]">
                      <img
                        src={row.product.image_url}
                        alt={row.product.name}
                        loading="lazy" decoding="async"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
                        <span className="px-2 py-0.5 rounded-lg bg-[#006B3F]/90 text-white text-[10px] font-bold uppercase">
                          {row.product.category === 'basmati' ? 'Basmati · KG' : `Fresh · ${row.product.salesUnit}`}
                        </span>
                        {isVerified && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EDF6F0] border border-[#b8dfc0] text-[#006B3F] text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{t.verifiedBadgeLabel}</span>
                          </span>
                        )}
                        {row.isPremiumPriority && (
                          <span className="px-2 py-0.5 rounded-lg bg-[#006B3F] text-[#E8C962] text-[10px] font-bold uppercase tracking-wider">
                            PREMIUM
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-4 space-y-3 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-[#006B3F] font-display">
                            {row.product.name}
                          </h3>
                          <span className="text-[11px] text-[#637267] inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-[#D4AF37]" />
                            {row.town}
                          </span>
                        </div>

                        {row.seller && row.seller.ratingCount > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono-numbers font-bold text-[#006B3F] bg-[#FAF8F2] px-2 py-0.5 rounded-lg border border-[#eee8db]">
                            <Star className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" />
                            {row.seller.averageRating.toFixed(1)}
                          </span>
                        )}
                      </div>

                      {/* Price Box (Zero invented prices) */}
                      <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#eee8db] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[#637267]">B2C ({row.product.salesUnit}):</span>
                          {row.retailPrice !== null ? (
                            <span className="font-mono-numbers font-bold text-sm text-[#006B3F] tabular-nums">
                              {row.retailPrice.toLocaleString('en-ET')} ETB/{row.product.salesUnit}
                            </span>
                          ) : (
                            <span className="text-[11px] font-bold text-[#b45309] bg-[#fef3c7] px-2 py-0.5 rounded">
                              {t.priceNotAvailableLabel}
                            </span>
                          )}
                        </div>
                        {canViewWholesale && (
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#eee8db]">
                            <span className="text-[#637267]">B2B ({row.product.salesUnit}):</span>
                            {row.wholesalePrice !== null ? (
                              <span className="font-mono-numbers font-bold text-[#2E8B57] tabular-nums">
                                {row.wholesalePrice.toLocaleString('en-ET')} ETB
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#6e7d72]">
                                Gatii gaafadhu
                              </span>
                            )}
                          </div>
                        )}
                        {row.availableQty !== null && (
                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#eee8db]">
                            <span className="text-[#637267]">{t.basmatiAvailabilityLabel}:</span>
                            <span className="font-mono-numbers font-bold text-[#006B3F]">
                              {row.availableQty} {row.product.salesUnit}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Supplier Link (NO open phone numbers!) */}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        {row.supplierId ? (
                          <button
                            type="button"
                            onClick={() =>
                              setActiveSellerModal({
                                uid: row.supplierId!,
                                name: row.supplierName,
                              })
                            }
                            className="font-bold text-[#006B3F] hover:underline truncate text-left"
                          >
                            {row.supplierName} →
                          </button>
                        ) : (
                          <span className="text-[#637267] truncate">{row.supplierName}</span>
                        )}
                        <span className="text-[10px] text-[#6e7d72] shrink-0">
                          {row.seller ? `${row.seller.completedOrdersCount} orders` : ''}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions: Order + Coins Chat */}
                  <div className="p-4 pt-0 space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        onSelectProductForOrder(
                          row.product,
                          canViewWholesale ? 'b2b' : 'b2c',
                          'WEBSITE'
                        )
                      }
                      className="w-full py-2.5 px-3 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl min-h-[44px] flex items-center justify-center gap-1.5"
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-[#E8C962]" />
                      <span>{t.askOrder}</span>
                    </button>

                    {row.supplierId && row.supplierId !== firebaseUser?.uid && (
                      <button
                        type="button"
                        onClick={() =>
                          handleChatSeller({
                            referenceId: row.product.id,
                            title: row.product.name,
                            unit: row.product.salesUnit,
                            approvedPrice: row.retailPrice,
                            sellerId: row.supplierId!,
                            sellerName: row.supplierName,
                          })
                        }
                        className="w-full py-2 px-3 text-xs font-bold text-[#006B3F] bg-[#FCF7E8] hover:bg-[#f7eccd] border border-[#D4AF37] rounded-xl min-h-[40px] flex items-center justify-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#8A6D1B]" />
                        <span>{t.chatSellerBtn} ({t.coinsLabel})</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Public Non-PII Seller Profile Modal */}
      {activeSellerModal && (
        <SellerProfileModal
          lang={lang}
          sellerId={activeSellerModal.uid}
          sellerNameFallback={activeSellerModal.name}
          onClose={() => setActiveSellerModal(null)}
          onStartCoinChat={(seller) =>
            handleChatSeller({
              referenceId: seller.uid,
              title: `${seller.displayName} (${seller.town})`,
              unit: 'kg',
              approvedPrice: null,
              sellerId: seller.uid,
              sellerName: seller.displayName,
            })
          }
        />
      )}

      {/* Paid Coins Chat Modal */}
      {chatModalOpen && (
        <P2PChatModal
          lang={lang}
          initialChatId={activeChatId}
          onClose={() => setChatModalOpen(false)}
          onOpenBuyCoins={() => {
            setChatModalOpen(false);
            onOpenBuyCoins();
          }}
        />
      )}
    </section>
  );
};
