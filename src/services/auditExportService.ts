import {
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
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
import { getLocalDateStr } from '../utils/orderHelpers';
import { isOrderCancelled, isOrderCompleted } from '../utils/financeHelpers';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function generateAuditId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `aud-${Date.now()}-${rand}`;
}

export async function logAdminAuditAction(params: {
  category: AdminAuditCategory;
  action: string;
  targetCollection: string;
  targetId: string;
  targetLabel?: string;
  summary: string;
  adminUid: string;
  adminEmail: string;
  adminName?: string;
  beforeSummary?: string | null;
  afterSummary?: string | null;
}): Promise<void> {
  if (!params.adminUid) return;
  const id = generateAuditId();
  const dateKey = getLocalDateStr();
  try {
    await setDoc(doc(db, 'admin_audit_logs', id), {
      id,
      category: params.category,
      action: params.action.trim().slice(0, 80),
      targetCollection: params.targetCollection.trim().slice(0, 80),
      targetId: params.targetId.trim().slice(0, 128),
      targetLabel: (params.targetLabel || params.targetId).trim().slice(0, 120),
      summary: params.summary.trim().slice(0, 500),
      adminUid: params.adminUid,
      adminEmail: params.adminEmail.trim().slice(0, 160),
      adminName: (params.adminName || 'Super Admin').trim().slice(0, 120),
      beforeSummary: params.beforeSummary ? params.beforeSummary.trim().slice(0, 300) : null,
      afterSummary: params.afterSummary ? params.afterSummary.trim().slice(0, 300) : null,
      dateKey,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Non-blocking safeguard so admin primary action is never lost if telemetry fails
    console.warn('Audit log write skipped:', err instanceof Error ? err.message : err);
  }
}

export async function fetchAdminAuditLogs(maxCount = 250): Promise<AdminAuditLog[]> {
  try {
    const snap = await getDocs(query(collection(db, 'admin_audit_logs'), limit(maxCount)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id || d.id),
          category: (data.category as AdminAuditCategory) || 'SETTINGS',
          action: String(data.action || ''),
          targetCollection: String(data.targetCollection || ''),
          targetId: String(data.targetId || ''),
          targetLabel: String(data.targetLabel || ''),
          summary: String(data.summary || ''),
          adminUid: String(data.adminUid || ''),
          adminEmail: String(data.adminEmail || ''),
          adminName: String(data.adminName || 'Super Admin'),
          beforeSummary: data.beforeSummary ? String(data.beforeSummary) : null,
          afterSummary: data.afterSummary ? String(data.afterSummary) : null,
          dateKey: String(data.dateKey || ''),
          createdAt: tsToIso(data.createdAt),
        } as AdminAuditLog;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    console.warn('Unable to load admin audit logs:', err instanceof Error ? err.message : err);
    return [];
  }
}

// =========================================================================
// RECONCILE CHECKER (WALLETS VS LEDGER, TXID UNIQUENESS, COMMISSIONS, CATALOG)
// =========================================================================

export interface WalletReconcileRow {
  uid: string;
  userName: string;
  walletBalance: number;
  ledgerSum: number;
  walletPurchased: number;
  ledgerPurchased: number;
  walletSpent: number;
  ledgerSpent: number;
  ledgerEntryCount: number;
  matched: boolean;
  issue: string | null;
}

export interface ReconcileReport {
  checkedAtIso: string;
  overallPassed: boolean;
  walletRows: WalletReconcileRow[];
  walletMismatches: WalletReconcileRow[];
  duplicateTxIds: { domain: string; txId: string; count: number }[];
  commissionViolations: { commissionId: string; orderId: string; reason: string }[];
  catalogViolations: { productId: string; productName: string; reason: string }[];
  escrowMathViolations: { escrowId: string; reason: string }[];
}

export function runFinancialAndSecurityReconcile(params: {
  coinWallets: CoinWallet[];
  coinLedger: CoinLedgerEntry[];
  coinPurchases: CoinPurchaseRequest[];
  registrationProofs: RegistrationPaymentProof[];
  p2pEscrows: P2PEscrowRecord[];
  subscriptions: SubscriptionRecord[];
  featuredRequests: FeaturedListingRequest[];
  orders: MarketplaceOrder[];
  commissions: CommissionRecord[];
  products: Product[];
  users: DirectoryUserRecord[];
}): ReconcileReport {
  const userMap = new Map<string, string>();
  params.users.forEach((u) => userMap.set(u.account.uid, u.account.displayName));

  // 1. Coin Wallet vs Ledger Reconciliation
  const ledgerByUid = new Map<string, CoinLedgerEntry[]>();
  for (const entry of params.coinLedger) {
    const arr = ledgerByUid.get(entry.uid) || [];
    arr.push(entry);
    ledgerByUid.set(entry.uid, arr);
  }

  const walletByUid = new Map<string, CoinWallet>();
  params.coinWallets.forEach((w) => walletByUid.set(w.uid, w));

  const allWalletUids = new Set<string>([...walletByUid.keys(), ...ledgerByUid.keys()]);
  const walletRows: WalletReconcileRow[] = [];

  for (const uid of allWalletUids) {
    const w = walletByUid.get(uid);
    const entries = ledgerByUid.get(uid) || [];
    const walletBalance = Number(w?.balance ?? 0);
    const walletPurchased = Number(w?.totalPurchased ?? 0);
    const walletSpent = Number(w?.totalSpent ?? 0);

    const ledgerSum = entries.reduce((sum, e) => sum + Number(e.coinDelta || 0), 0);
    const ledgerPurchased = entries
      .filter((e) => e.entryType === 'BUY' && e.coinDelta > 0)
      .reduce((sum, e) => sum + Number(e.coinDelta || 0), 0);
    const ledgerSpent = entries
      .filter((e) => e.entryType === 'SPEND' && e.coinDelta < 0)
      .reduce((sum, e) => sum + Math.abs(Number(e.coinDelta || 0)), 0);

    const issues: string[] = [];
    if (walletBalance < 0) issues.push(`Negative balance (${walletBalance})`);
    if (walletBalance !== ledgerSum) {
      issues.push(`Balance ${walletBalance} != Ledger sum ${ledgerSum}`);
    }
    if (walletPurchased !== ledgerPurchased) {
      issues.push(`Purchased ${walletPurchased} != BUY ledger ${ledgerPurchased}`);
    }
    if (walletSpent !== ledgerSpent) {
      issues.push(`Spent ${walletSpent} != SPEND ledger ${ledgerSpent}`);
    }

    walletRows.push({
      uid,
      userName: entries[0]?.userName || userMap.get(uid) || uid.slice(0, 10),
      walletBalance,
      ledgerSum,
      walletPurchased,
      ledgerPurchased,
      walletSpent,
      ledgerSpent,
      ledgerEntryCount: entries.length,
      matched: issues.length === 0,
      issue: issues.length > 0 ? issues.join('; ') : null,
    });
  }

  const walletMismatches = walletRows.filter((r) => !r.matched);

  // 2. Duplicate Transaction ID Check across active/pending/approved payment registries
  const duplicateTxIds: { domain: string; txId: string; count: number }[] = [];
  const countDuplicates = (domain: string, txList: string[]) => {
    const counts = new Map<string, number>();
    txList.forEach((raw) => {
      const clean = raw.trim().toUpperCase();
      if (!clean) return;
      counts.set(clean, (counts.get(clean) || 0) + 1);
    });
    counts.forEach((count, txId) => {
      if (count > 1) duplicateTxIds.push({ domain, txId, count });
    });
  };

  countDuplicates(
    'Registration Proofs',
    params.registrationProofs.filter((p) => p.status !== 'REJECTED').map((p) => p.transactionId)
  );
  countDuplicates(
    'Coin Purchases',
    params.coinPurchases.filter((p) => p.status !== 'REJECTED').map((p) => p.transactionId)
  );
  countDuplicates(
    'P2P Escrow',
    params.p2pEscrows.map((e) => e.buyerTxId)
  );
  countDuplicates(
    'Monetization (Subscriptions + Featured)',
    [
      ...params.subscriptions.filter((s) => s.status !== 'REJECTED').map((s) => s.transactionId),
      ...params.featuredRequests.filter((f) => f.status !== 'REJECTED').map((f) => f.transactionId),
    ]
  );

  // 3. Commission Rule Invariants: generated ONLY when completed AND paid (0 on cancelled/unpaid)
  const orderById = new Map<string, MarketplaceOrder>();
  params.orders.forEach((o) => orderById.set(o.id, o));

  const commissionViolations: { commissionId: string; orderId: string; reason: string }[] = [];
  for (const comm of params.commissions) {
    const ord = orderById.get(comm.orderId);
    if (!ord) {
      commissionViolations.push({
        commissionId: comm.id,
        orderId: comm.orderId,
        reason: 'Commission references a missing order.',
      });
      continue;
    }
    if (isOrderCancelled(ord.status)) {
      commissionViolations.push({
        commissionId: comm.id,
        orderId: ord.id,
        reason: `Commission exists on CANCELLED order (${ord.orderCode}).`,
      });
    } else if (!isOrderCompleted(ord.status) || ord.paymentStatus !== 'paid') {
      commissionViolations.push({
        commissionId: comm.id,
        orderId: ord.id,
        reason: `Order ${ord.orderCode} is status="${ord.status}", paymentStatus="${ord.paymentStatus}" (commissions require completed + paid).`,
      });
    }
  }

  // 4. P2P Escrow Payout Math Invariant
  const escrowMathViolations: { escrowId: string; reason: string }[] = [];
  for (const esc of params.p2pEscrows) {
    if (esc.escrowStatus === 'PAYOUT_COMPLETED') {
      const expectedNet = Number((esc.grossAmount - esc.commissionAmount).toFixed(2));
      if (Math.abs(expectedNet - Number(esc.netPayoutAmount || 0)) > 0.05) {
        escrowMathViolations.push({
          escrowId: esc.id,
          reason: `Gross (${esc.grossAmount}) - Commission (${esc.commissionAmount}) != Net Payout (${esc.netPayoutAmount}).`,
        });
      }
      if (!esc.commissionRateWasSet) {
        escrowMathViolations.push({
          escrowId: esc.id,
          reason: 'P2P payout completed without confirmed Admin commission rate flag.',
        });
      }
    }
  }

  // 5. Catalog Unit & Zero-Invented-Price Invariants
  const catalogViolations: { productId: string; productName: string; reason: string }[] = [];
  for (const prod of params.products) {
    const isBasmati = prod.id.startsWith('bas-') || prod.category === 'basmati';
    if (isBasmati && prod.salesUnit !== 'kg') {
      catalogViolations.push({
        productId: prod.id,
        productName: prod.name,
        reason: `Basmati grade must use unit "kg" (found "${prod.salesUnit}").`,
      });
    }
    if ((prod.id === 'jh-003' || prod.code === 'JH-003') && prod.salesUnit !== 'kg') {
      catalogViolations.push({
        productId: prod.id,
        productName: prod.name,
        reason: `Tacoree (JH-003) must use unit "kg" (found "${prod.salesUnit}").`,
      });
    }
    if (
      !isBasmati &&
      prod.id !== 'jh-003' &&
      ['jh-001', 'jh-002', 'jh-004', 'jh-005', 'jh-006', 'jh-007'].includes(prod.id) &&
      prod.salesUnit !== 'firii'
    ) {
      catalogViolations.push({
        productId: prod.id,
        productName: prod.name,
        reason: `Fresh product must use unit "firii" (found "${prod.salesUnit}").`,
      });
    }
    if (
      (prod.approvedRetailPrice !== null || prod.approvedWholesalePrice !== null) &&
      !prod.approvedOfferId &&
      !prod.approvedSupplierId
    ) {
      catalogViolations.push({
        productId: prod.id,
        productName: prod.name,
        reason: 'Published price lacks approved supplier offer attribution.',
      });
    }
  }

  const overallPassed =
    walletMismatches.length === 0 &&
    duplicateTxIds.length === 0 &&
    commissionViolations.length === 0 &&
    escrowMathViolations.length === 0 &&
    catalogViolations.length === 0;

  return {
    checkedAtIso: new Date().toISOString(),
    overallPassed,
    walletRows: walletRows.sort((a, b) => Number(a.matched) - Number(b.matched)),
    walletMismatches,
    duplicateTxIds,
    commissionViolations,
    catalogViolations,
    escrowMathViolations,
  };
}

// =========================================================================
// FULL PLATFORM EXPORT (JSON + CSV) FOR ADMIN DATA SAFETY
// =========================================================================

export interface PlatformExportSnapshot {
  exportedAtIso: string;
  exportedByEmail: string;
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
}

function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadAllDataJson(snapshot: PlatformExportSnapshot): void {
  // Strip private ID photo storage paths before creating portable backup file
  const sanitizedUsers = snapshot.users.map((u) => ({
    account: u.account,
    pii: u.pii
      ? {
          ...u.pii,
          idPhotoPath: u.pii.hasIdPhoto ? '[PRIVATE_STORAGE_OBJECT]' : null,
        }
      : undefined,
  }));

  const payload = {
    ...snapshot,
    users: sanitizedUsers,
  };

  const dateTag = getLocalDateStr();
  triggerFileDownload(
    `jimaa-hararge-full-backup-${dateTag}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8'
  );
}

export function downloadAllDataMasterCsv(snapshot: PlatformExportSnapshot): void {
  const dateTag = getLocalDateStr();
  const rows: string[][] = [
    ['JIMAA HARARGE FULL PLATFORM EXPORT', snapshot.exportedAtIso, snapshot.exportedByEmail],
    [],
    ['=== ORDERS (B2B & B2C) ===', 'Order Code', 'Type', 'Channel', 'Product', 'Qty', 'Unit', 'Subtotal (ETB)', 'Delivery Fee', 'Status', 'Payment Status', 'Date'],
    ...snapshot.orders.map((o) => [
      o.id,
      o.orderCode,
      o.orderType,
      String(o.channel),
      o.productName,
      String(o.quantity),
      o.salesUnit,
      o.subtotal !== null ? String(o.subtotal) : 'Gatii gaafadhu',
      o.deliveryFee !== null ? String(o.deliveryFee) : '',
      o.status,
      o.paymentStatus,
      o.orderDate || o.createdAt.slice(0, 10),
    ]),
    [],
    ['=== USERS DIRECTORY (NO ID PHOTOS) ===', 'UID', 'Name', 'Role', 'Approval', 'Account Status', 'Verification', 'Town', 'Created'],
    ...snapshot.users.map((u) => [
      'USER',
      u.account.uid,
      u.account.displayName,
      u.account.role,
      u.account.approvalStatus,
      u.account.accountStatus || 'ACTIVE',
      u.account.verificationStatus || 'UNVERIFIED',
      u.pii?.town || u.pii?.regionOrSubcity || '',
      u.account.createdAt || '',
    ]),
    [],
    ['=== COMMISSIONS ===', 'ID', 'Order Code', 'Category', 'Recipient', 'Role', 'Amount (ETB)', 'Status', 'Date'],
    ...snapshot.commissions.map((c) => [
      'COMM',
      c.id,
      c.orderCode,
      c.commissionType,
      c.recipientName || c.recipientId,
      c.recipientRole,
      String(c.commissionAmount),
      c.status,
      c.orderDate || c.createdAt.slice(0, 10),
    ]),
    [],
    ['=== PAYMENTS ===', 'ID', 'Direction', 'Method', 'Amount (ETB)', 'Status', 'Reference', 'Date'],
    ...snapshot.payments.map((p) => [
      'PAY',
      p.id,
      p.direction,
      p.method,
      String(p.amount),
      p.status,
      p.referenceCode || '',
      p.paymentDate || p.createdAt.slice(0, 10),
    ]),
    [],
    ['=== EXPENSES ===', 'ID', 'Category', 'Description', 'Amount (ETB)', 'Date'],
    ...snapshot.expenses.map((e) => [
      'EXP',
      e.id,
      e.category,
      e.description,
      String(e.amount),
      e.expenseDate,
    ]),
    [],
    ['=== P2P ORDERS & ESCROW ===', 'Order Code', 'Buyer', 'Seller', 'Total (ETB)', 'Order Status', 'Escrow Status', 'Commission (ETB)', 'Net Payout (ETB)'],
    ...snapshot.p2pOrders.map((po) => {
      const esc = snapshot.p2pEscrows.find((e) => e.orderId === po.id);
      return [
        'P2P',
        po.orderCode,
        po.buyerName,
        po.sellerName,
        String(po.totalAmount),
        po.status,
        esc?.escrowStatus || '',
        esc ? String(esc.commissionAmount) : '',
        esc ? String(esc.netPayoutAmount) : '',
      ];
    }),
    [],
    ['=== COIN WALLETS & LEDGER SUMMARY ===', 'UID', 'Balance (Coins)', 'Total Purchased', 'Total Spent', 'Total Refunded'],
    ...snapshot.coinWallets.map((w) => [
      'WALLET',
      w.uid,
      String(w.balance),
      String(w.totalPurchased),
      String(w.totalSpent),
      String(w.totalRefunded),
    ]),
    [],
    ['=== SUBSCRIPTIONS, FEATURED & BANNERS ===', 'Type', 'User / Sponsor', 'Plan / Placement', 'Amount (ETB)', 'Status', 'Period'],
    ...snapshot.subscriptions.map((s) => [
      'SUB',
      s.id,
      s.userName,
      `${s.plan} (${s.billingCycle})`,
      String(s.amountPaidETB),
      s.status,
      `${s.startDate || '-'} -> ${s.expiryDate || '-'}`,
    ]),
    ...snapshot.featuredRequests.map((f) => [
      'FEAT',
      f.id,
      f.supplierName,
      `${f.productName} (${f.placement})`,
      String(f.amountPaidETB),
      f.status,
      `${f.durationDays}d`,
    ]),
    ...snapshot.bannerRevenues.map((b) => [
      'BANNER',
      b.id,
      b.sponsorName,
      b.placement,
      String(b.feeETB),
      'RECORDED',
      `${b.startDate} -> ${b.endDate}`,
    ]),
    [],
    ['=== ADMIN AUDIT LOGS ===', 'Date', 'Category', 'Action', 'Target', 'Summary', 'Admin'],
    ...snapshot.auditLogs.map((a) => [
      'AUDIT',
      a.createdAt,
      a.category,
      a.action,
      `${a.targetCollection}/${a.targetId}`,
      a.summary,
      a.adminEmail,
    ]),
  ];

  const csvString = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  triggerFileDownload(
    `jimaa-hararge-all-data-${dateTag}.csv`,
    csvString,
    'text/csv;charset=utf-8'
  );
}
