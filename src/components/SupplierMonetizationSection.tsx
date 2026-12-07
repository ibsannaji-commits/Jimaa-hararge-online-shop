import React, { useEffect, useMemo, useState } from 'react';
import {
  CoinPaymentMethod,
  FeaturedListingRequest,
  FeaturedListingSlot,
  FeaturedPlacement,
  LanguageCode,
  MarketplaceOrder,
  MonetizationSettings,
  Product,
  VerificationStatus,
} from '../types';
import { DEFAULT_MONETIZATION_SETTINGS } from '../data/initialData';
import { translations } from '../utils/translations';
import {
  fetchMonetizationSettings,
  fetchSupplierFeaturedRequestsAndSlots,
  fetchUserSubscriptionsAndSyncExpiry,
  submitFeaturedListingRequest,
  UserSubscriptionOverview,
} from '../services/monetizationService';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Sparkles,
  Upload,
} from 'lucide-react';

interface SupplierMonetizationSectionProps {
  lang: LanguageCode;
  userId: string;
  userName: string;
  userRole: 'supplier' | 'b2b_customer';
  verificationStatus: VerificationStatus;
  isSuspended: boolean;
  products: Product[];
  orders: MarketplaceOrder[];
  onOpenPlans?: () => void;
}

export const SupplierMonetizationSection: React.FC<SupplierMonetizationSectionProps> = ({
  lang,
  userId,
  userName,
  userRole,
  verificationStatus,
  isSuspended,
  products,
  orders,
  onOpenPlans,
}) => {
  const t = translations[lang];
  const [settings, setSettings] = useState<MonetizationSettings>(DEFAULT_MONETIZATION_SETTINGS);
  const [overview, setOverview] = useState<UserSubscriptionOverview | null>(null);
  const [featuredRequests, setFeaturedRequests] = useState<FeaturedListingRequest[]>([]);
  const [featuredSlots, setFeaturedSlots] = useState<FeaturedListingSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Featured Listing Request Form (Verified Suppliers only)
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id || 'jh-001');
  const [selectedRuleIdx, setSelectedRuleIdx] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<CoinPaymentMethod>('TELEBIRR');
  const [txId, setTxId] = useState('');
  const [paymentDateTime, setPaymentDateTime] = useState(new Date().toISOString().slice(0, 16));
  const [amountPaid, setAmountPaid] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedNum, setCopiedNum] = useState(false);

  const loadMonetization = async () => {
    setLoading(true);
    try {
      const [s, ov] = await Promise.all([
        fetchMonetizationSettings(),
        fetchUserSubscriptionsAndSyncExpiry(userId),
      ]);
      setSettings(s);
      setOverview(ov);

      if (userRole === 'supplier') {
        const feat = await fetchSupplierFeaturedRequestsAndSlots(userId);
        setFeaturedRequests(feat.requests);
        setFeaturedSlots(feat.slots);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load subscription and featured status.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMonetization();
  }, [userId, userRole]);

  const activeRule = settings.featuredPricing[selectedRuleIdx] || settings.featuredPricing[0] || null;
  const activeRulePriced =
    activeRule !== null && activeRule.priceETB !== null && activeRule.priceETB > 0;

  useEffect(() => {
    if (activeRule && activeRule.priceETB !== null && activeRule.priceETB > 0) {
      setAmountPaid(String(activeRule.priceETB));
    } else {
      setAmountPaid('');
    }
  }, [selectedRuleIdx, activeRule?.priceETB]);

  // Sales analytics summary for active PREMIUM subscribers
  const salesAnalytics = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    const completedOrders = activeOrders.filter((o) => o.status === 'completed');
    const totalSalesETB = activeOrders.reduce((s, o) => s + Number(o.subtotal || 0), 0);
    const completedSalesETB = completedOrders.reduce((s, o) => s + Number(o.subtotal || 0), 0);
    return {
      totalOrders: activeOrders.length,
      completedOrders: completedOrders.length,
      totalSalesETB,
      completedSalesETB,
    };
  }, [orders]);

  const isVerifiedSupplier =
    userRole === 'supplier' && verificationStatus === 'VERIFIED' && !isSuspended;

  const handleCopyNum = () => {
    navigator.clipboard.writeText(settings.receivingNumber);
    setCopiedNum(true);
    setTimeout(() => setCopiedNum(false), 2000);
  };

  const handleSubmitFeatured = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isVerifiedSupplier || !activeRule || !activeRulePriced || !activeRule.priceETB) return;
    if (!screenshotFile) {
      setNotice({
        type: 'error',
        text: 'Please upload a payment screenshot (PNG/JPG/WEBP, max 5 MB).',
      });
      return;
    }

    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod) {
      setNotice({ type: 'error', text: 'Please select a valid product.' });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      await submitFeaturedListingRequest({
        supplierId: userId,
        supplierName: userName,
        productId: prod.id,
        productCode: prod.code,
        productName: prod.name,
        productCategory: prod.category === 'basmati' ? 'basmati' : 'fresh',
        placement: activeRule.placement as FeaturedPlacement,
        durationDays: activeRule.durationDays,
        expectedPriceETB: activeRule.priceETB,
        amountPaidETB: Number(amountPaid),
        paymentMethod,
        receivingNumber: settings.receivingNumber,
        transactionId: txId,
        paymentDateTime,
        screenshotFile,
      });
      setTxId('');
      setScreenshotFile(null);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Gaaffiin Filatamaa ergameera! Mirkaneessa Super Admin eegaa jira.'
            : lang === 'am'
            ? 'የFilatamaa (Featured) ጥያቄ ተልኳል! የSuper Admin ማረጋገጫን ይጠብቁ።'
            : 'Featured listing request submitted (PENDING Super Admin approval)!',
      });
      await loadMonetization();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit featured request.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 text-xs text-[#637267]">
        Loading Plan &amp; Featured Visibility status...
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* SUBSCRIPTION STATUS + 7-DAY EXPIRY REMINDER + PREMIUM ANALYTICS */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Crown className="w-5 h-5 text-[#c2953e]" />
              <span>
                {lang === 'om'
                  ? 'Karoora Miseensummaa & Xiinxala'
                  : lang === 'am'
                  ? 'የአባልነት ዕቅድ እና ትንታኔ'
                  : 'Subscription Plan & Benefits'}
              </span>
            </h3>
            <p className="text-xs text-[#637267]">
              Current Plan:{' '}
              <strong className="text-[#143521]">
                {overview?.currentPlan === 'PREMIUM' ? 'PREMIUM' : 'FREE'}
              </strong>
              {overview?.activeSubscription && (
                <span className="font-mono-numbers ml-2">
                  ({overview.activeSubscription.startDate} →{' '}
                  {overview.activeSubscription.expiryDate} · {overview.daysRemaining}d left)
                </span>
              )}
            </p>
          </div>

          {onOpenPlans && (
            <button
              type="button"
              onClick={onOpenPlans}
              className="px-4 py-2 rounded-xl bg-[#143521] hover:bg-[#0c2416] text-white text-xs font-bold min-h-[40px]"
            >
              {overview?.currentPlan === 'PREMIUM' ? 'Renew / View Plans' : 'Upgrade on Plans Page'}
            </button>
          )}
        </div>

        {overview?.showSevenDayReminder && (
          <div className="p-3.5 rounded-xl bg-[#fef3c7] border border-[#f59e0b] text-[#92400e] text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              <strong>{t.expiryReminderBanner}</strong> ({overview.daysRemaining} days left — expires{' '}
              {overview.activeSubscription?.expiryDate}).
            </span>
          </div>
        )}

        {overview?.wasAutoDowngraded && (
          <div className="p-3.5 rounded-xl bg-[#f4f1ea] border border-[#d6cec0] text-[#143521] text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#9a6f1e] shrink-0" />
            <span>
              Your expired PREMIUM plan downgraded automatically to FREE with all existing data preserved.
            </span>
          </div>
        )}

        {/* PREMIUM SALES ANALYTICS PANEL */}
        {overview?.currentPlan === 'PREMIUM' && settings.premiumPlan.salesAnalytics && (
          <div className="p-4 rounded-xl bg-[#fdf8ec] border border-[#e5c987] space-y-2.5 text-xs">
            <div className="font-bold text-[#143521] flex items-center gap-1.5">
              <BarChart3 className="w-4 h-4 text-[#9a6f1e]" />
              <span>PREMIUM Sales Analytics Overview</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 bg-white rounded-lg border border-[#eee8db]">
                <span className="text-[10px] text-[#6e7d72] block">Active Orders</span>
                <strong className="text-base font-mono-numbers text-[#143521]">
                  {salesAnalytics.totalOrders}
                </strong>
              </div>
              <div className="p-2.5 bg-white rounded-lg border border-[#eee8db]">
                <span className="text-[10px] text-[#6e7d72] block">Completed Orders</span>
                <strong className="text-base font-mono-numbers text-[#1e582e]">
                  {salesAnalytics.completedOrders}
                </strong>
              </div>
              <div className="p-2.5 bg-white rounded-lg border border-[#eee8db]">
                <span className="text-[10px] text-[#6e7d72] block">Order Volume</span>
                <strong className="text-base font-mono-numbers text-[#143521]">
                  {salesAnalytics.totalSalesETB.toLocaleString('en-ET')} ETB
                </strong>
              </div>
              <div className="p-2.5 bg-white rounded-lg border border-[#eee8db]">
                <span className="text-[10px] text-[#6e7d72] block">Completed Value</span>
                <strong className="text-base font-mono-numbers text-[#1e582e]">
                  {salesAnalytics.completedSalesETB.toLocaleString('en-ET')} ETB
                </strong>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SUPPLIER FEATURED LISTINGS ("FILATAMAA") REQUEST & ACTIVE SLOTS */}
      {userRole === 'supplier' && (
        <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
            <div>
              <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#c2953e]" />
                <span>Featured Listings (“Filatamaa”) — Promote Product or Basmati Grade</span>
              </h3>
              <p className="text-[#637267]">
                Verified suppliers can request featured home page or category-top placement. Approved slots rotate fairly and end automatically.
              </p>
            </div>
          </div>

          {notice && (
            <div
              className={`p-3 rounded-xl flex items-center gap-2 ${
                notice.type === 'success'
                  ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
                  : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
              }`}
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{notice.text}</span>
            </div>
          )}

          {!isVerifiedSupplier ? (
            <div className="p-3.5 rounded-xl bg-[#fef3c7] border border-[#f59e0b] text-[#92400e]">
              Your supplier account must be <strong>VERIFIED (Mirkanaa’e)</strong> and not suspended to request Featured Listings.
            </div>
          ) : !activeRulePriced ? (
            <div className="p-3.5 rounded-xl bg-[#fdf8ec] border border-[#e5c987] text-[#9a6f1e]">
              {t.priceSetByAdminNotice}
            </div>
          ) : (
            <form onSubmit={handleSubmitFeatured} className="space-y-3">
              <div className="p-3 rounded-xl bg-[#fdf8ec] border border-[#e5c987] flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#9a6f1e] block">
                    Pay via Telebirr / EBIRR ({settings.receivingAccountName})
                  </span>
                  <span className="text-sm font-bold font-mono-numbers text-[#143521]">
                    {settings.receivingNumber}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyNum}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521] inline-flex items-center gap-1"
                >
                  {copiedNum ? <Check className="w-3.5 h-3.5 text-[#1e582e]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedNum ? t.copiedText : t.copyText}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#143521] mb-1">
                    Product / Basmati Grade *
                  </label>
                  <select
                    value={selectedProductId}
                    onChange={(e) => setSelectedProductId(e.target.value)}
                    className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  >
                    {products
                      .filter((p) => p.is_available)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.category === 'basmati' ? 'Basmati KG' : p.salesUnit})
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#143521] mb-1">
                    Placement &amp; Duration Package *
                  </label>
                  <select
                    value={selectedRuleIdx}
                    onChange={(e) => setSelectedRuleIdx(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  >
                    {settings.featuredPricing.map((fp, idx) => (
                      <option key={`${fp.placement}-${fp.durationDays}-${idx}`} value={idx}>
                        {fp.placement === 'HOME_PAGE' ? 'Home Page' : 'Category Top'} · {fp.durationDays}d —{' '}
                        {fp.priceETB !== null && fp.priceETB > 0
                          ? `${fp.priceETB.toLocaleString('en-ET')} ETB`
                          : 'Not priced by Admin'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#143521] mb-1">Method</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as CoinPaymentMethod)}
                    className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  >
                    <option value="TELEBIRR">Telebirr</option>
                    <option value="EBIRR">EBIRR</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#143521] mb-1">Amount Paid (ETB) *</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={amountPaid}
                    onChange={(e) => setAmountPaid(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#143521] mb-1">Transaction ID *</label>
                  <input
                    type="text"
                    required
                    minLength={4}
                    value={txId}
                    onChange={(e) => setTxId(e.target.value)}
                    placeholder="Unique TxID"
                    className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#143521] mb-1">Date &amp; Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={paymentDateTime}
                    onChange={(e) => setPaymentDateTime(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
                <label className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 border-2 border-dashed border-[#cfc7b8] rounded-xl bg-[#faf9f6] hover:bg-[#f4f1ea] cursor-pointer font-semibold text-[#143521]">
                  <Upload className="w-4 h-4 text-[#c2953e]" />
                  <span className="truncate">
                    {screenshotFile ? screenshotFile.name : 'Upload Payment Screenshot (max 5 MB)'}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                  />
                </label>

                <button
                  type="submit"
                  disabled={submitting || !activeRulePriced}
                  className="px-5 py-2.5 rounded-xl bg-[#143521] hover:bg-[#0c2416] text-white font-bold min-h-[44px] disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Submit Featured Request'}
                </button>
              </div>
            </form>
          )}

          {/* Supplier Featured Requests & Slots History */}
          {(featuredRequests.length > 0 || featuredSlots.length > 0) && (
            <div className="pt-3 border-t border-[#eee8db] space-y-2">
              <div className="font-bold text-[#143521]">Your Featured Requests &amp; Active Slots</div>
              {featuredSlots.map((slot) => (
                <div
                  key={slot.id}
                  className="p-2.5 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] flex items-center justify-between gap-2"
                >
                  <div>
                    <strong className="text-[#143521]">{slot.productName}</strong> ·{' '}
                    <span>{slot.placement === 'HOME_PAGE' ? 'Home Page' : 'Category Top'}</span>
                    <div className="text-[11px] font-mono-numbers text-[#465348]">
                      Filatamaa: {slot.startDate} → {slot.endDate}
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 font-bold text-[#1e582e]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{slot.isActive ? 'ACTIVE' : 'ENDED'}</span>
                  </span>
                </div>
              ))}
              {featuredRequests
                .filter((r) => r.status !== 'APPROVED')
                .map((req) => (
                  <div
                    key={req.id}
                    className="p-2.5 rounded-xl bg-[#faf9f6] border border-[#eee8db] flex items-center justify-between gap-2"
                  >
                    <div>
                      <strong className="text-[#143521]">{req.productName}</strong> ·{' '}
                      {req.placement} ({req.durationDays}d) ·{' '}
                      <span className="font-mono-numbers">
                        {req.amountPaidETB.toLocaleString('en-ET')} ETB
                      </span>
                      {req.rejectionReason && (
                        <div className="text-[11px] text-[#991b1b]">Note: {req.rejectionReason}</div>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                        req.status === 'REJECTED'
                          ? 'bg-[#fee2e2] text-[#991b1b]'
                          : 'bg-[#fef3c7] text-[#92400e]'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
