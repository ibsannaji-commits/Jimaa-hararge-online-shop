import React, { useMemo, useState } from 'react';
import {
  AdminAuditCategory,
  AdminAuditLog,
  BannerRevenueRecord,
  BasmatiMediaItem,
  CoinLedgerEntry,
  CoinPurchaseRequest,
  CoinWallet,
  CommissionRecord,
  DailyPriceBoardEntry,
  DeliveryRecord,
  DirectoryUserRecord,
  ExpenseRecord,
  FeaturedListingRequest,
  FeaturedListingSlot,
  LanguageCode,
  LiveEvent,
  MarketplaceOrder,
  P2PEscrowRecord,
  P2PListing,
  P2POrder,
  PaymentRecord,
  Product,
  RegistrationPaymentProof,
  SponsorBanner,
  SubscriptionRecord,
  SupplierOffer,
} from '../types';
import {
  downloadAllDataJson,
  downloadAllDataMasterCsv,
  logAdminAuditAction,
  PlatformExportSnapshot,
  ReconcileReport,
  runFinancialAndSecurityReconcile,
} from '../services/auditExportService';
import { calculateMessageCoinCost, detectContactBypassAttempt } from '../services/coinChatService';
import { validateEthiopianPhoneInput } from '../utils/rateLimiter';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileJson,
  FileSpreadsheet,
  History,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';

interface AdminHardeningPanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminEmail: string;
  adminName: string;
  products: Product[];
  users: DirectoryUserRecord[];
  offers: SupplierOffer[];
  orders: MarketplaceOrder[];
  commissions: CommissionRecord[];
  deliveries: DeliveryRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  registrationProofs: RegistrationPaymentProof[];
  p2pListings: P2PListing[];
  p2pOrders: P2POrder[];
  p2pEscrows: P2PEscrowRecord[];
  coinWallets: CoinWallet[];
  coinLedger: CoinLedgerEntry[];
  coinPurchases: CoinPurchaseRequest[];
  basmatiMedia: BasmatiMediaItem[];
  dailyPriceBoard: DailyPriceBoardEntry[];
  liveEvents: LiveEvent[];
  subscriptions: SubscriptionRecord[];
  featuredRequests: FeaturedListingRequest[];
  featuredSlots: FeaturedListingSlot[];
  sponsorBanners: SponsorBanner[];
  bannerRevenues: BannerRevenueRecord[];
  auditLogs: AdminAuditLog[];
  onRefresh: () => Promise<void>;
}

const AUDIT_CATEGORIES: ('ALL' | AdminAuditCategory)[] = [
  'ALL',
  'USER_APPROVAL',
  'VERIFICATION',
  'PRICE_APPROVAL',
  'ORDER_STATUS',
  'PAYMENT_ESCROW',
  'COMMISSION_RATE',
  'COIN_WALLET',
  'MODERATION',
  'MONETIZATION',
  'DATA_EXPORT',
  'SETTINGS',
];

export const AdminHardeningPanel: React.FC<AdminHardeningPanelProps> = ({
  lang,
  adminUid,
  adminEmail,
  adminName,
  products,
  users,
  offers,
  orders,
  commissions,
  deliveries,
  payments,
  expenses,
  registrationProofs,
  p2pListings,
  p2pOrders,
  p2pEscrows,
  coinWallets,
  coinLedger,
  coinPurchases,
  basmatiMedia,
  dailyPriceBoard,
  liveEvents,
  subscriptions,
  featuredRequests,
  featuredSlots,
  sponsorBanners,
  bannerRevenues,
  auditLogs,
  onRefresh,
}) => {
  const [auditFilter, setAuditFilter] = useState<'ALL' | AdminAuditCategory>('ALL');
  const [auditSearch, setAuditSearch] = useState('');
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [reconcileTick, setReconcileTick] = useState(0);

  const reconcile: ReconcileReport = useMemo(() => {
    void reconcileTick;
    return runFinancialAndSecurityReconcile({
      coinWallets,
      coinLedger,
      coinPurchases,
      registrationProofs,
      p2pEscrows,
      subscriptions,
      featuredRequests,
      orders,
      commissions,
      products,
      users,
    });
  }, [
    reconcileTick,
    coinWallets,
    coinLedger,
    coinPurchases,
    registrationProofs,
    p2pEscrows,
    subscriptions,
    featuredRequests,
    orders,
    commissions,
    products,
    users,
  ]);

  const readinessChecks = useMemo(() => {
    const unicodeAm = calculateMessageCoinCost('ሰላም ኢትዮጵያ', 160);
    const unicodeLong = calculateMessageCoinCost('a'.repeat(161), 160);
    const bypassPhone = detectContactBypassAttempt('Call me 0911223344', 'en');
    const bypassLink = detectContactBypassAttempt('https://wa.me/251911223344', 'en');
    const validPhone = validateEthiopianPhoneInput('0944615768', 'en');
    const invalidPhone = validateEthiopianPhoneInput('12345', 'en');
    const appCheckConfigured = Boolean(import.meta.env?.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY?.trim());

    return [
      {
        label: 'Coin Unicode Counter & Rounding (160 chars = 1 coin, 161 chars = 2 coins)',
        passed: unicodeAm.coinCost === 1 && unicodeLong.coinCost === 2,
        detail: `Amharic 10 chars = ${unicodeAm.coinCost}c · 161 chars = ${unicodeLong.coinCost}c`,
      },
      {
        label: 'Anti-Bypass Chat Guard (blocks phone & WhatsApp links at 0 coin cost)',
        passed: bypassPhone.blocked && bypassLink.blocked,
        detail: 'Phone & WhatsApp/Telegram patterns intercepted pre-send',
      },
      {
        label: 'Ethiopian Phone Format Validator (+251 / 09 / 07)',
        passed: validPhone.valid && !invalidPhone.valid,
        detail: `Normalized sample: ${validPhone.normalized}`,
      },
      {
        label: 'Financial & Catalog Reconcile Checker',
        passed: reconcile.overallPassed,
        detail: reconcile.overallPassed
          ? `0 mismatches across ${reconcile.walletRows.length} wallets & ${products.length} products`
          : 'Mismatches found — inspect Reconcile table below',
      },
      {
        label: 'Optional Firebase App Check Site Key Configured',
        passed: appCheckConfigured,
        optional: true,
        detail: appCheckConfigured
          ? 'VITE_RECAPTCHA_ENTERPRISE_SITE_KEY active'
          : 'Optional: set VITE_RECAPTCHA_ENTERPRISE_SITE_KEY before final custom-domain deploy',
      },
    ];
  }, [reconcile, products.length]);

  const buildSnapshot = (): PlatformExportSnapshot => ({
    exportedAtIso: new Date().toISOString(),
    exportedByEmail: adminEmail,
    products,
    users,
    offers,
    orders,
    commissions,
    deliveries,
    payments,
    expenses,
    registrationProofs,
    p2pListings,
    p2pOrders,
    p2pEscrows,
    coinWallets,
    coinLedger,
    coinPurchases,
    basmatiMedia,
    dailyPriceBoard,
    liveEvents,
    subscriptions,
    featuredRequests,
    featuredSlots,
    sponsorBanners,
    bannerRevenues,
    auditLogs,
  });

  const handleExportJson = async () => {
    const snapshot = buildSnapshot();
    downloadAllDataJson(snapshot);
    setExportStatus(
      lang === 'om'
        ? 'Daataan guutuun JSONn buufameera.'
        : lang === 'am'
        ? 'ሙሉ ዳታ በJSON ወርዷል።'
        : 'Full platform JSON backup downloaded (private ID photo paths redacted).'
    );
    await logAdminAuditAction({
      category: 'DATA_EXPORT',
      action: 'EXPORT_ALL_JSON',
      targetCollection: 'platform_backup',
      targetId: `json-${Date.now()}`,
      targetLabel: 'JSON Full Backup',
      summary: `Exported ${orders.length} orders, ${users.length} users, ${commissions.length} commissions, ${coinLedger.length} ledger rows`,
      adminUid,
      adminEmail,
      adminName,
    });
    await onRefresh();
  };

  const handleExportCsv = async () => {
    const snapshot = buildSnapshot();
    downloadAllDataMasterCsv(snapshot);
    setExportStatus(
      lang === 'om'
        ? 'Daataan guutuun CSVn buufameera.'
        : lang === 'am'
        ? 'ሙሉ ዳታ በCSV ወርዷል።'
        : 'Master CSV sheet downloaded (formula-escaped & privacy-safe).'
    );
    await logAdminAuditAction({
      category: 'DATA_EXPORT',
      action: 'EXPORT_ALL_CSV',
      targetCollection: 'platform_backup',
      targetId: `csv-${Date.now()}`,
      targetLabel: 'Master CSV Export',
      summary: `Exported CSV workbook across orders, users, finance, P2P, coins & audit logs`,
      adminUid,
      adminEmail,
      adminName,
    });
    await onRefresh();
  };

  const filteredLogs = auditLogs.filter((entry) => {
    if (auditFilter !== 'ALL' && entry.category !== auditFilter) return false;
    if (auditSearch.trim()) {
      const q = auditSearch.trim().toLowerCase();
      const hay = `${entry.action} ${entry.targetLabel} ${entry.summary} ${entry.adminEmail}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* 1. EXPORT ALL DATA (DATA SAFETY) */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Download className="w-5 h-5 text-[#006B3F]" />
              <span>
                {lang === 'om'
                  ? 'Kuusaa Daataa Guutuu Buusi (Export All Data)'
                  : lang === 'am'
                  ? 'ሙሉ ዳታ ማውጫ (Export All Data)'
                  : 'Export All Platform Data (CSV & JSON)'}
              </span>
            </h2>
            <p className="text-xs text-[#617066] mt-0.5">
              Includes products, orders, commissions, payments, expenses, P2P escrow, coin wallets &amp; ledger, subscriptions, and audit logs. Private ID photo storage paths are automatically redacted.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-4 py-2.5 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl flex items-center gap-1.5 min-h-[40px]"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="px-4 py-2.5 text-xs font-bold text-[#143521] bg-[#f4f1ea] hover:bg-[#e8e3d8] border border-[#d6cec0] rounded-xl flex items-center gap-1.5 min-h-[40px]"
            >
              <FileJson className="w-4 h-4" />
              <span>Export JSON</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2 text-[11px]">
          <div className="p-2.5 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Products</div>
            <div className="font-bold text-[#143521] font-mono-numbers">{products.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Users</div>
            <div className="font-bold text-[#143521] font-mono-numbers">{users.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Orders (B2B/B2C)</div>
            <div className="font-bold text-[#143521] font-mono-numbers">{orders.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">P2P Escrows</div>
            <div className="font-bold text-[#143521] font-mono-numbers">{p2pEscrows.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Coin Ledger Rows</div>
            <div className="font-bold text-[#143521] font-mono-numbers">{coinLedger.length}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Audit Logs</div>
            <div className="font-bold text-[#143521] font-mono-numbers">{auditLogs.length}</div>
          </div>
        </div>

        {exportStatus && (
          <div className="p-3 rounded-xl bg-[#ecf7ed] border border-[#c3e6c8] text-xs font-semibold text-[#1e582e] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{exportStatus}</span>
          </div>
        )}
      </div>

      {/* 2. COIN & MONEY RECONCILE CHECKER */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#D4AF37]" />
              <span>Financial, Coin &amp; Integrity Reconcile</span>
            </h2>
            <p className="text-xs text-[#617066]">
              Verifies coin wallet balances equal ledger sums, zero duplicate TxIDs exist, commissions apply only to paid completed orders, and catalog units/prices obey policy.
            </p>
          </div>
          <button
            type="button"
            onClick={async () => {
              await onRefresh();
              setReconcileTick((t) => t + 1);
            }}
            className="px-3.5 py-2 text-xs font-bold text-[#143521] bg-[#f4f1ea] hover:bg-[#e8e3d8] rounded-xl flex items-center gap-1.5 self-start"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-run Reconcile</span>
          </button>
        </div>

        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            reconcile.overallPassed
              ? 'bg-[#ecf7ed] border-[#b7e2be] text-[#14532d]'
              : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
          }`}
        >
          {reconcile.overallPassed ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>
            {reconcile.overallPassed
              ? `ALL RECONCILE CHECKS PASSED · Checked at ${new Date(reconcile.checkedAtIso).toLocaleTimeString()}`
              : `ATTENTION: ${
                  reconcile.walletMismatches.length +
                  reconcile.duplicateTxIds.length +
                  reconcile.commissionViolations.length +
                  reconcile.escrowMathViolations.length +
                  reconcile.catalogViolations.length
                } integrity issue(s) detected.`}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Coin Wallets vs Ledger</div>
            <div className="font-bold text-sm text-[#143521] mt-0.5">
              {reconcile.walletMismatches.length === 0 ? 'PASS' : `${reconcile.walletMismatches.length} Mismatch`}
            </div>
            <div className="text-[11px] text-[#6e7d72]">
              {reconcile.walletRows.length - reconcile.walletMismatches.length}/{reconcile.walletRows.length} matched
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Duplicate Active TxIDs</div>
            <div className="font-bold text-sm text-[#143521] mt-0.5">
              {reconcile.duplicateTxIds.length === 0 ? '0 Duplicates (PASS)' : `${reconcile.duplicateTxIds.length} Found`}
            </div>
            <div className="text-[11px] text-[#6e7d72]">Across Reg, Coins, P2P, Plans</div>
          </div>
          <div className="p-3 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">Order Commission Invariants</div>
            <div className="font-bold text-sm text-[#143521] mt-0.5">
              {reconcile.commissionViolations.length === 0 ? '0 Violations (PASS)' : `${reconcile.commissionViolations.length} Issues`}
            </div>
            <div className="text-[11px] text-[#6e7d72]">Requires Completed + Paid</div>
          </div>
          <div className="p-3 rounded-xl bg-[#faf8f2] border border-[#ebe4d6]">
            <div className="text-[#6e7d72]">P2P Escrow &amp; Catalog Rules</div>
            <div className="font-bold text-sm text-[#143521] mt-0.5">
              {reconcile.escrowMathViolations.length + reconcile.catalogViolations.length === 0
                ? '0 Violations (PASS)'
                : `${reconcile.escrowMathViolations.length + reconcile.catalogViolations.length} Issues`}
            </div>
            <div className="text-[11px] text-[#6e7d72]">Units + Net Payout Math</div>
          </div>
        </div>

        {/* Detailed Issue Alerts if any */}
        {(reconcile.duplicateTxIds.length > 0 ||
          reconcile.commissionViolations.length > 0 ||
          reconcile.escrowMathViolations.length > 0 ||
          reconcile.catalogViolations.length > 0) && (
          <div className="p-3.5 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-xs text-[#991b1b] space-y-1.5">
            {reconcile.duplicateTxIds.map((d, i) => (
              <div key={`tx-${i}`}>
                Duplicate TxID [{d.domain}]: <strong>{d.txId}</strong> ({d.count}x)
              </div>
            ))}
            {reconcile.commissionViolations.map((c, i) => (
              <div key={`cm-${i}`}>
                Commission {c.commissionId}: {c.reason}
              </div>
            ))}
            {reconcile.escrowMathViolations.map((e, i) => (
              <div key={`es-${i}`}>
                Escrow {e.escrowId}: {e.reason}
              </div>
            ))}
            {reconcile.catalogViolations.map((cat, i) => (
              <div key={`ct-${i}`}>
                Product {cat.productName}: {cat.reason}
              </div>
            ))}
          </div>
        )}

        {/* Per-User Coin Wallet vs Ledger Table */}
        {reconcile.walletRows.length > 0 && (
          <div className="overflow-x-auto border border-[#e8e2d7] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f4ec] text-[#4a574d] font-bold">
                <tr>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Wallet Balance</th>
                  <th className="px-3 py-2">Ledger Sum</th>
                  <th className="px-3 py-2">Purchased (W/L)</th>
                  <th className="px-3 py-2">Spent (W/L)</th>
                  <th className="px-3 py-2">Entries</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eee9de]">
                {reconcile.walletRows.map((row) => (
                  <tr key={row.uid} className={row.matched ? '' : 'bg-[#fef2f2]'}>
                    <td className="px-3 py-2 font-medium text-[#143521]">{row.userName}</td>
                    <td className="px-3 py-2 font-mono-numbers">{row.walletBalance}</td>
                    <td className="px-3 py-2 font-mono-numbers">{row.ledgerSum}</td>
                    <td className="px-3 py-2 font-mono-numbers">
                      {row.walletPurchased} / {row.ledgerPurchased}
                    </td>
                    <td className="px-3 py-2 font-mono-numbers">
                      {row.walletSpent} / {row.ledgerSpent}
                    </td>
                    <td className="px-3 py-2 font-mono-numbers">{row.ledgerEntryCount}</td>
                    <td className="px-3 py-2">
                      {row.matched ? (
                        <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold text-[10px]">
                          MATCHED
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded bg-[#fee2e2] text-[#991b1b] font-bold text-[10px]">
                          {row.issue}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. LAUNCH READINESS SELF-TESTS */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3">
        <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#006B3F]" />
          <span>Runtime Hardening Verification</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          {readinessChecks.map((chk, idx) => (
            <div
              key={idx}
              className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                chk.passed
                  ? 'bg-[#f7fbf8] border-[#c4e4c8]'
                  : chk.optional
                  ? 'bg-[#fffbeb] border-[#fde68a]'
                  : 'bg-[#fef2f2] border-[#fecaca]'
              }`}
            >
              <CheckCircle2
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  chk.passed
                    ? 'text-[#1e582e]'
                    : chk.optional
                    ? 'text-[#b45309]'
                    : 'text-[#991b1b]'
                }`}
              />
              <div>
                <div className="font-bold text-[#143521]">{chk.label}</div>
                <div className="text-[#5d6a60] text-[11px] mt-0.5">{chk.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 4. IMMUTABLE ADMIN AUDIT LOG */}
      <div className="p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <History className="w-5 h-5 text-[#143521]" />
              <span>Admin Action Audit Log ({filteredLogs.length})</span>
            </h2>
            <p className="text-xs text-[#617066]">
              Append-only record of approvals, status changes, payments, rate updates, coin adjustments, and data exports. Cannot be edited or deleted.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#7a897e] absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Search logs..."
                className="pl-8 pr-3 py-1.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
              />
            </div>
            <select
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value as 'ALL' | AdminAuditCategory)}
              className="px-2.5 py-1.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
            >
              {AUDIT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6e7d72] bg-[#faf8f2] rounded-xl border border-dashed border-[#ded7ca]">
            {lang === 'om'
              ? 'Galmeen gocha Admin ammaaf duwwaa dha.'
              : lang === 'am'
              ? 'የአስተዳዳሪ የእንቅስቃሴ መዝገብ ገና ባዶ ነው።'
              : 'No admin audit entries recorded yet for this filter.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {filteredLogs.slice(0, 100).map((entry) => (
              <div
                key={entry.id}
                className="p-3 rounded-xl bg-[#faf9f6] border border-[#e6e0d4] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-[#143521] text-white font-bold text-[10px]">
                      {entry.category}
                    </span>
                    <span className="font-bold text-[#143521]">{entry.action}</span>
                    <span className="text-[#6e7d72]">· {entry.targetLabel}</span>
                  </div>
                  <div className="text-[#4a574d]">{entry.summary}</div>
                </div>
                <div className="text-[11px] text-[#6e7d72] sm:text-right shrink-0">
                  <div>{new Date(entry.createdAt).toLocaleString()}</div>
                  <div className="font-mono text-[10px]">{entry.adminEmail}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
