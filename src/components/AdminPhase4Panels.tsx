import React, { useMemo, useState } from 'react';
import {
  BannerRevenueRecord,
  CoinLedgerEntry,
  CoinPurchaseRequest,
  CoinSettings,
  CoinWallet,
  CommissionCategory,
  CommissionRateChangeEntry,
  CommissionRateRule,
  CommissionRecord,
  DeliveryRecord,
  DeliveryStatusValue,
  DirectoryUserRecord,
  ExpenseCategory,
  ExpenseRecord,
  FeaturedListingRequest,
  LanguageCode,
  MarketplaceOrder,
  PaymentMethodValue,
  PaymentRecord,
  PreferredTime,
  Product,
  ProductCommissionSetting,
  RateCalculationType,
  RegistrationPaymentProof,
  SubscriptionRecord,
} from '../types';
import { DEFAULT_COIN_SETTINGS } from '../data/initialData';
import { computeCoinFinanceSummary } from '../services/coinChatService';
import {
  adminAssignSingleOrBatchDelivery,
  adminCreateExpense,
  adminDeleteExpense,
  adminMarkCommissionPaidOut,
  adminRecordOrderPayment,
  adminRecordSupplierPayout,
  adminSaveProductCommissionRate,
  adminSetOrderCreditTerms,
  adminUpdateDeliveryPhase4,
  adminUpdatePaymentStatus,
  loadPrivatePaymentScreenshotUrl,
  validateProofImageFile,
} from '../services/marketplaceService';
import {
  buildFinancialReportCsv,
  computeCustomerBalances,
  computeFinancialReport,
  computeMonetizationFinanceSummary,
  computeSupplierBalances,
  getDeliveryStatusBadgeClass,
  getDeliveryStatusLabelPhase4,
  getExpenseCategoryLabel,
  getOrderInboundPaidAmount,
  getOrderTotalWithDelivery,
  getPaymentMethodLabel,
  isCommissionPaidOut,
  isOrderCancelled,
  normalizeCommissionStatusLabel,
  ReportPeriodMode,
} from '../utils/financeHelpers';
import { getLocalDateStr, getPreferredTimeLabel } from '../utils/orderHelpers';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  Crown,
  DollarSign,
  Download,
  Eye,
  Plus,
  Receipt,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';

interface SharedPanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminName: string;
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
}

// =========================================================================
// 1. COMMISSIONS PANEL (PER-PRODUCT RATES, CHANGE HISTORY, EARNED -> PAID_OUT)
// =========================================================================

interface AdminCommissionsPanelProps extends SharedPanelProps {
  products: Product[];
  settings: ProductCommissionSetting[];
  history: CommissionRateChangeEntry[];
  commissions: CommissionRecord[];
}

export const AdminCommissionsPanel: React.FC<AdminCommissionsPanelProps> = ({
  lang,
  adminUid,
  adminName,
  products,
  settings,
  history,
  commissions,
  onRefresh,
  onNotice,
}) => {
  const [busy, setBusy] = useState(false);
  const [drafts, setDrafts] = useState<
    Record<string, { rateType: RateCalculationType; rateValue: string; note: string }>
  >({});
  const [payoutDrafts, setPayoutDrafts] = useState<
    Record<string, { payoutDate: string; payoutNote: string }>
  >({});

  const settingMap = useMemo(() => {
    const m = new Map<string, ProductCommissionSetting>();
    settings.forEach((s) => m.set(s.productId, s));
    return m;
  }, [settings]);

  const getRuleFor = (
    productId: string,
    cat: CommissionCategory
  ): CommissionRateRule | null => {
    const s = settingMap.get(productId);
    if (!s) return null;
    if (cat === 'supplier') return s.supplierRate ?? null;
    if (cat === 'b2b') return s.b2bRate ?? null;
    return s.agentRate ?? null;
  };

  const getDraft = (productId: string, cat: CommissionCategory) => {
    const key = `${productId}:${cat}`;
    const existing = drafts[key];
    if (existing) return existing;
    const saved = getRuleFor(productId, cat);
    return {
      rateType: saved?.rateType || 'fixed_per_unit',
      rateValue: saved !== null ? String(saved.rateValue) : '',
      note: '',
    };
  };

  const setDraftField = (
    productId: string,
    cat: CommissionCategory,
    patch: Partial<{ rateType: RateCalculationType; rateValue: string; note: string }>
  ) => {
    const key = `${productId}:${cat}`;
    const current = getDraft(productId, cat);
    setDrafts((prev) => ({
      ...prev,
      [key]: { ...current, ...patch },
    }));
  };

  const handleSaveRate = async (product: Product, cat: CommissionCategory) => {
    const draft = getDraft(product.id, cat);
    const trimmed = draft.rateValue.trim();
    if (!trimmed) {
      onNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Gatii komishinii galchi ykn "Clear" tuqi.'
            : lang === 'am'
            ? 'የኮሚሽን መጠን ያስገቡ ወይም Clear ይጫኑ።'
            : 'Enter a commission rate value or click Clear to leave it unset.',
      });
      return;
    }
    const numVal = Number(trimmed);
    if (!Number.isFinite(numVal) || numVal < 0) {
      onNotice({ type: 'error', text: 'Rate value must be 0 or greater.' });
      return;
    }
    if (draft.rateType === 'percentage' && numVal > 100) {
      onNotice({ type: 'error', text: 'Percentage rate cannot exceed 100%.' });
      return;
    }

    setBusy(true);
    onNotice(null);
    try {
      await adminSaveProductCommissionRate({
        product,
        existingSetting: settingMap.get(product.id) ?? null,
        category: cat,
        newRate: { rateType: draft.rateType, rateValue: numVal },
        adminUid,
        adminName,
        note: draft.note,
      });
      setDraftField(product.id, cat, { note: '' });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `${product.name} (${cat}) commission rate saved (${numVal}${
          draft.rateType === 'percentage' ? '%' : ` ETB/${product.salesUnit}`
        }).`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save commission rate.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleClearRate = async (product: Product, cat: CommissionCategory) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminSaveProductCommissionRate({
        product,
        existingSetting: settingMap.get(product.id) ?? null,
        category: cat,
        newRate: null,
        adminUid,
        adminName,
        note: 'Cleared by Super Admin (set to unset)',
      });
      setDraftField(product.id, cat, { rateValue: '', note: '' });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `${product.name} (${cat}) rate cleared (now shows 0 / Rate not set).`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to clear rate.',
      });
    } finally {
      setBusy(false);
    }
  };

  const formatRuleLabel = (rule: CommissionRateRule | null | undefined, unit: string) => {
    if (!rule) return lang === 'om' ? 'Hin murtaa’in (0)' : lang === 'am' ? 'አልተወሰነም (0)' : 'Rate not set (0)';
    return rule.rateType === 'percentage'
      ? `${rule.rateValue}%`
      : `${rule.rateValue.toLocaleString('en-ET')} ETB/${unit}`;
  };

  const categoryLabels: { key: CommissionCategory; title: string }[] = [
    {
      key: 'supplier',
      title:
        lang === 'om'
          ? 'Komishinii Dhiyeessaa'
          : lang === 'am'
          ? 'የአቅራቢ ኮሚሽን'
          : 'Supplier Commission',
    },
    {
      key: 'b2b',
      title:
        lang === 'om'
          ? 'Komishinii B2B'
          : lang === 'am'
          ? 'የB2B ኮሚሽን'
          : 'B2B Commission',
    },
    {
      key: 'agent',
      title:
        lang === 'om'
          ? 'Komishinii Eejentii'
          : lang === 'am'
          ? 'የወኪል ኮሚሽን'
          : 'Agent Referral',
    },
  ];

  const handleMarkPaidOut = async (comm: CommissionRecord) => {
    const draft = payoutDrafts[comm.id] || {
      payoutDate: getLocalDateStr(),
      payoutNote: '',
    };
    setBusy(true);
    onNotice(null);
    try {
      await adminMarkCommissionPaidOut({
        commissionId: comm.id,
        payoutDate: draft.payoutDate || getLocalDateStr(),
        payoutNote: draft.payoutNote,
        adminUid,
        adminName,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Marked ${comm.orderCode} (${comm.recipientName}) as PAID_OUT.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to mark commission paid out.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. PER-PRODUCT COMMISSION SETTINGS */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-[#c2953e]" />
              <span>
                {lang === 'om'
                  ? 'Qindaa’ina Komishinii Oomishaan'
                  : lang === 'am'
                  ? 'በምርት የኮሚሽን መጠን ቅንብር'
                  : 'Per-Product Commission Settings (Admin Only)'}
              </span>
            </h2>
            <p className="text-xs text-[#637267] mt-0.5">
              {lang === 'om'
                ? 'Hanga Super Admin murteessutti komishiniin 0 fi akeekkachiisa "Rate not set" agarsiisa.'
                : lang === 'am'
                ? 'አስተዳዳሪ እስኪወስን ድረስ ኮሚሽን 0 እና "Rate not set" ማስጠንቀቂያ ያሳያል።'
                : 'No rates are hardcoded. Until Super Admin sets a rate per product, commission calculates as 0 with a "Rate not set" warning.'}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {products.map((prod) => (
            <div
              key={prod.id}
              className="p-3.5 sm:p-4 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-[#143521]">{prod.name}</span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#e9f5ec] text-[#1e582e] font-bold uppercase">
                    Unit: {prod.salesUnit}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {categoryLabels.map(({ key, title }) => {
                  const saved = getRuleFor(prod.id, key);
                  const draft = getDraft(prod.id, key);
                  return (
                    <div
                      key={key}
                      className="p-3 rounded-xl bg-white border border-[#e3dcd0] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[#143521]">{title}</span>
                        {!saved ? (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#fef3c7] text-[#92400e] text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            Rate not set (0)
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] text-[10px] font-bold font-mono-numbers">
                            {formatRuleLabel(saved, prod.salesUnit)}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <select
                          value={draft.rateType}
                          onChange={(e) =>
                            setDraftField(prod.id, key, {
                              rateType: e.target.value as RateCalculationType,
                            })
                          }
                          className="px-2 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg text-[11px] font-semibold"
                        >
                          <option value="fixed_per_unit">ETB / {prod.salesUnit}</option>
                          <option value="percentage">% of Sales</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={draft.rateValue}
                          onChange={(e) =>
                            setDraftField(prod.id, key, { rateValue: e.target.value })
                          }
                          placeholder={draft.rateType === 'percentage' ? '% e.g. 5' : `ETB/${prod.salesUnit}`}
                          className="px-2 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg text-xs font-mono-numbers"
                        />
                      </div>

                      <input
                        type="text"
                        value={draft.note}
                        onChange={(e) => setDraftField(prod.id, key, { note: e.target.value })}
                        placeholder="Change note (optional)"
                        className="w-full px-2 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg text-[11px]"
                      />

                      <div className="flex items-center gap-1.5 pt-0.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveRate(prod, key)}
                          className="flex-1 py-1.5 px-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-lg text-[11px] disabled:opacity-50"
                        >
                          Save Rate
                        </button>
                        {saved && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleClearRate(prod, key)}
                            className="py-1.5 px-2 bg-[#f4f1ea] hover:bg-[#e8e2d5] text-[#6b756d] font-semibold rounded-lg text-[11px]"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 2. COMMISSION RECORDS (AUTO-CREATED ON XUMURAME + PAID) */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#143521] font-display">
              {lang === 'om'
                ? `Galmee Komishinii (${commissions.length})`
                : lang === 'am'
                ? `የኮሚሽን መዝገቦች (${commissions.length})`
                : `Commission Records (${commissions.length})`}
            </h3>
            <p className="text-[11px] text-[#637267]">
              Created automatically only when order is <strong>Xumurame (Completed)</strong> AND{' '}
              <strong>Fully Paid</strong>. Cancelled orders create 0 commissions.
            </p>
          </div>
        </div>

        {commissions.length === 0 ? (
          <p className="text-xs text-[#6e7d72] py-4">
            No commission records yet. Complete &amp; mark an order fully paid to auto-generate.
          </p>
        ) : (
          <div className="overflow-x-auto border border-[#eee8db] rounded-xl">
            <table className="w-full text-left text-xs min-w-[720px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db] text-[#3f4d42]">
                <tr>
                  <th className="py-2.5 px-3">Order &amp; Date</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Recipient</th>
                  <th className="py-2.5 px-3">Rate Applied</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Mark Payout (Date &amp; Note)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {commissions.map((c) => {
                  const paidOut = isCommissionPaidOut(c.status);
                  const draft = payoutDrafts[c.id] || {
                    payoutDate: getLocalDateStr(),
                    payoutNote: '',
                  };
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 px-3">
                        <div className="font-mono-numbers font-bold text-[#143521]">
                          {c.orderCode}
                        </div>
                        <div className="text-[10px] text-[#6e7d72] font-mono-numbers">
                          {c.orderDate || c.createdAt.slice(0, 10)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#143521]">
                        {c.commissionType}
                      </td>
                      <td className="py-2.5 px-3">{c.recipientName}</td>
                      <td className="py-2.5 px-3">
                        {c.rateNotSet ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            Rate not set
                          </span>
                        ) : c.rateType === 'fixed_per_unit' ? (
                          <span className="font-mono-numbers">
                            {c.rateValue} ETB/unit
                          </span>
                        ) : (
                          <span className="font-mono-numbers">
                            {c.rateValue ?? c.ratePercent}% of {c.grossAmount.toLocaleString('en-ET')}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono-numbers font-bold tabular-nums text-[#143521]">
                        {c.commissionAmount.toLocaleString('en-ET')} ETB
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                            paidOut
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : 'bg-[#fef8e6] text-[#9a6f1e]'
                          }`}
                        >
                          {normalizeCommissionStatusLabel(c.status, lang)}
                        </span>
                        {paidOut && c.payoutDate && (
                          <div className="text-[10px] text-[#556358] mt-0.5 font-mono-numbers">
                            {c.payoutDate} {c.payoutNote ? `· ${c.payoutNote}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {!paidOut ? (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <input
                              type="date"
                              value={draft.payoutDate}
                              onChange={(e) =>
                                setPayoutDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, payoutDate: e.target.value },
                                }))
                              }
                              className="px-2 py-1 bg-[#faf9f6] border border-[#d6cec0] rounded text-[11px] font-mono-numbers"
                            />
                            <input
                              type="text"
                              value={draft.payoutNote}
                              onChange={(e) =>
                                setPayoutDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, payoutNote: e.target.value },
                                }))
                              }
                              placeholder="Payout note"
                              className="px-2 py-1 bg-[#faf9f6] border border-[#d6cec0] rounded text-[11px] w-28"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkPaidOut(c)}
                              className="px-2.5 py-1 bg-[#143521] hover:bg-[#0c2416] text-white rounded-lg font-bold text-[11px] disabled:opacity-50"
                            >
                              Mark PAID_OUT
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#256338] font-semibold">
                            Settled
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. RATE CHANGE HISTORY */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-4 sm:p-5 space-y-3">
        <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
          <Clock className="w-4 h-4 text-[#c2953e]" />
          <span>
            {lang === 'om'
              ? `Seenaa Jijjiirama Komishinii (${history.length})`
              : lang === 'am'
              ? `የኮሚሽን መጠን ለውጥ ታሪክ (${history.length})`
              : `Commission Rate Change History (${history.length})`}
          </span>
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-[#6e7d72]">No rate changes logged yet.</p>
        ) : (
          <div className="overflow-x-auto border border-[#eee8db] rounded-xl">
            <table className="w-full text-left text-xs min-w-[620px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db] text-[#3f4d42]">
                <tr>
                  <th className="py-2 px-3">Date &amp; Admin</th>
                  <th className="py-2 px-3">Product</th>
                  <th className="py-2 px-3">Category</th>
                  <th className="py-2 px-3">Previous -&gt; New</th>
                  <th className="py-2 px-3">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {history.slice(0, 40).map((h) => {
                  const unit =
                    products.find((p) => p.id === h.productId)?.salesUnit || 'unit';
                  return (
                    <tr key={h.id}>
                      <td className="py-2 px-3">
                        <div className="font-mono-numbers text-[11px]">
                          {new Date(h.changedAt).toLocaleString()}
                        </div>
                        <div className="text-[10px] text-[#6e7d72]">{h.changedByName}</div>
                      </td>
                      <td className="py-2 px-3 font-bold text-[#143521]">{h.productName}</td>
                      <td className="py-2 px-3 uppercase font-semibold text-[11px]">
                        {h.commissionCategory}
                      </td>
                      <td className="py-2 px-3 font-mono-numbers">
                        {formatRuleLabel(h.previousRate, unit)} {'->'}{' '}
                        <strong className="text-[#143521]">
                          {formatRuleLabel(h.newRate, unit)}
                        </strong>
                      </td>
                      <td className="py-2 px-3 text-[#5d6a60]">{h.note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// 2. DELIVERY MANAGEMENT PANEL (DRIVER, TIME SLOT, FEE PER ORDER/BATCH, STATUSES)
// =========================================================================

interface AdminDeliveriesPanelProps extends SharedPanelProps {
  orders: MarketplaceOrder[];
  deliveries: DeliveryRecord[];
}

export const AdminDeliveriesPanel: React.FC<AdminDeliveriesPanelProps> = ({
  lang,
  adminUid,
  adminName,
  orders,
  deliveries,
  onRefresh,
  onNotice,
}) => {
  const [busy, setBusy] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [courierName, setCourierName] = useState('');
  const [courierPhone, setCourierPhone] = useState('');
  const [timeSlot, setTimeSlot] = useState<PreferredTime>('morning');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [feeMode, setFeeMode] = useState<'per_order' | 'total_for_batch'>('per_order');
  const [deliveryDate, setDeliveryDate] = useState(getLocalDateStr());
  const [initialStatus, setInitialStatus] = useState<DeliveryStatusValue>("Qophaa'e");
  const [problemNote, setProblemNote] = useState('');
  const [notes, setNotes] = useState('');

  const [editMap, setEditMap] = useState<
    Record<
      string,
      {
        status: DeliveryStatusValue;
        courierName: string;
        courierPhone: string;
        timeSlot: PreferredTime;
        deliveryFee: string;
        problemNote: string;
      }
    >
  >({});

  const eligibleOrders = useMemo(
    () => orders.filter((o) => !isOrderCancelled(o.status)),
    [orders]
  );

  const orderById = useMemo(() => {
    const m = new Map<string, MarketplaceOrder>();
    orders.forEach((o) => m.set(o.id, o));
    return m;
  }, [orders]);

  const toggleOrderPick = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAssignDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    const pickedOrders = eligibleOrders.filter((o) => selectedOrderIds.includes(o.id));
    if (pickedOrders.length === 0) {
      onNotice({ type: 'error', text: 'Select at least one order to assign delivery.' });
      return;
    }
    const feeNum = Number(deliveryFee || 0);
    if (!Number.isFinite(feeNum) || feeNum < 0) {
      onNotice({ type: 'error', text: 'Delivery fee must be 0 or greater.' });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      const res = await adminAssignSingleOrBatchDelivery({
        orders: pickedOrders,
        courierName,
        courierPhone,
        timeSlot,
        deliveryFee: feeNum,
        feeMode,
        deliveryDate,
        initialStatus,
        problemNote,
        notes,
        adminUid,
        adminName,
      });
      setSelectedOrderIds([]);
      setProblemNote('');
      setNotes('');
      await onRefresh();
      onNotice({
        type: 'success',
        text: res.batchId
          ? `Batch ${res.batchId} assigned for ${res.count} orders.`
          : `Delivery assigned for ${pickedOrders[0].orderCode}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to assign delivery.',
      });
    } finally {
      setBusy(false);
    }
  };

  const getDeliveryDraft = (d: DeliveryRecord) => {
    if (editMap[d.id]) return editMap[d.id];
    const normalizedStatus: DeliveryStatusValue =
      d.status === 'delivered' || d.status === 'Geessame'
        ? 'Geessame'
        : d.status === 'in_transit' || d.status === 'dispatched' || d.status === 'Konkolaataa irra'
        ? 'Konkolaataa irra'
        : d.status === 'failed' || d.status === 'Rakkoo'
        ? 'Rakkoo'
        : "Qophaa'e";
    return {
      status: normalizedStatus,
      courierName: d.courierName || '',
      courierPhone: d.courierPhone || '',
      timeSlot: (d.timeSlot || 'morning') as PreferredTime,
      deliveryFee: String(d.deliveryFee ?? 0),
      problemNote: d.problemNote || '',
    };
  };

  const handleUpdateDelivery = async (d: DeliveryRecord) => {
    const draft = getDeliveryDraft(d);
    setBusy(true);
    onNotice(null);
    try {
      await adminUpdateDeliveryPhase4({
        delivery: d,
        order: orderById.get(d.orderId),
        status: draft.status,
        courierName: draft.courierName,
        courierPhone: draft.courierPhone,
        timeSlot: draft.timeSlot,
        deliveryFee: Number(draft.deliveryFee || 0),
        problemNote: draft.problemNote,
        adminUid,
        adminName,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Delivery ${d.orderCode} updated to ${draft.status}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update delivery.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* ASSIGN DRIVER / BATCH DISPATCH */}
      <form
        onSubmit={handleAssignDelivery}
        className="bg-white rounded-2xl border border-[#ded7ca] p-4 sm:p-5 space-y-4 text-xs"
      >
        <div>
          <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#c2953e]" />
            <span>
              {lang === 'om'
                ? 'Qoodinsa Konkolaachisaa fi Geejjibaa'
                : lang === 'am'
                ? 'የአሽከርካሪ እና የማድረስ ምደባ'
                : 'Assign Driver & Delivery Dispatch (Per Order or Batch)'}
            </span>
          </h2>
          <p className="text-[#637267] mt-0.5">
            Select 1 order or multiple orders for a single batch. Delivery fees count as platform coordination fee income in reports.
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#143521]">
              1. Pick Orders ({selectedOrderIds.length} selected)
            </span>
            <button
              type="button"
              onClick={() => setSelectedOrderIds([])}
              className="text-[11px] font-semibold text-[#6e7d72] hover:underline"
            >
              Clear selection
            </button>
          </div>
          <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2 bg-[#faf9f6] border border-[#e5dfd2] rounded-xl">
            {eligibleOrders.slice(0, 60).map((ord) => {
              const checked = selectedOrderIds.includes(ord.id);
              return (
                <label
                  key={ord.id}
                  className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer ${
                    checked
                      ? 'bg-[#ecf7ed] border-[#256338]'
                      : 'bg-white border-[#eee8db]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOrderPick(ord.id)}
                    className="mt-0.5 accent-[#143521]"
                  />
                  <div className="min-w-0">
                    <div className="font-mono-numbers font-bold text-[#143521] truncate">
                      {ord.orderCode} · {ord.customerName}
                    </div>
                    <div className="text-[10px] text-[#5d6a60] truncate">
                      {ord.subcity} · {ord.productName} ({ord.quantity} {ord.salesUnit})
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Driver Name *</label>
            <input
              type="text"
              required
              value={courierName}
              onChange={(e) => setCourierName(e.target.value)}
              placeholder="e.g. Kedir Ahmed"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Driver Phone *</label>
            <input
              type="tel"
              required
              value={courierPhone}
              onChange={(e) => setCourierPhone(e.target.value)}
              placeholder="09..."
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Time Slot</label>
            <select
              value={timeSlot}
              onChange={(e) => setTimeSlot(e.target.value as PreferredTime)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="morning">{getPreferredTimeLabel('morning', lang)}</option>
              <option value="evening">{getPreferredTimeLabel('evening', lang)}</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Delivery Date</label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Delivery Fee (ETB)</label>
            <input
              type="number"
              min="0"
              step="1"
              value={deliveryFee}
              onChange={(e) => setDeliveryFee(e.target.value)}
              placeholder="e.g. 150"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Fee Scope</label>
            <select
              value={feeMode}
              onChange={(e) => setFeeMode(e.target.value as 'per_order' | 'total_for_batch')}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="per_order">Per Selected Order</option>
              <option value="total_for_batch">Total Split Across Batch</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-[#143521] mb-1">Initial Delivery Status</label>
            <select
              value={initialStatus}
              onChange={(e) => setInitialStatus(e.target.value as DeliveryStatusValue)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-semibold"
            >
              <option value="Qophaa'e">Qophaa&apos;e (Ready)</option>
              <option value="Konkolaataa irra">Konkolaataa irra (On Way)</option>
              <option value="Geessame">Geessame (Delivered)</option>
              <option value="Rakkoo">Rakkoo (Problem)</option>
            </select>
          </div>
        </div>

        {initialStatus === 'Rakkoo' && (
          <div>
            <label className="block font-semibold text-[#991b1b] mb-1">
              Problem Note (Required for Rakkoo) *
            </label>
            <input
              type="text"
              required
              value={problemNote}
              onChange={(e) => setProblemNote(e.target.value)}
              placeholder="Describe delivery issue..."
              className="w-full px-3 py-2 bg-[#fef2f2] border border-[#fecaca] rounded-xl"
            />
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Dispatch notes (optional)"
            className="flex-1 px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
          />
          <button
            type="submit"
            disabled={busy || selectedOrderIds.length === 0}
            className="px-5 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl disabled:opacity-50"
          >
            {selectedOrderIds.length > 1
              ? `Assign Batch (${selectedOrderIds.length} Orders)`
              : 'Assign Delivery'}
          </button>
        </div>
      </form>

      {/* ACTIVE DELIVERIES LIST */}
      <div className="space-y-3">
        <h3 className="text-base font-bold text-[#143521] font-display">
          Delivery Dispatch Board ({deliveries.length})
        </h3>
        {deliveries.length === 0 ? (
          <div className="p-6 bg-white rounded-2xl border border-[#ded7ca] text-xs text-[#6e7d72]">
            No delivery dispatches recorded yet. Use the form above to assign orders.
          </div>
        ) : (
          deliveries.map((d) => {
            const draft = getDeliveryDraft(d);
            return (
              <div
                key={d.id}
                className="p-4 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-numbers font-bold text-[#143521] text-sm">
                      {d.orderCode}
                    </span>
                    <span className="text-[#4d5b50] font-semibold">
                      {d.customerName} · {d.subcity}
                    </span>
                    {d.batchId && (
                      <span className="px-2 py-0.5 rounded bg-[#f4f1ea] text-[#9a6f1e] font-mono-numbers text-[10px] font-bold">
                        {d.batchId}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded font-bold text-[11px] ${getDeliveryStatusBadgeClass(
                        d.status
                      )}`}
                    >
                      {getDeliveryStatusLabelPhase4(d.status, lang)}
                    </span>
                  </div>
                  <span className="font-mono-numbers text-[#5d6a60]">
                    {d.deliveryDate || d.createdAt.slice(0, 10)} · Fee:{' '}
                    <strong className="text-[#143521]">
                      {Number(d.deliveryFee || 0).toLocaleString('en-ET')} ETB
                    </strong>
                  </span>
                </div>

                {d.problemNote && (
                  <div className="p-2.5 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b]">
                    <strong>Rakkoo Note:</strong> {d.problemNote}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-2 border-t border-[#eee8db]">
                  <input
                    type="text"
                    value={draft.courierName}
                    onChange={(e) =>
                      setEditMap((prev) => ({
                        ...prev,
                        [d.id]: { ...draft, courierName: e.target.value },
                      }))
                    }
                    placeholder="Driver Name"
                    className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                  />
                  <input
                    type="tel"
                    value={draft.courierPhone}
                    onChange={(e) =>
                      setEditMap((prev) => ({
                        ...prev,
                        [d.id]: { ...draft, courierPhone: e.target.value },
                      }))
                    }
                    placeholder="Driver Phone"
                    className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
                  />
                  <select
                    value={draft.timeSlot}
                    onChange={(e) =>
                      setEditMap((prev) => ({
                        ...prev,
                        [d.id]: { ...draft, timeSlot: e.target.value as PreferredTime },
                      }))
                    }
                    className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                  >
                    <option value="morning">{getPreferredTimeLabel('morning', lang)}</option>
                    <option value="evening">{getPreferredTimeLabel('evening', lang)}</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    value={draft.deliveryFee}
                    onChange={(e) =>
                      setEditMap((prev) => ({
                        ...prev,
                        [d.id]: { ...draft, deliveryFee: e.target.value },
                      }))
                    }
                    placeholder="Fee ETB"
                    className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
                  />
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setEditMap((prev) => ({
                        ...prev,
                        [d.id]: { ...draft, status: e.target.value as DeliveryStatusValue },
                      }))
                    }
                    className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-bold"
                  >
                    <option value="Qophaa'e">Qophaa&apos;e (Ready)</option>
                    <option value="Konkolaataa irra">Konkolaataa irra (On Way)</option>
                    <option value="Geessame">Geessame (Delivered)</option>
                    <option value="Rakkoo">Rakkoo (Problem)</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUpdateDelivery(d)}
                    className="px-3 py-1.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-lg disabled:opacity-50"
                  >
                    Update Dispatch
                  </button>
                </div>

                {draft.status === 'Rakkoo' && (
                  <input
                    type="text"
                    value={draft.problemNote}
                    onChange={(e) =>
                      setEditMap((prev) => ({
                        ...prev,
                        [d.id]: { ...draft, problemNote: e.target.value },
                      }))
                    }
                    placeholder="Required note explaining delivery problem (Rakkoo)..."
                    className="w-full px-3 py-1.5 bg-[#fef2f2] border border-[#fecaca] rounded-lg"
                  />
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

// =========================================================================
// 3. PAYMENT RECORDS PANEL (PARTIAL, CREDIT/OVERDUE, SCREENSHOTS, SUPPLIER PAYOUTS)
// =========================================================================

interface AdminPaymentsPanelProps extends SharedPanelProps {
  orders: MarketplaceOrder[];
  payments: PaymentRecord[];
  commissions: CommissionRecord[];
  users: DirectoryUserRecord[];
  regProofs: RegistrationPaymentProof[];
  onZoomImage: (url: string) => void;
}

export const AdminPaymentsPanel: React.FC<AdminPaymentsPanelProps> = ({
  lang,
  adminUid,
  orders,
  payments,
  commissions,
  users,
  regProofs,
  onRefresh,
  onNotice,
  onZoomImage,
}) => {
  const [busy, setBusy] = useState(false);

  // Order Inbound Payment Form
  const [payOrderId, setPayOrderId] = useState(orders[0]?.id || '');
  const [payMethod, setPayMethod] = useState<PaymentMethodValue>('telebirr');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getLocalDateStr());
  const [payRef, setPayRef] = useState('');
  const [payFile, setPayFile] = useState<File | null>(null);
  const [payNotes, setPayNotes] = useState('');

  // Order Credit ("Pay After Sales Day") Form
  const [creditOrderId, setCreditOrderId] = useState('');
  const [creditDueDate, setCreditDueDate] = useState(getLocalDateStr());

  // Supplier Payout Form
  const suppliers = useMemo(
    () => users.filter((u) => u.account.role === 'supplier'),
    [users]
  );
  const [supId, setSupId] = useState('');
  const [supOrderId, setSupOrderId] = useState('');
  const [supMethod, setSupMethod] = useState<PaymentMethodValue>('telebirr');
  const [supAmount, setSupAmount] = useState('');
  const [supDate, setSupDate] = useState(getLocalDateStr());
  const [supRef, setSupRef] = useState('');
  const [supFile, setSupFile] = useState<File | null>(null);
  const [supNotes, setSupNotes] = useState('');

  const customerBalances = useMemo(
    () => computeCustomerBalances(orders, payments),
    [orders, payments]
  );

  const supplierBalances = useMemo(
    () => computeSupplierBalances(orders, commissions, payments, users),
    [orders, commissions, payments, users]
  );

  const approvedRegProofs = useMemo(
    () => regProofs.filter((p) => p.status === 'APPROVED'),
    [regProofs]
  );

  const selectedInboundOrder = useMemo(
    () => orders.find((o) => o.id === payOrderId) || null,
    [orders, payOrderId]
  );

  const selectedOrderRemaining = useMemo(() => {
    if (!selectedInboundOrder) return 0;
    const total = getOrderTotalWithDelivery(selectedInboundOrder);
    const paid = Math.max(
      getOrderInboundPaidAmount(selectedInboundOrder.id, payments),
      Number(selectedInboundOrder.paidAmount ?? 0)
    );
    return Math.max(0, Number((total - paid).toFixed(2)));
  }, [selectedInboundOrder, payments]);

  const handleFilePick = (
    file: File | null,
    setter: React.Dispatch<React.SetStateAction<File | null>>
  ) => {
    if (!file) {
      setter(null);
      return;
    }
    try {
      validateProofImageFile(file);
      setter(file);
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Invalid screenshot file.',
      });
    }
  };

  const handleRecordInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInboundOrder) {
      onNotice({ type: 'error', text: 'Please select an order first.' });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      const res = await adminRecordOrderPayment({
        order: selectedInboundOrder,
        method: payMethod,
        amount: Number(payAmount),
        paymentDate: payDate,
        referenceCode: payRef,
        screenshotFile: payFile,
        notes: payNotes,
        adminUid,
      });
      setPayAmount('');
      setPayRef('');
      setPayFile(null);
      setPayNotes('');
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Recorded payment for ${selectedInboundOrder.orderCode}. Total paid: ${res.totalPaid.toLocaleString('en-ET')} ETB (${res.newPaymentStatus}).`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to record payment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCreditTerms = async (isCredit: boolean) => {
    const targetId = creditOrderId || payOrderId;
    if (!targetId) {
      onNotice({ type: 'error', text: 'Select an order for credit terms.' });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      await adminSetOrderCreditTerms({
        orderId: targetId,
        isCredit,
        paymentDueDate: isCredit ? creditDueDate : null,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: isCredit
          ? `Credit ("pay after sales day") enabled with due date ${creditDueDate}.`
          : 'Credit flag cleared for order.',
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update credit terms.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordSupplierPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    const pickedSup =
      suppliers.find((s) => s.account.uid === supId) || null;
    const balanceEntry = supplierBalances.find((b) => b.supplierId === supId);
    const resolvedName =
      pickedSup?.pii?.businessName ||
      pickedSup?.account.displayName ||
      balanceEntry?.supplierName ||
      'Supplier';
    const linkedOrd = orders.find((o) => o.id === supOrderId);

    setBusy(true);
    onNotice(null);
    try {
      await adminRecordSupplierPayout({
        supplierId: supId,
        supplierName: resolvedName,
        orderId: linkedOrd?.id,
        orderCode: linkedOrd?.orderCode,
        method: supMethod,
        amount: Number(supAmount),
        paymentDate: supDate,
        referenceCode: supRef,
        screenshotFile: supFile,
        notes: supNotes,
        adminUid,
      });
      setSupAmount('');
      setSupRef('');
      setSupFile(null);
      setSupNotes('');
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Supplier payout recorded for ${resolvedName}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to record supplier payout.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenPrivateScreenshot = async (p: PaymentRecord) => {
    if (!p.screenshotPath && !p.screenshotUrl) return;
    try {
      const url = p.screenshotPath
        ? await loadPrivatePaymentScreenshotUrl(p.screenshotPath, p.screenshotUrl)
        : (p.screenshotUrl as string);
      onZoomImage(url);
    } catch {
      onNotice({ type: 'error', text: 'Unable to open private receipt image.' });
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. RECORD CUSTOMER ORDER PAYMENT (SUPPORTS PARTIAL & UNIQUE REF ID) */}
      <form
        onSubmit={handleRecordInbound}
        className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4 text-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-[#eee8db]">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-[#256338]" />
              <span>
                {lang === 'om'
                  ? 'Galmee Kaffaltii Ajajaa (Partial / Guutuu)'
                  : lang === 'am'
                  ? 'የትዕዛዝ ክፍያ መመዝገቢያ'
                  : 'Record Order Payment (Partial or Full)'}
              </span>
            </h2>
            <p className="text-[#637267]">
              Duplicate Reference / Transaction IDs are automatically blocked. Optional screenshot stored privately (image only, max 5 MB).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-[#143521] mb-1">Order *</label>
            <select
              value={payOrderId}
              onChange={(e) => setPayOrderId(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="">-- Select Order --</option>
              {orders
                .filter((o) => !isOrderCancelled(o.status))
                .map((o) => {
                  const total = getOrderTotalWithDelivery(o);
                  const paid = Math.max(
                    getOrderInboundPaidAmount(o.id, payments),
                    Number(o.paidAmount ?? 0)
                  );
                  const due = Math.max(0, total - paid);
                  return (
                    <option key={o.id} value={o.id}>
                      {o.orderCode} — {o.customerName} | Total: {total} | Paid: {paid} | Due: {due} ETB
                    </option>
                  );
                })}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Method *</label>
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethodValue)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            >
              <option value="telebirr">Telebirr</option>
              <option value="cbe">CBE</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Payment Date *</label>
            <input
              type="date"
              required
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-[#143521]">Amount Paid (ETB) *</label>
              {selectedOrderRemaining > 0 && (
                <button
                  type="button"
                  onClick={() => setPayAmount(String(selectedOrderRemaining))}
                  className="text-[10px] font-bold text-[#1e582e] hover:underline"
                >
                  Fill Due ({selectedOrderRemaining})
                </button>
              )}
            </div>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder="Amount in ETB"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Reference / Transaction ID
            </label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Unique TxID (blocked if reused)"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers uppercase"
            />
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">
              Screenshot (Optional, &lt;=5MB)
            </label>
            <label className="flex items-center gap-2 px-3 py-2 bg-[#faf9f6] border border-dashed border-[#c2953e] rounded-xl cursor-pointer truncate">
              <Upload className="w-3.5 h-3.5 text-[#9a6f1e] shrink-0" />
              <span className="truncate">{payFile ? payFile.name : 'Choose Receipt Image'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null, setPayFile)}
                className="hidden"
              />
            </label>
          </div>

          <div>
            <label className="block font-semibold text-[#143521] mb-1">Notes</label>
            <input
              type="text"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              placeholder="Partial payment / note"
              className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy || !payOrderId}
          className="px-5 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl disabled:opacity-50"
        >
          Record Order Payment
        </button>
      </form>

      {/* 2. CREDIT ("PAY AFTER SALES DAY") & CUSTOMER BALANCES / OVERDUE */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4 text-xs">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 pb-3 border-b border-[#eee8db]">
          <div>
            <h3 className="text-base font-bold text-[#143521] font-display">
              {lang === 'om'
                ? 'Kaffaltii Guyyaa Gurgurtaa Boodaa (Liqii) & Haftee Maamilaa'
                : lang === 'am'
                ? 'ከሽያጭ በኋላ ክፍያ (ዱቤ) እና የደንበኛ ቀሪ ሂሳብ'
                : 'Credit ("Pay After Sales Day") & Customer Balances / Overdue'}
            </h3>
            <p className="text-[#637267]">
              Track partial payments, due dates, balance due, and overdue days per customer.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={creditOrderId || payOrderId}
              onChange={(e) => setCreditOrderId(e.target.value)}
              className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg max-w-[200px]"
            >
              <option value="">-- Select Order --</option>
              {orders
                .filter((o) => !isOrderCancelled(o.status) && o.paymentStatus !== 'paid')
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderCode} ({o.customerName})
                  </option>
                ))}
            </select>
            <input
              type="date"
              value={creditDueDate}
              onChange={(e) => setCreditDueDate(e.target.value)}
              className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveCreditTerms(true)}
              className="px-3 py-1.5 bg-[#9a6f1e] hover:bg-[#7d5917] text-white font-bold rounded-lg"
            >
              Set Credit Due Date
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSaveCreditTerms(false)}
              className="px-2.5 py-1.5 bg-[#f4f1ea] text-[#556358] font-semibold rounded-lg"
            >
              Clear Credit
            </button>
          </div>
        </div>

        {customerBalances.length === 0 ? (
          <p className="text-[#6e7d72]">No outstanding customer balances.</p>
        ) : (
          <div className="overflow-x-auto border border-[#eee8db] rounded-xl">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db] text-[#3f4d42]">
                <tr>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Billed (ETB)</th>
                  <th className="py-2.5 px-3">Paid (ETB)</th>
                  <th className="py-2.5 px-3">Balance Due</th>
                  <th className="py-2.5 px-3">Days Overdue</th>
                  <th className="py-2.5 px-3">Unpaid / Credit Orders</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {customerBalances.map((cb) => (
                  <tr key={cb.customerKey}>
                    <td className="py-2.5 px-3 font-bold text-[#143521]">{cb.customerName}</td>
                    <td className="py-2.5 px-3 font-mono-numbers">
                      {cb.totalBilled.toLocaleString('en-ET')}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers text-[#1e582e]">
                      {cb.totalPaid.toLocaleString('en-ET')}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers font-bold text-[#991b1b]">
                      {cb.balanceDue.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3">
                      {cb.maxDaysOverdue > 0 ? (
                        <span className="px-2 py-0.5 rounded bg-[#fee2e2] text-[#991b1b] font-bold font-mono-numbers">
                          {cb.maxDaysOverdue}d overdue
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[#fef8e6] text-[#9a6f1e] font-semibold">
                          On time
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex flex-wrap gap-1">
                        {cb.unpaidOrders.map((uo) => (
                          <span
                            key={uo.orderId}
                            className="px-2 py-0.5 rounded bg-[#faf9f6] border border-[#e5dfd2] text-[10px] font-mono-numbers"
                          >
                            {uo.orderCode}: {uo.balanceDue} ETB (Due {uo.dueDate}
                            {uo.isCredit ? ' · Credit' : ''})
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. SUPPLIER BALANCES & SEPARATE SUPPLIER PAYOUTS */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4 text-xs">
        <h3 className="text-base font-bold text-[#143521] font-display">
          {lang === 'om'
            ? 'Haftee Dhiyeessitootaa fi Kaffaltii Dhiyeessaa (Addatti)'
            : lang === 'am'
            ? 'የአቅራቢ ቀሪ ሂሳብ እና ክፍያዎች (ለብቻ)'
            : 'Supplier Balances & Separate Supplier Payouts'}
        </h3>

        {supplierBalances.length > 0 && (
          <div className="overflow-x-auto border border-[#eee8db] rounded-xl">
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db] text-[#3f4d42]">
                <tr>
                  <th className="py-2.5 px-3">Supplier</th>
                  <th className="py-2.5 px-3">Completed Orders</th>
                  <th className="py-2.5 px-3">Fulfilled Sales</th>
                  <th className="py-2.5 px-3">Platform Comm.</th>
                  <th className="py-2.5 px-3">Net Payable</th>
                  <th className="py-2.5 px-3">Paid Out</th>
                  <th className="py-2.5 px-3">Balance Owed</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {supplierBalances.map((sb) => (
                  <tr key={sb.supplierId}>
                    <td className="py-2.5 px-3 font-bold text-[#143521]">{sb.supplierName}</td>
                    <td className="py-2.5 px-3 font-mono-numbers">{sb.completedOrdersCount}</td>
                    <td className="py-2.5 px-3 font-mono-numbers">
                      {sb.fulfilledSalesETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers text-[#1e582e]">
                      -{sb.platformCommissionETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers font-semibold">
                      {sb.netPayableETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers">
                      {sb.paidOutETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers font-bold text-[#9a6f1e]">
                      {sb.balanceOwedETB.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {sb.balanceOwedETB > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSupId(sb.supplierId);
                            setSupAmount(String(sb.balanceOwedETB));
                          }}
                          className="px-2.5 py-1 bg-[#143521] text-white rounded-lg font-bold text-[11px]"
                        >
                          Fill Payout
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <form
          onSubmit={handleRecordSupplierPayout}
          className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] space-y-3"
        >
          <div className="font-bold text-[#143521]">Record Supplier Payout</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <select
              required
              value={supId}
              onChange={(e) => setSupId(e.target.value)}
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
            >
              <option value="">-- Select Supplier * --</option>
              {suppliers.map((s) => (
                <option key={s.account.uid} value={s.account.uid}>
                  {s.pii?.businessName || s.account.displayName}
                </option>
              ))}
            </select>

            <select
              value={supOrderId}
              onChange={(e) => setSupOrderId(e.target.value)}
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
            >
              <option value="">-- General Settlement (or Pick Order) --</option>
              {orders
                .filter((o) => !supId || o.assignedSupplierId === supId)
                .map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderCode} ({o.subtotal ?? 0} ETB)
                  </option>
                ))}
            </select>

            <select
              value={supMethod}
              onChange={(e) => setSupMethod(e.target.value as PaymentMethodValue)}
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
            >
              <option value="telebirr">Telebirr</option>
              <option value="cbe">CBE</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </select>

            <input
              type="date"
              required
              value={supDate}
              onChange={(e) => setSupDate(e.target.value)}
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              value={supAmount}
              onChange={(e) => setSupAmount(e.target.value)}
              placeholder="Payout Amount (ETB) *"
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers"
            />
            <input
              type="text"
              value={supRef}
              onChange={(e) => setSupRef(e.target.value)}
              placeholder="Unique Reference / TxID"
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl font-mono-numbers uppercase"
            />
            <label className="flex items-center gap-2 px-3 py-2 bg-white border border-dashed border-[#c2953e] rounded-xl cursor-pointer truncate">
              <Upload className="w-3.5 h-3.5 text-[#9a6f1e] shrink-0" />
              <span className="truncate">
                {supFile ? supFile.name : 'Optional Receipt (<=5MB)'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={(e) => handleFilePick(e.target.files?.[0] || null, setSupFile)}
                className="hidden"
              />
            </label>
            <input
              type="text"
              value={supNotes}
              onChange={(e) => setSupNotes(e.target.value)}
              placeholder="Payout Notes"
              className="px-3 py-2 bg-white border border-[#d6cec0] rounded-xl"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !supId}
            className="px-5 py-2 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl disabled:opacity-50"
          >
            Record Supplier Payout
          </button>
        </form>
      </div>

      {/* 4. PAYMENT LEDGER TABLE */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden text-xs">
        <div className="p-4 border-b border-[#eee8db] flex items-center justify-between">
          <h3 className="text-base font-bold text-[#143521] font-display">
            Order Payments &amp; Supplier Payouts ({payments.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[760px]">
            <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
              <tr>
                <th className="py-2.5 px-3">Date &amp; Order</th>
                <th className="py-2.5 px-3">Party</th>
                <th className="py-2.5 px-3">Direction</th>
                <th className="py-2.5 px-3">Method &amp; Ref</th>
                <th className="py-2.5 px-3">Amount</th>
                <th className="py-2.5 px-3">Proof</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eee8db]">
              {payments.map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 px-3">
                    <div className="font-mono-numbers font-bold text-[#143521]">
                      {p.orderCode}
                    </div>
                    <div className="text-[10px] text-[#6e7d72] font-mono-numbers">
                      {p.paymentDate || p.createdAt.slice(0, 10)}
                    </div>
                  </td>
                  <td className="py-2.5 px-3">{p.payerName}</td>
                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        p.direction === 'inbound'
                          ? 'bg-[#ecf7ed] text-[#1e582e]'
                          : 'bg-[#fef8e6] text-[#9a6f1e]'
                      }`}
                    >
                      {p.direction}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{getPaymentMethodLabel(p.method, lang)}</div>
                    {p.referenceCode && (
                      <div className="text-[10px] font-mono-numbers text-[#5d6a60]">
                        Ref: {p.referenceCode}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 font-mono-numbers font-bold tabular-nums">
                    {p.amount.toLocaleString('en-ET')} ETB
                  </td>
                  <td className="py-2.5 px-3">
                    {p.screenshotPath || p.screenshotUrl ? (
                      <button
                        type="button"
                        onClick={() => handleOpenPrivateScreenshot(p)}
                        className="inline-flex items-center gap-1 px-2 py-1 bg-[#f4f1ea] hover:bg-[#e8e2d5] rounded text-[11px] font-semibold text-[#143521]"
                      >
                        <Eye className="w-3 h-3" />
                        View
                      </button>
                    ) : (
                      <span className="text-[#8a948c]">—</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <select
                      value={p.status}
                      onChange={async (e) => {
                        await adminUpdatePaymentStatus(
                          p.id,
                          e.target.value as PaymentRecord['status']
                        );
                        await onRefresh();
                      }}
                      className="px-2 py-1 bg-[#faf9f6] border border-[#d6cec0] rounded text-xs"
                    >
                      <option value="pending">Pending</option>
                      <option value="verified">Verified</option>
                      <option value="settled">Settled</option>
                      <option value="rejected">Rejected</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5. APPROVED REGISTRATION FEE INCOME */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#c2953e]" />
            <span>
              Approved Registration Fee Income ({approvedRegProofs.length})
            </span>
          </h3>
          <span className="font-mono-numbers font-bold text-[#1e582e]">
            Total:{' '}
            {approvedRegProofs
              .reduce((s, r) => s + Number(r.amountPaidETB || 0), 0)
              .toLocaleString('en-ET')}{' '}
            ETB
          </span>
        </div>
        {approvedRegProofs.length === 0 ? (
          <p className="text-[#6e7d72]">No approved registration fee proofs yet.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {approvedRegProofs.slice(0, 12).map((pr) => (
              <div
                key={pr.id}
                className="p-2.5 rounded-xl bg-[#faf9f6] border border-[#e5dfd2] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-bold text-[#143521] truncate">{pr.applicantName}</div>
                  <div className="text-[10px] text-[#5d6a60] font-mono-numbers truncate">
                    {pr.role} · Tx: {pr.transactionId}
                  </div>
                </div>
                <span className="font-mono-numbers font-bold text-[#1e582e] shrink-0">
                  +{pr.amountPaidETB} ETB
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// 4. EXPENSES PANEL (TRANSPORT, DATA/PHONE, WAGES, OTHER)
// =========================================================================

interface AdminExpensesPanelProps extends SharedPanelProps {
  expenses: ExpenseRecord[];
}

export const AdminExpensesPanel: React.FC<AdminExpensesPanelProps> = ({
  lang,
  adminUid,
  adminName,
  expenses,
  onRefresh,
  onNotice,
}) => {
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState<ExpenseCategory>('transport');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(getLocalDateStr());
  const [notes, setNotes] = useState('');
  const [filterCat, setFilterCat] = useState<'all' | ExpenseCategory>('all');

  const filtered = useMemo(
    () =>
      filterCat === 'all'
        ? expenses
        : expenses.filter((e) => e.category === filterCat),
    [expenses, filterCat]
  );

  const totalsByCategory = useMemo(() => {
    const out: Record<ExpenseCategory, number> = {
      transport: 0,
      data_phone: 0,
      wages: 0,
      other: 0,
    };
    expenses.forEach((e) => {
      out[e.category] = (out[e.category] || 0) + Number(e.amount || 0);
    });
    return out;
  }, [expenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    onNotice(null);
    try {
      await adminCreateExpense({
        category,
        description,
        amount: Number(amount),
        expenseDate,
        notes,
        adminUid,
        adminName,
      });
      setDescription('');
      setAmount('');
      setNotes('');
      await onRefresh();
      onNotice({ type: 'success', text: 'Expense recorded.' });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save expense.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminDeleteExpense(id);
      await onRefresh();
      onNotice({ type: 'success', text: 'Expense deleted.' });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete expense.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(['transport', 'data_phone', 'wages', 'other'] as ExpenseCategory[]).map((cat) => (
          <div key={cat} className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
            <span className="text-[#6e7d72] block">{getExpenseCategoryLabel(cat, lang)}</span>
            <span className="text-lg font-bold font-mono-numbers text-[#143521] mt-1 block">
              {totalsByCategory[cat].toLocaleString('en-ET')} ETB
            </span>
          </div>
        ))}
      </div>

      <form
        onSubmit={handleAddExpense}
        className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3"
      >
        <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
          <Plus className="w-5 h-5 text-[#c2953e]" />
          <span>
            {lang === 'om'
              ? 'Baasii Galmeessi'
              : lang === 'am'
              ? 'ወጪ መመዝገቢያ'
              : 'Record Business Expense'}
          </span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-semibold"
          >
            <option value="transport">{getExpenseCategoryLabel('transport', lang)}</option>
            <option value="data_phone">{getExpenseCategoryLabel('data_phone', lang)}</option>
            <option value="wages">{getExpenseCategoryLabel('wages', lang)}</option>
            <option value="other">{getExpenseCategoryLabel('other', lang)}</option>
          </select>

          <input
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description * (e.g. Fuel Booke-Harar)"
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
          />

          <input
            type="number"
            min="1"
            step="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (ETB) *"
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
          />

          <input
            type="date"
            required
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes"
            className="flex-1 px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl disabled:opacity-50"
          >
            Save Expense
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
        <div className="p-4 border-b border-[#eee8db] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#143521] font-display">
            Expenses Ledger ({filtered.length})
          </h3>
          <select
            value={filterCat}
            onChange={(e) => setFilterCat(e.target.value as 'all' | ExpenseCategory)}
            className="px-3 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
          >
            <option value="all">All Categories</option>
            <option value="transport">{getExpenseCategoryLabel('transport', lang)}</option>
            <option value="data_phone">{getExpenseCategoryLabel('data_phone', lang)}</option>
            <option value="wages">{getExpenseCategoryLabel('wages', lang)}</option>
            <option value="other">{getExpenseCategoryLabel('other', lang)}</option>
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="p-6 text-[#6e7d72]">No expenses recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[580px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Description</th>
                  <th className="py-2.5 px-3">Amount</th>
                  <th className="py-2.5 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {filtered.map((exp) => (
                  <tr key={exp.id}>
                    <td className="py-2.5 px-3 font-mono-numbers">{exp.expenseDate}</td>
                    <td className="py-2.5 px-3 font-semibold text-[#143521]">
                      {getExpenseCategoryLabel(exp.category, lang)}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-[#143521]">{exp.description}</div>
                      {exp.notes && <div className="text-[10px] text-[#6e7d72]">{exp.notes}</div>}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers font-bold text-[#991b1b]">
                      -{exp.amount.toLocaleString('en-ET')} ETB
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDelete(exp.id)}
                        className="p-1.5 text-[#991b1b] hover:bg-[#fee2e2] rounded-lg"
                        title="Delete expense"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

// =========================================================================
// 5. FINANCIAL REPORTS PANEL (DAY/MONTH, BREAKDOWNS, OUTSTANDING BALANCES, CSV)
// =========================================================================

interface AdminFinancialReportsPanelProps {
  lang: LanguageCode;
  orders: MarketplaceOrder[];
  commissions: CommissionRecord[];
  deliveries: DeliveryRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  registrationProofs: RegistrationPaymentProof[];
  users: DirectoryUserRecord[];
  coinSettings?: CoinSettings;
  coinPurchases?: CoinPurchaseRequest[];
  coinLedger?: CoinLedgerEntry[];
  coinWallets?: CoinWallet[];
  subscriptions?: SubscriptionRecord[];
  featuredRequests?: FeaturedListingRequest[];
  bannerRevenues?: BannerRevenueRecord[];
}

export const AdminFinancialReportsPanel: React.FC<AdminFinancialReportsPanelProps> = ({
  lang,
  orders,
  commissions,
  deliveries,
  payments,
  expenses,
  registrationProofs,
  users,
  coinSettings = DEFAULT_COIN_SETTINGS,
  coinPurchases = [],
  coinLedger = [],
  coinWallets = [],
  subscriptions = [],
  featuredRequests = [],
  bannerRevenues = [],
}) => {
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('month');
  const [selectedDate, setSelectedDate] = useState(getLocalDateStr());
  const [selectedMonth, setSelectedMonth] = useState(getLocalDateStr().slice(0, 7));

  const report = useMemo(
    () =>
      computeFinancialReport({
        periodMode,
        selectedDate,
        selectedMonth,
        orders,
        commissions,
        deliveries,
        payments,
        expenses,
        registrationProofs,
        users,
      }),
    [
      periodMode,
      selectedDate,
      selectedMonth,
      orders,
      commissions,
      deliveries,
      payments,
      expenses,
      registrationProofs,
      users,
    ]
  );

  const coinSummary = useMemo(
    () =>
      computeCoinFinanceSummary({
        coinSettings,
        coinPurchases,
        coinLedger,
        coinWallets,
        periodMode,
        selectedDate,
        selectedMonth,
      }),
    [
      coinSettings,
      coinPurchases,
      coinLedger,
      coinWallets,
      periodMode,
      selectedDate,
      selectedMonth,
    ]
  );

  const monetizationSummary = useMemo(
    () =>
      computeMonetizationFinanceSummary({
        subscriptions,
        featuredRequests,
        bannerRevenues,
        periodMode,
        selectedDate,
        selectedMonth,
      }),
    [subscriptions, featuredRequests, bannerRevenues, periodMode, selectedDate, selectedMonth]
  );

  const handleExportCsv = () => {
    const baseCsv = buildFinancialReportCsv(report);
    const coinCsvLines = [
      '',
      '"COINS & PAID P2P CHAT REVENUE","Metric","Value"',
      `"Coins Sold (Count)","${coinSummary.coinsSoldCount}"`,
      `"Coins Sold Income (ETB)","${coinSummary.coinsSoldETB}"`,
      `"Coins Spent in Chat (Count)","${coinSummary.coinsSpentCount}"`,
      `"Coins Spent Value (ETB)","${coinSummary.coinsSpentETB}"`,
      `"Paid Messages Sent","${coinSummary.paidMessagesCount}"`,
      `"Outstanding Coin Balances (Coins)","${coinSummary.outstandingCoinsCount}"`,
      `"Outstanding Coin Balances (ETB)","${coinSummary.outstandingCoinsETB}"`,
    ];
    const monetizationCsvLines = [
      '',
      '"SUBSCRIPTIONS, FEATURED LISTINGS & SPONSOR BANNERS","Metric","Value"',
      `"Active Subscribers","${monetizationSummary.activeSubscribersCount}"`,
      `"New Subscribers (Selected Month)","${monetizationSummary.newThisMonthCount}"`,
      `"Expired (Selected Month)","${monetizationSummary.expiredThisMonthCount}"`,
      `"Recurring Monthly Revenue (MRR ETB)","${monetizationSummary.mrrETB}"`,
      `"Subscription Cash (Period ETB)","${monetizationSummary.subscriptionCashInPeriodETB}"`,
      `"Featured Listings Income (ETB)","${monetizationSummary.featuredIncomeInPeriodETB}"`,
      `"Sponsor Banner Income (ETB)","${monetizationSummary.bannerIncomeInPeriodETB}"`,
      '',
      '"EXPIRING SUBSCRIPTIONS (<= 7 DAYS)","User","Role","Billing Cycle","Expiry Date","Days Left"',
      ...monetizationSummary.expiringSoonList.map(
        (sub) =>
          `"${(sub.userName || '').replace(/"/g, '""')}","${sub.userRole}","${sub.billingCycle}","${sub.expiryDate || ''}","${sub.daysLeft}"`
      ),
    ];
    const csv = `${baseCsv}\n${coinCsvLines.join('\n')}\n${monetizationCsvLines.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jimaa-hararge-financial-report-${report.periodLabel}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 text-xs">
      {/* HEADER & PERIOD FILTER */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[#256338]" />
            <span>
              {lang === 'om'
                ? 'Gabaasa Faayinaansii'
                : lang === 'am'
                ? 'የፋይናንስ ሪፖርት'
                : 'Financial Reports (Admin Only)'}
            </span>
          </h2>
          <p className="text-[#637267]">
            Period: <strong className="text-[#143521]">{report.periodLabel}</strong> ·{' '}
            {report.ordersCount} active orders
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-[#f4f1ea] p-1 border border-[#ded7ca]">
            {(['day', 'month', 'all'] as ReportPeriodMode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPeriodMode(m)}
                className={`px-3 py-1.5 rounded-lg font-bold capitalize ${
                  periodMode === m ? 'bg-[#143521] text-white' : 'text-[#556358]'
                }`}
              >
                {m === 'day' ? 'By Day' : m === 'month' ? 'By Month' : 'All Time'}
              </button>
            ))}
          </div>

          {periodMode === 'day' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-[#143521]" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent font-mono-numbers focus:outline-none"
              />
            </div>
          )}

          {periodMode === 'month' && (
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-xl">
              <Calendar className="w-3.5 h-3.5 text-[#143521]" />
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="bg-transparent font-mono-numbers focus:outline-none"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-4 py-2 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI GRID */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72]">Total Sales (B2B + B2C)</span>
          <div className="text-xl font-bold font-mono-numbers text-[#143521] mt-1">
            {report.totalSalesETB.toLocaleString('en-ET')} ETB
          </div>
          <div className="text-[11px] text-[#5d6a60] mt-1 font-mono-numbers">
            B2B: {report.b2bSalesETB.toLocaleString('en-ET')} · B2C:{' '}
            {report.b2cSalesETB.toLocaleString('en-ET')}
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72]">Commissions Earned (Period)</span>
          <div className="text-xl font-bold font-mono-numbers text-[#256338] mt-1">
            {report.commissionsEarnedETB.toLocaleString('en-ET')} ETB
          </div>
          <div className="text-[11px] text-[#5d6a60] mt-1 font-mono-numbers">
            Paid Out: {report.commissionsPaidOutETB.toLocaleString('en-ET')} ETB
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72]">Delivery &amp; Registration Fees Income</span>
          <div className="text-xl font-bold font-mono-numbers text-[#256338] mt-1">
            {(
              report.deliveryFeesIncomeETB + report.registrationFeesIncomeETB
            ).toLocaleString('en-ET')}{' '}
            ETB
          </div>
          <div className="text-[11px] text-[#5d6a60] mt-1 font-mono-numbers">
            Delivery: {report.deliveryFeesIncomeETB.toLocaleString('en-ET')} · Reg:{' '}
            {report.registrationFeesIncomeETB.toLocaleString('en-ET')}
          </div>
        </div>

        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72]">Expenses &amp; Net Income</span>
          <div
            className={`text-xl font-bold font-mono-numbers mt-1 ${
              report.netIncomeETB >= 0 ? 'text-[#1e582e]' : 'text-[#991b1b]'
            }`}
          >
            Net: {report.netIncomeETB.toLocaleString('en-ET')} ETB
          </div>
          <div className="text-[11px] text-[#991b1b] mt-1 font-mono-numbers">
            Expenses: -{report.expensesTotalETB.toLocaleString('en-ET')} ETB
          </div>
        </div>
      </div>

      {/* PRODUCT BREAKDOWN */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
        <div className="p-4 border-b border-[#eee8db]">
          <h3 className="text-base font-bold text-[#143521] font-display">
            Breakdown by Product ({report.productBreakdown.length})
          </h3>
        </div>
        {report.productBreakdown.length === 0 ? (
          <p className="p-4 text-[#6e7d72]">No product sales in selected period.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[600px]">
              <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                <tr>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Qty</th>
                  <th className="py-2.5 px-3">Sales (ETB)</th>
                  <th className="py-2.5 px-3">Supplier Comm.</th>
                  <th className="py-2.5 px-3">B2B Comm.</th>
                  <th className="py-2.5 px-3">Agent Comm.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee8db]">
                {report.productBreakdown.map((p) => (
                  <tr key={p.productId}>
                    <td className="py-2.5 px-3 font-bold text-[#143521]">
                      {p.productName}{' '}
                      <span className="text-[10px] text-[#6e7d72]">({p.salesUnit})</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers">
                      {p.quantity} {p.salesUnit}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers font-bold">
                      {p.salesETB.toLocaleString('en-ET')}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers text-[#1e582e]">
                      {p.supplierCommETB.toLocaleString('en-ET')}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers text-[#1e582e]">
                      {p.b2bCommETB.toLocaleString('en-ET')}
                    </td>
                    <td className="py-2.5 px-3 font-mono-numbers text-[#9a6f1e]">
                      {p.agentCommETB.toLocaleString('en-ET')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SUPPLIER & AGENT BREAKDOWNS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
          <div className="p-4 border-b border-[#eee8db]">
            <h3 className="text-base font-bold text-[#143521] font-display">
              Breakdown by Supplier ({report.supplierBreakdown.length})
            </h3>
          </div>
          {report.supplierBreakdown.length === 0 ? (
            <p className="p-4 text-[#6e7d72]">No supplier activity in period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">Supplier</th>
                    <th className="py-2 px-3">Orders</th>
                    <th className="py-2 px-3">Sales</th>
                    <th className="py-2 px-3">Paid Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {report.supplierBreakdown.map((s) => (
                    <tr key={s.supplierId}>
                      <td className="py-2 px-3 font-bold text-[#143521]">{s.supplierName}</td>
                      <td className="py-2 px-3 font-mono-numbers">{s.completedOrdersCount}</td>
                      <td className="py-2 px-3 font-mono-numbers">
                        {s.fulfilledSalesETB.toLocaleString('en-ET')} ETB
                      </td>
                      <td className="py-2 px-3 font-mono-numbers text-[#1e582e]">
                        {s.paidOutETB.toLocaleString('en-ET')} ETB
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
          <div className="p-4 border-b border-[#eee8db]">
            <h3 className="text-base font-bold text-[#143521] font-display">
              Breakdown by Agent ({report.agentBreakdown.length})
            </h3>
          </div>
          {report.agentBreakdown.length === 0 ? (
            <p className="p-4 text-[#6e7d72]">No agent activity in period.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">Agent</th>
                    <th className="py-2 px-3">Orders</th>
                    <th className="py-2 px-3">Earned</th>
                    <th className="py-2 px-3">Paid Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {report.agentBreakdown.map((a) => (
                    <tr key={a.agentId}>
                      <td className="py-2 px-3 font-bold text-[#143521]">{a.agentName}</td>
                      <td className="py-2 px-3 font-mono-numbers">{a.ordersCount}</td>
                      <td className="py-2 px-3 font-mono-numbers">
                        {a.earnedETB.toLocaleString('en-ET')} ETB
                      </td>
                      <td className="py-2 px-3 font-mono-numbers text-[#1e582e]">
                        {a.paidOutETB.toLocaleString('en-ET')} ETB
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* OUTSTANDING BALANCES (ALL TIME: CUSTOMERS WHO OWE + SUPPLIERS OWED) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
          <div className="p-4 border-b border-[#eee8db] flex items-center justify-between">
            <h3 className="text-base font-bold text-[#991b1b] font-display">
              Customers Who Owe ({report.customerBalances.length})
            </h3>
            <span className="font-mono-numbers font-bold text-[#991b1b]">
              {report.customerBalances
                .reduce((s, c) => s + c.balanceDue, 0)
                .toLocaleString('en-ET')}{' '}
              ETB
            </span>
          </div>
          {report.customerBalances.length === 0 ? (
            <p className="p-4 text-[#6e7d72]">No customers owe any balance.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">Customer</th>
                    <th className="py-2 px-3">Balance Due</th>
                    <th className="py-2 px-3">Overdue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {report.customerBalances.map((c) => (
                    <tr key={c.customerKey}>
                      <td className="py-2 px-3 font-bold text-[#143521]">{c.customerName}</td>
                      <td className="py-2 px-3 font-mono-numbers font-bold text-[#991b1b]">
                        {c.balanceDue.toLocaleString('en-ET')} ETB
                      </td>
                      <td className="py-2 px-3 font-mono-numbers">
                        {c.maxDaysOverdue > 0 ? `${c.maxDaysOverdue}d` : 'Due'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#ded7ca] overflow-hidden">
          <div className="p-4 border-b border-[#eee8db] flex items-center justify-between">
            <h3 className="text-base font-bold text-[#9a6f1e] font-display">
              Suppliers Owed ({report.supplierBalances.filter((s) => s.balanceOwedETB > 0).length})
            </h3>
            <span className="font-mono-numbers font-bold text-[#9a6f1e]">
              {report.supplierBalances
                .reduce((s, b) => s + Math.max(0, b.balanceOwedETB), 0)
                .toLocaleString('en-ET')}{' '}
              ETB
            </span>
          </div>
          {report.supplierBalances.filter((s) => s.balanceOwedETB > 0).length === 0 ? (
            <p className="p-4 text-[#6e7d72]">No unpaid supplier balances.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8f6f1] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">Supplier</th>
                    <th className="py-2 px-3">Net Payable</th>
                    <th className="py-2 px-3">Balance Owed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {report.supplierBalances
                    .filter((s) => s.balanceOwedETB > 0)
                    .map((s) => (
                      <tr key={s.supplierId}>
                        <td className="py-2 px-3 font-bold text-[#143521]">{s.supplierName}</td>
                        <td className="py-2 px-3 font-mono-numbers">
                          {s.netPayableETB.toLocaleString('en-ET')} ETB
                        </td>
                        <td className="py-2 px-3 font-mono-numbers font-bold text-[#9a6f1e]">
                          {s.balanceOwedETB.toLocaleString('en-ET')} ETB
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* COINS & PAID P2P CHAT REVENUE REPORT */}
      <div className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#eee8db]">
          <div>
            <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
              <Coins className="w-5 h-5 text-[#c2953e]" />
              <span>Coins &amp; Paid P2P Chat Reports ({report.periodLabel})</span>
            </h3>
            <p className="text-[#637267]">
              Tracks coins sold (count &amp; ETB), coins spent in chat, outstanding balances, messages per day, and daily/monthly coin income.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-[#fdf8ec] border border-[#e5c987] text-[#9a6f1e] font-mono-numbers font-bold">
            1 Coin = {coinSettings.coinPriceETB} ETB
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Coins Sold (Period)</span>
            <div className="text-lg font-bold font-mono-numbers text-[#143521] mt-1">
              {coinSummary.coinsSoldCount.toLocaleString('en-ET')} Coins
            </div>
            <div className="text-[11px] font-mono-numbers text-[#1e582e] font-bold">
              {coinSummary.coinsSoldETB.toLocaleString('en-ET')} ETB
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Coins Spent in Chat</span>
            <div className="text-lg font-bold font-mono-numbers text-[#143521] mt-1">
              {coinSummary.coinsSpentCount.toLocaleString('en-ET')} Coins
            </div>
            <div className="text-[11px] font-mono-numbers text-[#5d6a60]">
              ~{coinSummary.coinsSpentETB.toLocaleString('en-ET')} ETB
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Paid Messages Sent</span>
            <div className="text-lg font-bold font-mono-numbers text-[#143521] mt-1">
              {coinSummary.paidMessagesCount.toLocaleString('en-ET')}
            </div>
            <div className="text-[11px] text-[#5d6a60]">Atomic coin-backed messages</div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Outstanding User Balances</span>
            <div className="text-lg font-bold font-mono-numbers text-[#9a6f1e] mt-1">
              {coinSummary.outstandingCoinsCount.toLocaleString('en-ET')} Coins
            </div>
            <div className="text-[11px] font-mono-numbers text-[#5d6a60]">
              Liability: {coinSummary.outstandingCoinsETB.toLocaleString('en-ET')} ETB
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="border border-[#eee8db] rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#f8f6f1] border-b border-[#eee8db] font-bold text-[#143521]">
              Coin Income &amp; Messages Sent by Day
            </div>
            {coinSummary.dailyIncomeRows.length === 0 ? (
              <p className="p-3.5 text-[#6e7d72]">No coin sales or paid messages in this period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#faf9f6] border-b border-[#eee8db]">
                    <tr>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Coins Sold</th>
                      <th className="py-2 px-3">Income (ETB)</th>
                      <th className="py-2 px-3">Messages Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee8db]">
                    {coinSummary.dailyIncomeRows.map((row) => (
                      <tr key={row.dateKey}>
                        <td className="py-2 px-3 font-mono-numbers font-bold text-[#143521]">
                          {row.dateKey}
                        </td>
                        <td className="py-2 px-3 font-mono-numbers">{row.coinsSold}</td>
                        <td className="py-2 px-3 font-mono-numbers text-[#1e582e] font-bold">
                          {row.etb.toLocaleString('en-ET')} ETB
                        </td>
                        <td className="py-2 px-3 font-mono-numbers">{row.messagesSent}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="border border-[#eee8db] rounded-xl overflow-hidden">
            <div className="px-3.5 py-2.5 bg-[#f8f6f1] border-b border-[#eee8db] font-bold text-[#143521]">
              Coin Income &amp; Messages Sent by Month
            </div>
            {coinSummary.monthlyIncomeRows.length === 0 ? (
              <p className="p-3.5 text-[#6e7d72]">No monthly coin income recorded in period.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#faf9f6] border-b border-[#eee8db]">
                    <tr>
                      <th className="py-2 px-3">Month</th>
                      <th className="py-2 px-3">Coins Sold</th>
                      <th className="py-2 px-3">Income (ETB)</th>
                      <th className="py-2 px-3">Messages Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eee8db]">
                    {coinSummary.monthlyIncomeRows.map((row) => (
                      <tr key={row.monthKey}>
                        <td className="py-2 px-3 font-mono-numbers font-bold text-[#143521]">
                          {row.monthKey}
                        </td>
                        <td className="py-2 px-3 font-mono-numbers">{row.coinsSold}</td>
                        <td className="py-2 px-3 font-mono-numbers text-[#1e582e] font-bold">
                          {row.etb.toLocaleString('en-ET')} ETB
                        </td>
                        <td className="py-2 px-3 font-mono-numbers">{row.messagesSent}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* PHASE 11: SUBSCRIPTIONS, FEATURED LISTINGS & SPONSOR BANNERS REVENUE */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#c2953e]" />
              <span>Plans, Featured (&quot;Filatamaa&quot;) &amp; Sponsor Banners (&quot;Beeksisa&quot;)</span>
            </h3>
            <p className="text-[11px] text-[#637267]">
              Active subscribers, monthly subscription dynamics, recurring MRR, featured slot fees,
              sponsor banner income &amp; 7-day expiry alerts
            </p>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#fdf6e7] text-[#9a6f1e] border border-[#e7cfa0]">
            Period: {report.periodLabel}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Active Subscribers</span>
            <div className="text-lg font-bold font-mono-numbers text-[#143521] mt-1">
              {monetizationSummary.activeSubscribersCount.toLocaleString('en-ET')}
            </div>
            <div className="text-[11px] text-[#5d6a60]">Paid PREMIUM active</div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">New This Month</span>
            <div className="text-lg font-bold font-mono-numbers text-[#1e582e] mt-1">
              +{monetizationSummary.newThisMonthCount.toLocaleString('en-ET')}
            </div>
            <div className="text-[11px] text-[#5d6a60]">
              Expired: {monetizationSummary.expiredThisMonthCount}
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">MRR (Monthly Eq.)</span>
            <div className="text-lg font-bold font-mono-numbers text-[#1e582e] mt-1">
              {monetizationSummary.mrrETB.toLocaleString('en-ET')} ETB
            </div>
            <div className="text-[11px] text-[#5d6a60]">Recurring run-rate</div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Subscription Cash</span>
            <div className="text-lg font-bold font-mono-numbers text-[#143521] mt-1">
              {monetizationSummary.subscriptionCashInPeriodETB.toLocaleString('en-ET')} ETB
            </div>
            <div className="text-[11px] text-[#5d6a60]">Collected in period</div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Featured Income</span>
            <div className="text-lg font-bold font-mono-numbers text-[#9a6f1e] mt-1">
              {monetizationSummary.featuredIncomeInPeriodETB.toLocaleString('en-ET')} ETB
            </div>
            <div className="text-[11px] text-[#5d6a60]">&quot;Filatamaa&quot; slots</div>
          </div>

          <div className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db]">
            <span className="text-[#6e7d72]">Banner Income</span>
            <div className="text-lg font-bold font-mono-numbers text-[#9a6f1e] mt-1">
              {monetizationSummary.bannerIncomeInPeriodETB.toLocaleString('en-ET')} ETB
            </div>
            <div className="text-[11px] text-[#5d6a60]">&quot;Beeksisa&quot; sponsors</div>
          </div>
        </div>

        <div className="border border-[#eee8db] rounded-xl overflow-hidden">
          <div className="px-3.5 py-2.5 bg-[#f8f6f1] border-b border-[#eee8db] font-bold text-[#143521] flex items-center justify-between">
            <span>Expiring Soon (&le; 7 Days)</span>
            <span className="text-[11px] font-bold text-[#9a6f1e]">
              {monetizationSummary.expiringSoonList.length} accounts
            </span>
          </div>
          {monetizationSummary.expiringSoonList.length === 0 ? (
            <p className="p-3.5 text-[#6e7d72]">
              No active PREMIUM subscriptions expiring within the next 7 days.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#faf9f6] border-b border-[#eee8db]">
                  <tr>
                    <th className="py-2 px-3">Account</th>
                    <th className="py-2 px-3">Role</th>
                    <th className="py-2 px-3">Cycle</th>
                    <th className="py-2 px-3">Expiry Date</th>
                    <th className="py-2 px-3">Days Left</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eee8db]">
                  {monetizationSummary.expiringSoonList.map((sub) => (
                    <tr key={sub.id}>
                      <td className="py-2 px-3 font-bold text-[#143521]">{sub.userName}</td>
                      <td className="py-2 px-3 uppercase text-[11px]">{sub.userRole}</td>
                      <td className="py-2 px-3 font-mono-numbers">{sub.billingCycle}</td>
                      <td className="py-2 px-3 font-mono-numbers">{sub.expiryDate || '-'}</td>
                      <td className="py-2 px-3 font-bold text-[#991b1b] font-mono-numbers">
                        {sub.daysLeft}d
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
