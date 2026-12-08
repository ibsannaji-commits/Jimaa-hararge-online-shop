import React, { useEffect, useState } from 'react';
import {
  CoinPaymentMethod,
  LanguageCode,
  MonetizationSettings,
  PlanBillingCycle,
} from '../types';
import { DEFAULT_MONETIZATION_SETTINGS } from '../data/initialData';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchMonetizationSettings,
  fetchUserSubscriptionsAndSyncExpiry,
  submitSubscriptionPayment,
  UserSubscriptionOverview,
} from '../services/monetizationService';
import {
  AlertCircle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Sparkles,
  Upload,
  AlertTriangle,
} from 'lucide-react';

interface PlansPageProps {
  lang: LanguageCode;
  onOpenPortal: () => void;
}

export const PlansPage: React.FC<PlansPageProps> = ({ lang, onOpenPortal }) => {
  const t = translations[lang];
  const { firebaseUser, profile, effectiveRole, isApproved, isAccountActive } = useAuth();

  const [settings, setSettings] = useState<MonetizationSettings>(DEFAULT_MONETIZATION_SETTINGS);
  const [overview, setOverview] = useState<UserSubscriptionOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Payment Checkout State
  const [billingCycle, setBillingCycle] = useState<PlanBillingCycle>('MONTHLY');
  const [paymentMethod, setPaymentMethod] = useState<CoinPaymentMethod>('TELEBIRR');
  const [transactionId, setTransactionId] = useState('');
  const [paymentDateTime, setPaymentDateTime] = useState(
    new Date().toISOString().slice(0, 16)
  );
  const [amountPaid, setAmountPaid] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedNum, setCopiedNum] = useState(false);

  const isEligibleRole = effectiveRole === 'supplier' || effectiveRole === 'b2b_customer';

  const loadData = async () => {
    setLoading(true);
    try {
      const s = await fetchMonetizationSettings();
      setSettings(s);
      if (firebaseUser) {
        const ov = await fetchUserSubscriptionsAndSyncExpiry(firebaseUser.uid);
        setOverview(ov);
      } else {
        setOverview(null);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to load Plans.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [firebaseUser?.uid]);

  const freeFeatures =
    lang === 'om'
      ? settings.freePlan.featuresOm
      : lang === 'am'
      ? settings.freePlan.featuresAm
      : settings.freePlan.featuresEn;

  const premiumFeatures =
    lang === 'om'
      ? settings.premiumPlan.featuresOm
      : lang === 'am'
      ? settings.premiumPlan.featuresAm
      : settings.premiumPlan.featuresEn;

  const freeName =
    lang === 'om'
      ? settings.freePlan.nameOm
      : lang === 'am'
      ? settings.freePlan.nameAm
      : settings.freePlan.nameEn;

  const premiumName =
    lang === 'om'
      ? settings.premiumPlan.nameOm
      : lang === 'am'
      ? settings.premiumPlan.nameAm
      : settings.premiumPlan.nameEn;

  const selectedPriceETB =
    billingCycle === 'YEARLY'
      ? settings.premiumPlan.yearlyPriceETB
      : settings.premiumPlan.monthlyPriceETB;

  const isPremiumPriced =
    selectedPriceETB !== null && selectedPriceETB !== undefined && selectedPriceETB > 0;

  useEffect(() => {
    if (selectedPriceETB !== null && selectedPriceETB > 0) {
      setAmountPaid(String(selectedPriceETB));
    } else {
      setAmountPaid('');
    }
  }, [billingCycle, selectedPriceETB]);

  const handleCopyReceivingNumber = () => {
    navigator.clipboard.writeText(settings.receivingNumber);
    setCopiedNum(true);
    setTimeout(() => setCopiedNum(false), 2000);
  };

  const handleSubmitUpgrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !isApproved || !isAccountActive || !isEligibleRole) return;
    if (!isPremiumPriced || !selectedPriceETB) {
      setNotice({ type: 'error', text: t.priceSetByAdminNotice });
      return;
    }
    if (!screenshotFile) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Suuraa ragaa kaffaltii olkaa’i.'
            : lang === 'am'
            ? 'እባክዎ የክፍያ ማረጋገጫ ስክሪንሾት ያስገቡ።'
            : 'Please upload your Telebirr or EBIRR payment screenshot.',
      });
      return;
    }

    setSubmitting(true);
    setNotice(null);
    try {
      await submitSubscriptionPayment({
        userId: firebaseUser.uid,
        userName: profile.account.displayName,
        userRole: effectiveRole === 'b2b_customer' ? 'b2b_customer' : 'supplier',
        billingCycle,
        expectedPriceETB: selectedPriceETB,
        amountPaidETB: Number(amountPaid),
        paymentMethod,
        receivingNumber: settings.receivingNumber,
        transactionId,
        paymentDateTime,
        screenshotFile,
      });

      setTransactionId('');
      setScreenshotFile(null);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Gaaffiin guddisaa PREMIUM ergameera! Mirkaneessa Super Admin eegaa jira (PENDING).'
            : lang === 'am'
            ? 'የPREMIUM ማሻሻያ ጥያቄዎ ተልኳል! የSuper Admin ማረጋገጫን በመጠበቅ ላይ (PENDING)።'
            : 'Upgrade request submitted (PENDING)! Super Admin will review and activate your PREMIUM plan.',
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit subscription payment.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-6 sm:py-10 px-3 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-6 pb-24 md:pb-12">
      {/* HERO HEADER */}
      <div className="bg-gradient-to-br from-[#006B3F] to-[#1e4b30] text-white rounded-3xl p-5 sm:p-8 shadow-sm space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] font-bold text-[#E8C962]">
          <Crown className="w-3.5 h-3.5" />
          <span>SUPPLIER &amp; B2B CUSTOMER PLANS</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-bold font-display">{t.plansPageTitle}</h1>
        <p className="text-xs sm:text-sm text-[#d6e3d9] max-w-3xl leading-relaxed">
          {t.plansPageSubtitle}
        </p>
      </div>

      {/* 7-DAY EXPIRY REMINDER & AUTO-DOWNGRADE ALERTS */}
      {overview?.showSevenDayReminder && (
        <div className="p-4 rounded-2xl bg-[#fef3c7] border border-[#f59e0b] text-[#92400e] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-[#b45309] shrink-0" />
            <div>
              <strong className="block text-sm">
                {t.expiryReminderBanner} ({overview.daysRemaining}d left)
              </strong>
              <span>
                Expires on{' '}
                <strong className="font-mono-numbers">
                  {overview.activeSubscription?.expiryDate}
                </strong>
                . Renew below before expiry to avoid automatic downgrade to FREE.
              </span>
            </div>
          </div>
        </div>
      )}

      {overview?.wasAutoDowngraded && (
        <div className="p-4 rounded-2xl bg-[#F3EFE4] border border-[#d6cec0] text-[#006B3F] text-xs flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 text-[#8A6D1B] shrink-0" />
          <span>
            {lang === 'om'
              ? 'Karoorri PREMIUM duraanii xumurameera; akkataan keessan gara FREE’tti deebi’eera (daataan hundi eegameera).'
              : lang === 'am'
              ? 'የPREMIUM ዕቅድዎ ጊዜ አብቅቶ ወደ ነፃ (FREE) ዕቅድ ተመልሷል (ሁሉም ውሂብዎ ተጠብቋል)።'
              : 'Your expired PREMIUM subscription automatically downgraded to FREE with all your existing data preserved.'}
          </span>
        </div>
      )}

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

      {loading ? (
        <div className="py-12 text-center text-xs text-[#637267]">Loading plans...</div>
      ) : (
        <>
          {/* CURRENT STATUS BAR */}
          {firebaseUser && overview && (
            <div className="p-4 bg-white rounded-2xl border border-[#DFD9CA] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="text-[#6e7d72] block text-[11px]">Current Plan</span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span
                    className={`px-2.5 py-0.5 rounded font-bold uppercase text-[11px] ${
                      overview.currentPlan === 'PREMIUM'
                        ? 'bg-[#006B3F] text-[#E8C962]'
                        : 'bg-[#EDF6F0] text-[#006B3F]'
                    }`}
                  >
                    {overview.currentPlan}
                  </span>
                  {overview.activeSubscription && (
                    <span className="font-mono-numbers text-[#465348]">
                      Active: {overview.activeSubscription.startDate} →{' '}
                      <strong>{overview.activeSubscription.expiryDate}</strong> (
                      {overview.daysRemaining}d remaining)
                    </span>
                  )}
                </div>
              </div>
              {overview.pendingSubscription && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#fef3c7] text-[#92400e] font-bold">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    Upgrade PENDING review ({overview.pendingSubscription.billingCycle})
                  </span>
                </span>
              )}
            </div>
          )}

          {/* FREE VS PREMIUM COMPARISON CARDS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* FREE PLAN */}
            <div className="bg-white rounded-3xl border border-[#DFD9CA] p-6 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded bg-[#EDF6F0] text-[#006B3F] text-xs font-bold uppercase">
                    {t.planFreeBadge}
                  </span>
                  {overview?.currentPlan === 'FREE' && firebaseUser && (
                    <span className="text-[11px] font-bold text-[#006B3F] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Active
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="text-xl font-bold text-[#006B3F] font-display">{freeName}</h2>
                  <div className="mt-2 text-2xl font-bold font-mono-numbers text-[#006B3F]">
                    0 ETB{' '}
                    <span className="text-xs font-normal text-[#637267]">
                      / {lang === 'om' ? 'Yeroo Hunda' : lang === 'am' ? 'ሁልጊዜ ነፃ' : 'Forever Free'}
                    </span>
                  </div>
                </div>

                <ul className="space-y-2.5 text-xs text-[#3f4d42] border-t border-[#eee8db] pt-4">
                  {freeFeatures.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#006B3F] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#eee8db] text-[11px] text-[#5d6a60]">
                {lang === 'om'
                  ? 'Tajaajilli bu’uuraa amma jiru hundi FREE irratti ni itti fufa.'
                  : lang === 'am'
                  ? 'ሁሉም ነባር መሰረታዊ አገልግሎቶች በነፃ ዕቅድ ላይ እንደተጠበቁ ናቸው።'
                  : 'Every current marketplace tool and feature remains 100% free forever.'}
              </div>
            </div>

            {/* PREMIUM PLAN */}
            <div className="bg-white rounded-3xl border-2 border-[#006B3F] p-6 flex flex-col justify-between space-y-5 shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="px-2.5 py-1 rounded bg-[#006B3F] text-[#E8C962] text-xs font-bold uppercase inline-flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5" /> {t.planPremiumBadge}
                  </span>
                  {overview?.currentPlan === 'PREMIUM' && (
                    <span className="text-[11px] font-bold text-[#006B3F] inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Active
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="text-xl font-bold text-[#006B3F] font-display">{premiumName}</h2>
                  <div className="mt-2 grid grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#e5dfd2]">
                      <span className="text-[#6e7d72] block text-[10px] uppercase font-bold">
                        Monthly
                      </span>
                      {settings.premiumPlan.monthlyPriceETB !== null &&
                      settings.premiumPlan.monthlyPriceETB > 0 ? (
                        <strong className="text-lg font-mono-numbers text-[#006B3F]">
                          {settings.premiumPlan.monthlyPriceETB.toLocaleString('en-ET')} ETB
                        </strong>
                      ) : (
                        <span className="text-[11px] font-bold text-[#b45309]">
                          Admin Price Pending
                        </span>
                      )}
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#e5dfd2]">
                      <span className="text-[#6e7d72] block text-[10px] uppercase font-bold">
                        Yearly
                      </span>
                      {settings.premiumPlan.yearlyPriceETB !== null &&
                      settings.premiumPlan.yearlyPriceETB > 0 ? (
                        <strong className="text-lg font-mono-numbers text-[#006B3F]">
                          {settings.premiumPlan.yearlyPriceETB.toLocaleString('en-ET')} ETB
                        </strong>
                      ) : (
                        <span className="text-[11px] font-bold text-[#b45309]">
                          Admin Price Pending
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <ul className="space-y-2.5 text-xs text-[#3f4d42] border-t border-[#eee8db] pt-4">
                  {premiumFeatures.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Award className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* PAYMENT & UPGRADE BOX */}
              <div className="border-t border-[#eee8db] pt-4 space-y-4">
                {!firebaseUser ? (
                  <button
                    type="button"
                    onClick={onOpenPortal}
                    className="w-full py-3 px-4 rounded-xl bg-[#006B3F] hover:bg-[#005230] text-white text-xs font-bold min-h-[44px]"
                  >
                    {lang === 'om'
                      ? 'PREMIUM argachuuf Portal seeni'
                      : lang === 'am'
                      ? 'ወደ PREMIUM ለማሻሻል ይግቡ'
                      : 'Sign In to Upgrade Plan'}
                  </button>
                ) : !isEligibleRole || !isApproved || !isAccountActive ? (
                  <div className="p-3 rounded-xl bg-[#FCF7E8] border border-[#D4AF37] text-[11px] text-[#92400e]">
                    {lang === 'om'
                      ? 'Karoorri PREMIUM dhiyeessitootaa (SUPPLIER) fi maamiltoota B2B mirkanaa’aniif qofa.'
                      : lang === 'am'
                      ? 'የPREMIUM ዕቅድ ለተረጋገጡ አቅራቢዎች (SUPPLIER) እና የB2B ደንበኞች ብቻ ነው።'
                      : 'PREMIUM plans are available to approved active SUPPLIER and B2B_CUSTOMER accounts.'}
                  </div>
                ) : !settings.premiumPlan.monthlyPriceETB && !settings.premiumPlan.yearlyPriceETB ? (
                  <div className="p-3 rounded-xl bg-[#fef3c7] border border-[#f59e0b] text-[11px] text-[#92400e] font-semibold">
                    {t.priceSetByAdminNotice}
                  </div>
                ) : (
                  <form onSubmit={handleSubmitUpgrade} className="space-y-3 text-xs">
                    {/* Telebirr / EBIRR Receiving Number Box */}
                    <div className="p-3 rounded-xl bg-[#FCF7E8] border border-[#D4AF37] flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-[#8A6D1B] block">
                          Telebirr / EBIRR ({settings.receivingAccountName})
                        </span>
                        <span className="text-sm font-bold font-mono-numbers text-[#006B3F]">
                          {settings.receivingNumber}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyReceivingNumber}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#006B3F] inline-flex items-center gap-1 min-h-[36px]"
                      >
                        {copiedNum ? (
                          <Check className="w-3.5 h-3.5 text-[#006B3F]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedNum ? t.copiedText : t.copyText}</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setBillingCycle('MONTHLY')}
                        disabled={!settings.premiumPlan.monthlyPriceETB}
                        className={`py-2 px-3 rounded-xl border font-bold text-left ${
                          billingCycle === 'MONTHLY'
                            ? 'bg-[#006B3F] text-white border-[#006B3F]'
                            : 'bg-[#FAF8F2] text-[#006B3F] border-[#d6cec0]'
                        } disabled:opacity-40`}
                      >
                        <span className="block text-[10px] opacity-80">Monthly (30d)</span>
                        <span className="font-mono-numbers">
                          {settings.premiumPlan.monthlyPriceETB
                            ? `${settings.premiumPlan.monthlyPriceETB} ETB`
                            : 'Not set'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBillingCycle('YEARLY')}
                        disabled={!settings.premiumPlan.yearlyPriceETB}
                        className={`py-2 px-3 rounded-xl border font-bold text-left ${
                          billingCycle === 'YEARLY'
                            ? 'bg-[#006B3F] text-white border-[#006B3F]'
                            : 'bg-[#FAF8F2] text-[#006B3F] border-[#d6cec0]'
                        } disabled:opacity-40`}
                      >
                        <span className="block text-[10px] opacity-80">Yearly (365d)</span>
                        <span className="font-mono-numbers">
                          {settings.premiumPlan.yearlyPriceETB
                            ? `${settings.premiumPlan.yearlyPriceETB} ETB`
                            : 'Not set'}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#006B3F] mb-1">
                          Payment Method
                        </label>
                        <select
                          value={paymentMethod}
                          onChange={(e) => setPaymentMethod(e.target.value as CoinPaymentMethod)}
                          className="w-full px-2.5 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                        >
                          <option value="TELEBIRR">Telebirr</option>
                          <option value="EBIRR">EBIRR</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#006B3F] mb-1">
                          Amount Paid (ETB) *
                        </label>
                        <input
                          type="number"
                          required
                          min="1"
                          value={amountPaid}
                          onChange={(e) => setAmountPaid(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#006B3F] mb-1">
                          Transaction ID (Unique) *
                        </label>
                        <input
                          type="text"
                          required
                          minLength={4}
                          value={transactionId}
                          onChange={(e) => setTransactionId(e.target.value)}
                          placeholder="e.g. TXN839201"
                          className="w-full px-2.5 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#006B3F] mb-1">
                          Date &amp; Time *
                        </label>
                        <input
                          type="datetime-local"
                          required
                          value={paymentDateTime}
                          onChange={(e) => setPaymentDateTime(e.target.value)}
                          className="w-full px-2.5 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#006B3F] mb-1">
                        Payment Screenshot (Image max 5 MB) *
                      </label>
                      <label className="flex items-center justify-center gap-2 px-3 py-2.5 border-2 border-dashed border-[#cfc7b8] rounded-xl bg-[#FAF8F2] hover:bg-[#F3EFE4] cursor-pointer text-xs font-semibold text-[#006B3F]">
                        <Upload className="w-4 h-4 text-[#D4AF37]" />
                        <span className="truncate">
                          {screenshotFile ? screenshotFile.name : 'Choose Telebirr / EBIRR Screenshot'}
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/jpg,image/webp"
                          className="hidden"
                          onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                        />
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || !isPremiumPriced}
                      className="w-full py-3 px-4 rounded-xl bg-[#006B3F] hover:bg-[#005230] text-white font-bold flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
                    >
                      <CreditCard className="w-4 h-4 text-[#E8C962]" />
                      <span>
                        {submitting
                          ? 'Submitting...'
                          : overview?.currentPlan === 'PREMIUM'
                          ? 'Submit Renewal Request'
                          : 'Upgrade to PREMIUM'}
                      </span>
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>

          {/* FEATURED LISTINGS ("FILATAMAA") ADMIN-SET PRICING */}
          <div className="bg-white rounded-3xl border border-[#DFD9CA] p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#006B3F] font-display flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#D4AF37]" />
                  <span>Featured Listings (“Filatamaa”) — Verified Suppliers</span>
                </h2>
                <p className="text-xs text-[#637267]">
                  Highlight any Fresh or Basmati product at the top of the Home Page or Category Top. Approved slots rotate fairly among paying suppliers and expire automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPortal}
                className="px-4 py-2 rounded-xl bg-[#FCF7E8] hover:bg-[#f7eccd] border border-[#D4AF37] text-xs font-bold text-[#8A6D1B] min-h-[40px]"
              >
                {lang === 'om'
                  ? 'Portal Keessatti Gaafadhu'
                  : lang === 'am'
                  ? 'በፖርታል ውስጥ ይጠይቁ'
                  : 'Request in Supplier Portal'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              {settings.featuredPricing.map((fp, idx) => (
                <div
                  key={`${fp.placement}-${fp.durationDays}-${idx}`}
                  className="p-3.5 rounded-2xl bg-[#FAF8F2] border border-[#e5dfd2]"
                >
                  <span className="text-[10px] font-bold uppercase text-[#8A6D1B] block">
                    {fp.placement === 'HOME_PAGE' ? 'Home Page' : 'Category Top'}
                  </span>
                  <div className="font-bold text-[#006B3F] mt-0.5">{fp.durationDays} Days</div>
                  <div className="mt-1 font-mono-numbers font-bold text-sm text-[#006B3F]">
                    {fp.priceETB !== null && fp.priceETB > 0 ? (
                      `${fp.priceETB.toLocaleString('en-ET')} ETB`
                    ) : (
                      <span className="text-[11px] text-[#b45309] font-sans">Admin Price Pending</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* USER'S OWN SUBSCRIPTION HISTORY */}
          {firebaseUser && overview && overview.subscriptions.length > 0 && (
            <div className="bg-white rounded-2xl border border-[#DFD9CA] overflow-hidden">
              <div className="p-4 border-b border-[#eee8db] font-bold text-sm text-[#006B3F]">
                Your Subscription History ({overview.subscriptions.length})
              </div>
              <div className="divide-y divide-[#eee8db] text-xs">
                {overview.subscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-[#006B3F]">
                        PREMIUM ({sub.billingCycle}) ·{' '}
                        <span className="font-mono-numbers">
                          {sub.amountPaidETB.toLocaleString('en-ET')} ETB
                        </span>{' '}
                        via {sub.paymentMethod}
                      </div>
                      <div className="text-[11px] text-[#637267] font-mono-numbers">
                        TxID: {sub.transactionId}
                        {sub.startDate && sub.expiryDate
                          ? ` · ${sub.startDate} → ${sub.expiryDate}`
                          : ''}
                      </div>
                      {sub.rejectionReason && (
                        <div className="text-[11px] text-[#991b1b] mt-0.5">
                          Note: {sub.rejectionReason}
                        </div>
                      )}
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded font-bold uppercase text-[10px] self-start sm:self-center ${
                        sub.status === 'ACTIVE'
                          ? 'bg-[#EDF6F0] text-[#006B3F]'
                          : sub.status === 'REJECTED'
                          ? 'bg-[#fee2e2] text-[#991b1b]'
                          : sub.status === 'EXPIRED'
                          ? 'bg-[#F3EFE4] text-[#556358]'
                          : 'bg-[#fef3c7] text-[#92400e]'
                      }`}
                    >
                      {sub.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
};
