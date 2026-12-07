import React, { useEffect, useState } from 'react';
import {
  BannerPlacement,
  BannerRevenueRecord,
  FeaturedListingRequest,
  FeaturedListingSlot,
  FeaturedPlacement,
  FeaturedPricingRule,
  LanguageCode,
  MonetizationSettings,
  SponsorBanner,
  SubscriptionRecord,
} from '../types';
import {
  adminApproveFeaturedRequest,
  adminApproveSubscription,
  adminDeleteSponsorBanner,
  adminDowngradeSubscriptionToFree,
  adminRejectFeaturedRequest,
  adminRejectSubscription,
  adminSaveMonetizationSettings,
  adminSaveSponsorBanner,
  adminToggleFeaturedSlotActive,
  adminToggleSponsorBannerActive,
  loadPrivateMonetizationProofUrl,
} from '../services/monetizationService';
import {
  CheckCircle2,
  Crown,
  Eye,
  Megaphone,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';

interface AdminMonetizationPanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminName: string;
  settings: MonetizationSettings;
  subscriptions: SubscriptionRecord[];
  featuredRequests: FeaturedListingRequest[];
  featuredSlots: FeaturedListingSlot[];
  sponsorBanners: SponsorBanner[];
  bannerRevenues: BannerRevenueRecord[];
  onRefresh: () => Promise<void>;
  onNotice: (notice: { type: 'success' | 'error'; text: string } | null) => void;
  onZoomImage: (url: string) => void;
}

export const AdminMonetizationPanel: React.FC<AdminMonetizationPanelProps> = ({
  adminUid,
  adminName,
  settings,
  subscriptions,
  featuredRequests,
  featuredSlots,
  sponsorBanners,
  bannerRevenues,
  onRefresh,
  onNotice,
  onZoomImage,
}) => {
  const [busy, setBusy] = useState(false);

  // Plan & Featured Pricing Form State
  const [receivingNumber, setReceivingNumber] = useState(settings.receivingNumber);
  const [receivingName, setReceivingName] = useState(settings.receivingAccountName);
  const [freeNameEn, setFreeNameEn] = useState(settings.freePlan.nameEn);
  const [freeFeaturesText, setFreeFeaturesText] = useState(settings.freePlan.featuresEn.join('\n'));
  const [premNameEn, setPremNameEn] = useState(settings.premiumPlan.nameEn);
  const [premMonthly, setPremMonthly] = useState(
    settings.premiumPlan.monthlyPriceETB !== null ? String(settings.premiumPlan.monthlyPriceETB) : ''
  );
  const [premYearly, setPremYearly] = useState(
    settings.premiumPlan.yearlyPriceETB !== null ? String(settings.premiumPlan.yearlyPriceETB) : ''
  );
  const [premFeaturesText, setPremFeaturesText] = useState(
    settings.premiumPlan.featuresEn.join('\n')
  );
  const [premPriority, setPremPriority] = useState(settings.premiumPlan.priorityInSearch);
  const [premAnalytics, setPremAnalytics] = useState(settings.premiumPlan.salesAnalytics);
  const [featuredPricing, setFeaturedPricing] = useState<FeaturedPricingRule[]>(
    settings.featuredPricing
  );

  // Review reasons & Private proof URLs
  const [subReasons, setSubReasons] = useState<Record<string, string>>({});
  const [featReasons, setFeatReasons] = useState<Record<string, string>>({});
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});

  // Sponsor Banner Manager State
  const [editingBanner, setEditingBanner] = useState<SponsorBanner | null>(null);
  const [bannerSponsorName, setBannerSponsorName] = useState('');
  const [bannerImageFile, setBannerImageFile] = useState<File | null>(null);
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [bannerLinkUrl, setBannerLinkUrl] = useState('');
  const [bannerPlacement, setBannerPlacement] = useState<BannerPlacement>('HOME_PAGE');
  const [bannerStartDate, setBannerStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [bannerEndDate, setBannerEndDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );
  const [bannerFeeETB, setBannerFeeETB] = useState('0');
  const [bannerIsActive, setBannerIsActive] = useState(true);

  useEffect(() => {
    setReceivingNumber(settings.receivingNumber);
    setReceivingName(settings.receivingAccountName);
    setFreeNameEn(settings.freePlan.nameEn);
    setFreeFeaturesText(settings.freePlan.featuresEn.join('\n'));
    setPremNameEn(settings.premiumPlan.nameEn);
    setPremMonthly(
      settings.premiumPlan.monthlyPriceETB !== null ? String(settings.premiumPlan.monthlyPriceETB) : ''
    );
    setPremYearly(
      settings.premiumPlan.yearlyPriceETB !== null ? String(settings.premiumPlan.yearlyPriceETB) : ''
    );
    setPremFeaturesText(settings.premiumPlan.featuresEn.join('\n'));
    setPremPriority(settings.premiumPlan.priorityInSearch);
    setPremAnalytics(settings.premiumPlan.salesAnalytics);
    setFeaturedPricing(settings.featuredPricing);
  }, [settings]);

  const handleLoadProofImage = async (id: string, path: string, fallbackUrl?: string | null) => {
    const url = (await loadPrivateMonetizationProofUrl(path)) || fallbackUrl || '';
    if (url) {
      setProofUrls((p) => ({ ...p, [id]: url }));
      onZoomImage(url);
    } else {
      onNotice({ type: 'error', text: 'Screenshot not available.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onNotice(null);
    try {
      const parseNullable = (val: string): number | null => {
        const trimmed = val.trim();
        if (!trimmed) return null;
        const n = Number(trimmed);
        return Number.isFinite(n) && n >= 0 ? n : null;
      };

      const freeLines = freeFeaturesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const premLines = premFeaturesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      await adminSaveMonetizationSettings({
        settings: {
          id: 'monetization',
          receivingNumber,
          receivingAccountName: receivingName,
          freePlan: {
            ...settings.freePlan,
            nameEn: freeNameEn,
            featuresEn: freeLines.length > 0 ? freeLines : settings.freePlan.featuresEn,
          },
          premiumPlan: {
            ...settings.premiumPlan,
            nameEn: premNameEn,
            monthlyPriceETB: parseNullable(premMonthly),
            yearlyPriceETB: parseNullable(premYearly),
            featuresEn: premLines.length > 0 ? premLines : settings.premiumPlan.featuresEn,
            priorityInSearch: premPriority,
            salesAnalytics: premAnalytics,
          },
          featuredPricing,
        },
        adminUid,
        adminName,
      });

      onNotice({ type: 'success', text: 'Subscription plans & featured slot pricing saved.' });
      await onRefresh();
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save plan settings.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onNotice(null);
    try {
      await adminSaveSponsorBanner({
        existingBanner: editingBanner,
        sponsorName: bannerSponsorName,
        imageFile: bannerImageFile,
        imageUrlInput: bannerImageUrl,
        linkUrl: bannerLinkUrl,
        placement: bannerPlacement,
        startDate: bannerStartDate,
        endDate: bannerEndDate,
        feeETB: Number(bannerFeeETB || 0),
        isActive: bannerIsActive,
        adminUid,
      });
      setEditingBanner(null);
      setBannerSponsorName('');
      setBannerImageFile(null);
      setBannerImageUrl('');
      setBannerLinkUrl('');
      setBannerFeeETB('0');
      onNotice({ type: 'success', text: 'Sponsor banner ("Beeksisa") saved.' });
      await onRefresh();
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save sponsor banner.',
      });
    } finally {
      setBusy(false);
    }
  };

  const pendingSubs = subscriptions.filter((s) => s.status === 'PENDING');
  const activeOrPastSubs = subscriptions.filter((s) => s.status !== 'PENDING');
  const pendingFeat = featuredRequests.filter((f) => f.status === 'PENDING');

  return (
    <div className="space-y-6 text-xs">
      {/* 1. PLAN & FEATURED PRICING CONFIG */}
      <form
        onSubmit={handleSaveSettings}
        className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Crown className="w-5 h-5 text-[#c2953e]" />
              <span>Plans (FREE / PREMIUM) &amp; Featured Slot Pricing</span>
            </h2>
            <p className="text-[#637267]">
              Set plan names, monthly/yearly ETB prices, benefits, and Featured slot prices. Leave blank to keep pending (never hardcoded).
            </p>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143521] hover:bg-[#0c2416] text-white font-bold min-h-[40px]"
          >
            <Save className="w-4 h-4 text-[#f0d494]" />
            <span>Save Plan Settings</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Receiving Telebirr / EBIRR Number
            </label>
            <input
              type="text"
              value={receivingNumber}
              onChange={(e) => setReceivingNumber(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Account Holder Name</label>
            <input
              type="text"
              value={receivingName}
              onChange={(e) => setReceivingName(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* FREE PLAN CONFIG */}
          <div className="p-4 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] space-y-3">
            <div className="font-bold text-[#1e582e] uppercase text-[11px]">
              FREE Plan Configuration (Core Features Preserved)
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Plan Name (EN)</label>
              <input
                type="text"
                value={freeNameEn}
                onChange={(e) => setFreeNameEn(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                FREE Benefits (one per line)
              </label>
              <textarea
                rows={4}
                value={freeFeaturesText}
                onChange={(e) => setFreeFeaturesText(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
              />
            </div>
          </div>

          {/* PREMIUM PLAN CONFIG */}
          <div className="p-4 rounded-xl bg-[#fdf8ec] border border-[#e5c987] space-y-3">
            <div className="font-bold text-[#9a6f1e] uppercase text-[11px]">
              PREMIUM Plan Configuration (Supplier &amp; B2B)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block font-semibold text-[#143521] mb-1">Plan Name</label>
                <input
                  type="text"
                  value={premNameEn}
                  onChange={(e) => setPremNameEn(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#143521] mb-1">Monthly (ETB)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="Unset"
                  value={premMonthly}
                  onChange={(e) => setPremMonthly(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#143521] mb-1">Yearly (ETB)</label>
                <input
                  type="number"
                  min="0"
                  placeholder="Unset"
                  value={premYearly}
                  onChange={(e) => setPremYearly(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                PREMIUM Benefits (one per line)
              </label>
              <textarea
                rows={3}
                value={premFeaturesText}
                onChange={(e) => setPremFeaturesText(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
              />
            </div>
            <div className="flex flex-wrap gap-4 pt-1">
              <label className="inline-flex items-center gap-2 font-semibold text-[#143521]">
                <input
                  type="checkbox"
                  checked={premPriority}
                  onChange={(e) => setPremPriority(e.target.checked)}
                />
                <span>Priority in Directory &amp; Search</span>
              </label>
              <label className="inline-flex items-center gap-2 font-semibold text-[#143521]">
                <input
                  type="checkbox"
                  checked={premAnalytics}
                  onChange={(e) => setPremAnalytics(e.target.checked)}
                />
                <span>Enable Sales Analytics Dashboard</span>
              </label>
            </div>
          </div>
        </div>

        {/* FEATURED LISTINGS PRICING MATRIX */}
        <div className="space-y-2.5 pt-2 border-t border-[#eee8db]">
          <div className="flex items-center justify-between">
            <span className="font-bold text-[#143521]">
              Featured Listings (“Filatamaa”) Prices per Placement &amp; Duration
            </span>
            <button
              type="button"
              onClick={() =>
                setFeaturedPricing((prev) => [
                  ...prev,
                  { placement: 'HOME_PAGE', durationDays: 14, priceETB: null },
                ])
              }
              className="px-2.5 py-1 rounded-lg bg-[#f4f1ea] border border-[#d6cec0] font-bold text-[#143521] inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> Add Tier
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {featuredPricing.map((rule, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[#faf9f6] border border-[#d6cec0] space-y-2"
              >
                <select
                  value={rule.placement}
                  onChange={(e) =>
                    setFeaturedPricing((prev) =>
                      prev.map((r, i) =>
                        i === idx
                          ? { ...r, placement: e.target.value as FeaturedPlacement }
                          : r
                      )
                    )
                  }
                  className="w-full px-2 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-semibold"
                >
                  <option value="HOME_PAGE">Home Page</option>
                  <option value="CATEGORY_TOP">Category Top</option>
                </select>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="number"
                    min="1"
                    value={rule.durationDays}
                    onChange={(e) =>
                      setFeaturedPricing((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, durationDays: Number(e.target.value || 7) } : r
                        )
                      )
                    }
                    placeholder="Days"
                    className="w-full px-2 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
                  />
                  <input
                    type="number"
                    min="0"
                    value={rule.priceETB !== null ? String(rule.priceETB) : ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      setFeaturedPricing((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, priceETB: raw ? Number(raw) : null } : r
                        )
                      );
                    }}
                    placeholder="ETB (Unset)"
                    className="w-full px-2 py-1.5 bg-white border border-[#d6cec0] rounded-lg font-mono-numbers"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </form>

      {/* 2. PENDING SUBSCRIPTIONS APPROVAL QUEUE */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <h3 className="text-base font-bold text-[#143521] font-display">
          Pending Subscription Upgrades ({pendingSubs.length})
        </h3>
        {pendingSubs.length === 0 ? (
          <p className="text-[#6e7d72]">No pending subscription payments.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingSubs.map((sub) => (
              <div
                key={sub.id}
                className="p-4 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#143521]">{sub.userName}</strong>
                  <span className="px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] font-bold uppercase text-[10px]">
                    {sub.userRole} · {sub.billingCycle}
                  </span>
                </div>
                <div className="font-mono-numbers text-[#3f4d42]">
                  Paid: <strong>{sub.amountPaidETB.toLocaleString('en-ET')} ETB</strong> (Expected:{' '}
                  {sub.expectedPriceETB.toLocaleString('en-ET')} ETB) via {sub.paymentMethod}
                </div>
                <div className="font-mono-numbers text-[11px] text-[#637267]">
                  TxID: <strong>{sub.transactionId}</strong> · {sub.paymentDateTime}
                </div>

                {proofUrls[sub.id] && (
                  <img
                    src={proofUrls[sub.id]}
                    alt="Subscription payment proof"
                    className="w-full h-36 object-cover rounded-lg border border-[#d6cec0] cursor-pointer"
                    onClick={() => onZoomImage(proofUrls[sub.id])}
                  />
                )}

                <button
                  type="button"
                  onClick={() => handleLoadProofImage(sub.id, sub.screenshotPath, sub.screenshotUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                >
                  <Eye className="w-3.5 h-3.5" /> View Payment Screenshot
                </button>

                <input
                  type="text"
                  value={subReasons[sub.id] || ''}
                  onChange={(e) => setSubReasons((p) => ({ ...p, [sub.id]: e.target.value }))}
                  placeholder="Rejection note if rejecting..."
                  className="w-full px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await adminApproveSubscription({
                          sub,
                          priorityInSearch: settings.premiumPlan.priorityInSearch,
                          adminUid,
                          adminName,
                        });
                        onNotice({ type: 'success', text: `Activated PREMIUM for ${sub.userName}.` });
                        await onRefresh();
                      } catch (e) {
                        onNotice({
                          type: 'error',
                          text: e instanceof Error ? e.message : 'Approval failed.',
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex-1 py-2 rounded-lg bg-[#143521] hover:bg-[#0c2416] text-white font-bold inline-flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve &amp; Activate
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await adminRejectSubscription({
                          subId: sub.id,
                          reason: subReasons[sub.id] || 'Payment could not be verified.',
                          adminUid,
                          adminName,
                        });
                        onNotice({ type: 'success', text: `Rejected request for ${sub.userName}.` });
                        await onRefresh();
                      } catch (e) {
                        onNotice({
                          type: 'error',
                          text: e instanceof Error ? e.message : 'Reject failed.',
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-2 rounded-lg bg-[#fee2e2] text-[#991b1b] font-bold inline-flex items-center gap-1"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeOrPastSubs.length > 0 && (
          <div className="pt-3 border-t border-[#eee8db] overflow-x-auto">
            <div className="font-bold text-[#143521] mb-2">
              All Subscribers ({activeOrPastSubs.length})
            </div>
            <table className="w-full text-left min-w-[600px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2 px-3">User</th>
                  <th className="py-2 px-3">Cycle</th>
                  <th className="py-2 px-3">Paid</th>
                  <th className="py-2 px-3">Dates</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {activeOrPastSubs.map((sub) => (
                  <tr key={sub.id}>
                    <td className="py-2 px-3 font-bold text-[#143521]">
                      {sub.userName} ({sub.userRole})
                    </td>
                    <td className="py-2 px-3">{sub.billingCycle}</td>
                    <td className="py-2 px-3 font-mono-numbers">
                      {sub.amountPaidETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2 px-3 font-mono-numbers">
                      {sub.startDate ? `${sub.startDate} → ${sub.expiryDate}` : '—'}
                    </td>
                    <td className="py-2 px-3 font-bold">{sub.status}</td>
                    <td className="py-2 px-3 text-right">
                      {sub.status === 'ACTIVE' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await adminDowngradeSubscriptionToFree({
                                sub,
                                adminUid,
                                adminName,
                              });
                              await onRefresh();
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2 py-1 rounded bg-[#f4f1ea] hover:bg-[#e5dfd2] font-semibold text-[#143521]"
                        >
                          Downgrade to FREE
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. FEATURED LISTINGS ("FILATAMAA") REQUESTS & SLOTS */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#c2953e]" />
          <span>Featured Listings (“Filatamaa”) Queue ({pendingFeat.length} pending)</span>
        </h3>

        {pendingFeat.length === 0 ? (
          <p className="text-[#6e7d72]">No pending Featured Listing requests.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pendingFeat.map((req) => (
              <div
                key={req.id}
                className="p-4 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-[#143521]">{req.productName}</strong>
                  <span className="px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] font-bold text-[10px]">
                    {req.placement} · {req.durationDays}d
                  </span>
                </div>
                <div className="text-[#465348]">
                  Supplier: <strong>{req.supplierName}</strong>
                </div>
                <div className="font-mono-numbers text-[11px]">
                  Paid: <strong>{req.amountPaidETB.toLocaleString('en-ET')} ETB</strong> via{' '}
                  {req.paymentMethod} · TxID: <strong>{req.transactionId}</strong>
                </div>

                <button
                  type="button"
                  onClick={() => handleLoadProofImage(req.id, req.screenshotPath, req.screenshotUrl)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                >
                  <Eye className="w-3.5 h-3.5" /> View Payment Screenshot
                </button>

                <input
                  type="text"
                  value={featReasons[req.id] || ''}
                  onChange={(e) => setFeatReasons((p) => ({ ...p, [req.id]: e.target.value }))}
                  placeholder="Rejection note..."
                  className="w-full px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                />

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await adminApproveFeaturedRequest({ req, adminUid, adminName });
                        onNotice({
                          type: 'success',
                          text: `Approved Filatamaa slot for ${req.productName}.`,
                        });
                        await onRefresh();
                      } catch (e) {
                        onNotice({
                          type: 'error',
                          text: e instanceof Error ? e.message : 'Approval failed.',
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="flex-1 py-2 rounded-lg bg-[#143521] hover:bg-[#0c2416] text-white font-bold"
                  >
                    Approve &amp; Feature
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await adminRejectFeaturedRequest({
                          reqId: req.id,
                          reason: featReasons[req.id] || 'Payment could not be verified.',
                          adminUid,
                          adminName,
                        });
                        await onRefresh();
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3 py-2 rounded-lg bg-[#fee2e2] text-[#991b1b] font-bold"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {featuredSlots.length > 0 && (
          <div className="pt-3 border-t border-[#eee8db] overflow-x-auto">
            <div className="font-bold text-[#143521] mb-2">
              Published Featured Slots ({featuredSlots.length})
            </div>
            <table className="w-full text-left min-w-[600px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Supplier</th>
                  <th className="py-2 px-3">Placement</th>
                  <th className="py-2 px-3">Window</th>
                  <th className="py-2 px-3">State</th>
                  <th className="py-2 px-3 text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {featuredSlots.map((slot) => (
                  <tr key={slot.id}>
                    <td className="py-2 px-3 font-bold text-[#143521]">{slot.productName}</td>
                    <td className="py-2 px-3">{slot.supplierName}</td>
                    <td className="py-2 px-3">{slot.placement}</td>
                    <td className="py-2 px-3 font-mono-numbers">
                      {slot.startDate} → {slot.endDate}
                    </td>
                    <td className="py-2 px-3 font-bold">
                      {slot.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await adminToggleFeaturedSlotActive(slot.id, !slot.isActive);
                            await onRefresh();
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded bg-[#f4f1ea] hover:bg-[#e5dfd2] font-bold text-[#143521]"
                      >
                        {slot.isActive ? 'Pause' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 4. SPONSOR BANNERS ("BEEKSISA" — ADMIN ONLY, NO SELF-SERVE ADS) */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-5">
        <div>
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-[#c2953e]" />
            <span>Sponsor Banners (“Beeksisa”) — Admin Managed Only</span>
          </h3>
          <p className="text-[#637267]">
            Upload or link sponsor banners with strict start/end dates and placement. Marked explicitly as “Beeksisa”. Zero health or export claims.
          </p>
        </div>

        <form
          onSubmit={handleSaveBanner}
          className="p-4 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Sponsor Name *</label>
              <input
                type="text"
                required
                value={bannerSponsorName}
                onChange={(e) => setBannerSponsorName(e.target.value)}
                placeholder="e.g. Hararghe Logistics"
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Placement *</label>
              <select
                value={bannerPlacement}
                onChange={(e) => setBannerPlacement(e.target.value as BannerPlacement)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
              >
                <option value="HOME_PAGE">Home Page</option>
                <option value="CATEGORY_TOP">Category Top</option>
                <option value="BASMATI_TOP">Basmati Top</option>
                <option value="DIRECTORY_TOP">Directory Top</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                Banner Income Fee (ETB, Private)
              </label>
              <input
                type="number"
                min="0"
                value={bannerFeeETB}
                onChange={(e) => setBannerFeeETB(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                Link URL (https:// optional)
              </label>
              <input
                type="url"
                value={bannerLinkUrl}
                onChange={(e) => setBannerLinkUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Start Date *</label>
              <input
                type="date"
                required
                value={bannerStartDate}
                onChange={(e) => setBannerStartDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#143521] mb-1">End Date *</label>
              <input
                type="date"
                required
                value={bannerEndDate}
                onChange={(e) => setBannerEndDate(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <label className="flex items-center justify-center gap-2 px-3 py-2.5 border-2 border-dashed border-[#cfc7b8] rounded-xl bg-white hover:bg-[#f4f1ea] cursor-pointer font-semibold text-[#143521]">
              <Upload className="w-4 h-4 text-[#c2953e]" />
              <span className="truncate">
                {bannerImageFile ? bannerImageFile.name : 'Upload Banner Image (max 5 MB)'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/webp"
                className="hidden"
                onChange={(e) => setBannerImageFile(e.target.files?.[0] || null)}
              />
            </label>

            <input
              type="url"
              value={bannerImageUrl}
              onChange={(e) => setBannerImageUrl(e.target.value)}
              placeholder="Or paste https:// image URL"
              className="w-full px-3 py-2.5 bg-white border border-[#d6cec0] rounded-xl"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 font-semibold text-[#143521]">
              <input
                type="checkbox"
                checked={bannerIsActive}
                onChange={(e) => setBannerIsActive(e.target.checked)}
              />
              <span>Active (visible within dates)</span>
            </label>

            <div className="flex gap-2">
              {editingBanner && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingBanner(null);
                    setBannerSponsorName('');
                    setBannerImageUrl('');
                    setBannerLinkUrl('');
                    setBannerFeeETB('0');
                  }}
                  className="px-3 py-2 rounded-xl bg-[#f1ede4] font-bold text-[#143521]"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2.5 rounded-xl bg-[#143521] hover:bg-[#0c2416] text-white font-bold min-h-[42px]"
              >
                {editingBanner ? 'Update Sponsor Banner' : 'Add Sponsor Banner'}
              </button>
            </div>
          </div>
        </form>

        {sponsorBanners.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sponsorBanners.map((b) => {
              const rev = bannerRevenues.find((r) => r.bannerId === b.id);
              return (
                <div
                  key={b.id}
                  className="p-3.5 rounded-xl border border-[#ded7ca] bg-white space-y-2.5"
                >
                  <img
                    src={b.imageUrl}
                    alt={b.sponsorName}
                    loading="lazy"
                    className="w-full h-28 object-cover rounded-lg bg-[#f4f1ea]"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="px-2 py-0.5 rounded bg-[#143521] text-[#f0d494] text-[10px] font-bold uppercase mr-1.5">
                        Beeksisa
                      </span>
                      <strong className="text-[#143521]">{b.sponsorName}</strong>
                    </div>
                    <span
                      className={`font-bold text-[11px] ${
                        b.isActive ? 'text-[#1e582e]' : 'text-[#6e7d72]'
                      }`}
                    >
                      {b.isActive ? 'ACTIVE' : 'PAUSED'}
                    </span>
                  </div>
                  <div className="font-mono-numbers text-[11px] text-[#637267]">
                    {b.placement} · {b.startDate} → {b.endDate} · Fee:{' '}
                    <strong>{(rev?.feeETB ?? 0).toLocaleString('en-ET')} ETB</strong>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBanner(b);
                        setBannerSponsorName(b.sponsorName);
                        setBannerImageUrl(b.imageUrl);
                        setBannerLinkUrl(b.linkUrl || '');
                        setBannerPlacement(b.placement);
                        setBannerStartDate(b.startDate);
                        setBannerEndDate(b.endDate);
                        setBannerFeeETB(String(rev?.feeETB ?? 0));
                        setBannerIsActive(b.isActive);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#f4f1ea] font-bold text-[#143521]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await adminToggleSponsorBannerActive(b.id, !b.isActive);
                          await onRefresh();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#ecf7ed] font-bold text-[#1e582e]"
                    >
                      {b.isActive ? 'Pause' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await adminDeleteSponsorBanner(b.id);
                          await onRefresh();
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#fee2e2] text-[#991b1b] ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
