import {
  BannerRevenueRecord,
  CommissionRecord,
  CommissionRecordStatus,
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
  RegistrationPaymentProof,
  SubscriptionRecord,
} from '../types';
import { getLocalDateStr, getOrderItems } from './orderHelpers';

export function isOrderCancelled(status: string): boolean {
  return status === 'cancelled';
}

export function isOrderCompleted(status: string): boolean {
  return status === 'completed' || status === 'delivered';
}

export function isCommissionPaidOut(status: CommissionRecordStatus | string): boolean {
  return status === 'PAID_OUT' || status === 'paid';
}

export function normalizeCommissionStatusLabel(
  status: CommissionRecordStatus,
  lang: LanguageCode
): string {
  if (isCommissionPaidOut(status)) {
    return lang === 'om'
      ? 'Kaffalame (PAID_OUT)'
      : lang === 'am'
      ? 'ተከፍሏል (PAID_OUT)'
      : 'PAID_OUT';
  }
  return lang === 'om'
    ? 'Argame (EARNED)'
    : lang === 'am'
    ? 'ተገኝቷል (EARNED)'
    : 'EARNED';
}

export function getDeliveryStatusLabelPhase4(
  status: DeliveryStatusValue | string,
  lang: LanguageCode
): string {
  switch (status) {
    case "Qophaa'e":
    case 'scheduled':
      return lang === 'om'
        ? "Qophaa'e (Ready)"
        : lang === 'am'
        ? "ተዘጋጅቷል (Qophaa'e)"
        : "Qophaa'e (Ready)";
    case 'Konkolaataa irra':
    case 'dispatched':
    case 'in_transit':
      return lang === 'om'
        ? 'Konkolaataa irra (On Way)'
        : lang === 'am'
        ? 'በመኪና ላይ (Konkolaataa irra)'
        : 'Konkolaataa irra (In Transit)';
    case 'Geessame':
    case 'delivered':
      return lang === 'om'
        ? 'Geessame (Delivered)'
        : lang === 'am'
        ? 'ደርሷል (Geessame)'
        : 'Geessame (Delivered)';
    case 'Rakkoo':
    case 'failed':
      return lang === 'om'
        ? 'Rakkoo (Problem)'
        : lang === 'am'
        ? 'ችግር አለ (Rakkoo)'
        : 'Rakkoo (Problem)';
    default:
      return status;
  }
}

export function getDeliveryStatusBadgeClass(status: DeliveryStatusValue | string): string {
  if (status === 'Geessame' || status === 'delivered') return 'bg-[#ecf7ed] text-[#1e582e]';
  if (status === 'Konkolaataa irra' || status === 'in_transit' || status === 'dispatched') {
    return 'bg-[#e0f2fe] text-[#075985]';
  }
  if (status === 'Rakkoo' || status === 'failed') return 'bg-[#fee2e2] text-[#991b1b]';
  return 'bg-[#fef8e6] text-[#9a6f1e]';
}

export function getPaymentMethodLabel(method: PaymentMethodValue | string, lang: LanguageCode): string {
  switch (method) {
    case 'telebirr':
      return 'Telebirr';
    case 'cbe':
    case 'cbe_birr':
      return 'CBE';
    case 'cash':
    case 'cash_on_delivery':
      return lang === 'om' ? 'Maallaqa Harkaa (Cash)' : lang === 'am' ? 'በጥሬ ገንዘብ (Cash)' : 'Cash';
    case 'other':
    case 'bank_transfer':
      return lang === 'om' ? 'Kan Biraa (Other)' : lang === 'am' ? 'ሌላ (Other)' : 'Other';
    default:
      return method;
  }
}

export function getExpenseCategoryLabel(category: ExpenseCategory, lang: LanguageCode): string {
  switch (category) {
    case 'transport':
      return lang === 'om' ? 'Geejjiba (Transport)' : lang === 'am' ? 'ትራንስፖርት' : 'Transport';
    case 'data_phone':
      return lang === 'om' ? 'Daataa / Bilbila' : lang === 'am' ? 'ዳታ / ስልክ' : 'Data / Phone';
    case 'wages':
      return lang === 'om' ? 'Mindaa (Wages)' : lang === 'am' ? 'ደመወዝ (Wages)' : 'Wages';
    case 'other':
    default:
      return lang === 'om' ? 'Kan Biraa (Other)' : lang === 'am' ? 'ሌላ (Other)' : 'Other';
  }
}

export function getOrderTotalWithDelivery(order: MarketplaceOrder): number {
  return Number(order.subtotal ?? 0) + Number(order.deliveryFee ?? 0);
}

export function getOrderInboundPaidAmount(orderId: string, payments: PaymentRecord[]): number {
  return payments
    .filter(
      (p) =>
        p.orderId === orderId &&
        p.direction === 'inbound' &&
        (p.status === 'verified' || p.status === 'settled')
    )
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
}

function parseYmdUtcMs(ymd: string): number {
  const clean = ymd.slice(0, 10);
  const parts = clean.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return NaN;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

export function addDaysToYmd(ymd: string, days: number): string {
  const ms = parseYmdUtcMs(ymd);
  if (Number.isNaN(ms)) return getLocalDateStr();
  const dt = new Date(ms + days * 86400000);
  return dt.toISOString().slice(0, 10);
}

export function computeOrderDueDate(order: MarketplaceOrder): string {
  if (order.paymentDueDate && order.paymentDueDate.length >= 10) {
    return order.paymentDueDate.slice(0, 10);
  }
  const baseDate = (order.orderDate || order.createdAt || getLocalDateStr()).slice(0, 10);
  if (order.isCredit) {
    return addDaysToYmd(baseDate, 1);
  }
  return baseDate;
}

export function computeDaysOverdue(
  order: MarketplaceOrder,
  balanceDue: number,
  todayStr: string = getLocalDateStr()
): number {
  if (isOrderCancelled(order.status) || balanceDue <= 0) return 0;
  const dueStr = computeOrderDueDate(order);
  const todayMs = parseYmdUtcMs(todayStr);
  const dueMs = parseYmdUtcMs(dueStr);
  if (Number.isNaN(todayMs) || Number.isNaN(dueMs)) return 0;
  return Math.max(0, Math.floor((todayMs - dueMs) / 86400000));
}

export interface CustomerOrderBalanceItem {
  orderId: string;
  orderCode: string;
  orderDate: string;
  dueDate: string;
  isCredit: boolean;
  totalBilled: number;
  paidAmount: number;
  balanceDue: number;
  daysOverdue: number;
}

export interface CustomerBalanceSummary {
  customerKey: string;
  customerId: string;
  customerName: string;
  totalBilled: number;
  totalPaid: number;
  balanceDue: number;
  maxDaysOverdue: number;
  hasCreditOrder: boolean;
  unpaidOrders: CustomerOrderBalanceItem[];
}

export function computeCustomerBalances(
  orders: MarketplaceOrder[],
  payments: PaymentRecord[],
  todayStr: string = getLocalDateStr()
): CustomerBalanceSummary[] {
  const map = new Map<string, CustomerBalanceSummary>();

  for (const order of orders) {
    if (isOrderCancelled(order.status)) continue;
    const totalBilled = getOrderTotalWithDelivery(order);
    if (totalBilled <= 0) continue;

    const paidFromRecords = getOrderInboundPaidAmount(order.id, payments);
    const paidAmount = Math.max(paidFromRecords, Number(order.paidAmount ?? 0));
    const balanceDue = Math.max(0, Number((totalBilled - paidAmount).toFixed(2)));
    if (balanceDue <= 0 && !order.isCredit) continue;
    if (balanceDue <= 0) continue;

    const dueDate = computeOrderDueDate(order);
    const daysOverdue = computeDaysOverdue(order, balanceDue, todayStr);
    const key = order.customerId || order.customerName.toLowerCase();

    const item: CustomerOrderBalanceItem = {
      orderId: order.id,
      orderCode: order.orderCode,
      orderDate: (order.orderDate || order.createdAt).slice(0, 10),
      dueDate,
      isCredit: Boolean(order.isCredit),
      totalBilled,
      paidAmount,
      balanceDue,
      daysOverdue,
    };

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        customerKey: key,
        customerId: order.customerId,
        customerName: order.customerName,
        totalBilled,
        totalPaid: paidAmount,
        balanceDue,
        maxDaysOverdue: daysOverdue,
        hasCreditOrder: Boolean(order.isCredit),
        unpaidOrders: [item],
      });
    } else {
      existing.totalBilled += totalBilled;
      existing.totalPaid += paidAmount;
      existing.balanceDue = Number((existing.balanceDue + balanceDue).toFixed(2));
      existing.maxDaysOverdue = Math.max(existing.maxDaysOverdue, daysOverdue);
      existing.hasCreditOrder = existing.hasCreditOrder || Boolean(order.isCredit);
      existing.unpaidOrders.push(item);
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.maxDaysOverdue - a.maxDaysOverdue || b.balanceDue - a.balanceDue
  );
}

export interface SupplierBalanceSummary {
  supplierId: string;
  supplierName: string;
  completedOrdersCount: number;
  fulfilledSalesETB: number;
  platformCommissionETB: number;
  netPayableETB: number;
  paidOutETB: number;
  balanceOwedETB: number;
}

export function computeSupplierBalances(
  orders: MarketplaceOrder[],
  commissions: CommissionRecord[],
  payments: PaymentRecord[],
  users: DirectoryUserRecord[]
): SupplierBalanceSummary[] {
  const map = new Map<string, SupplierBalanceSummary>();

  const ensureEntry = (id: string, name: string): SupplierBalanceSummary => {
    const existing = map.get(id);
    if (existing) return existing;
    const created: SupplierBalanceSummary = {
      supplierId: id,
      supplierName: name || 'Supplier',
      completedOrdersCount: 0,
      fulfilledSalesETB: 0,
      platformCommissionETB: 0,
      netPayableETB: 0,
      paidOutETB: 0,
      balanceOwedETB: 0,
    };
    map.set(id, created);
    return created;
  };

  users
    .filter((u) => u.account.role === 'supplier')
    .forEach((u) => {
      ensureEntry(u.account.uid, u.pii?.businessName || u.account.displayName);
    });

  for (const order of orders) {
    if (isOrderCancelled(order.status)) continue;
    if (!isOrderCompleted(order.status)) continue;
    if (!order.assignedSupplierId) continue;

    const entry = ensureEntry(
      order.assignedSupplierId,
      order.assignedSupplierName || 'Supplier'
    );
    entry.completedOrdersCount += 1;
    entry.fulfilledSalesETB += Number(order.subtotal ?? 0);
  }

  for (const comm of commissions) {
    if (comm.commissionType !== 'supplier_commission') continue;
    if (!comm.recipientId || comm.recipientId === 'platform') continue;
    const entry = ensureEntry(comm.recipientId, comm.recipientName || 'Supplier');
    entry.platformCommissionETB += Number(comm.commissionAmount || 0);
  }

  for (const pay of payments) {
    if (pay.direction !== 'supplier_payout') continue;
    if (pay.status !== 'verified' && pay.status !== 'settled') continue;
    const supId = pay.supplierId || pay.payerId;
    if (!supId) continue;
    const entry = ensureEntry(supId, pay.payerName || 'Supplier');
    entry.paidOutETB += Number(pay.amount || 0);
  }

  return Array.from(map.values())
    .map((row) => {
      const netPayableETB = Math.max(0, Number((row.fulfilledSalesETB - row.platformCommissionETB).toFixed(2)));
      const balanceOwedETB = Number((netPayableETB - row.paidOutETB).toFixed(2));
      return {
        ...row,
        netPayableETB,
        balanceOwedETB,
      };
    })
    .filter(
      (r) =>
        r.completedOrdersCount > 0 ||
        r.fulfilledSalesETB > 0 ||
        r.paidOutETB > 0 ||
        r.balanceOwedETB !== 0
    )
    .sort((a, b) => b.balanceOwedETB - a.balanceOwedETB || b.fulfilledSalesETB - a.fulfilledSalesETB);
}

export type ReportPeriodMode = 'day' | 'month' | 'all';

export interface ProductReportRow {
  productId: string;
  productName: string;
  salesUnit: string;
  quantity: number;
  salesETB: number;
  supplierCommETB: number;
  b2bCommETB: number;
  agentCommETB: number;
}

export interface AgentReportRow {
  agentId: string;
  agentName: string;
  ordersCount: number;
  salesETB: number;
  earnedETB: number;
  paidOutETB: number;
  balanceOwedETB: number;
}

export interface FinancialReportSummary {
  periodLabel: string;
  ordersCount: number;
  totalSalesETB: number;
  b2bSalesETB: number;
  b2cSalesETB: number;
  collectedInboundETB: number;
  commissionsEarnedETB: number;
  supplierCommissionsETB: number;
  b2bCommissionsETB: number;
  agentCommissionsETB: number;
  commissionsPaidOutETB: number;
  deliveryFeesIncomeETB: number;
  registrationFeesIncomeETB: number;
  expensesTotalETB: number;
  expensesByCategory: Record<ExpenseCategory, number>;
  supplierPayoutsMadeETB: number;
  netIncomeETB: number;
  productBreakdown: ProductReportRow[];
  supplierBreakdown: SupplierBalanceSummary[];
  agentBreakdown: AgentReportRow[];
  customerBalances: CustomerBalanceSummary[];
  supplierBalances: SupplierBalanceSummary[];
  filteredExpenses: ExpenseRecord[];
}

export function matchesReportPeriod(
  dateStr: string | undefined | null,
  mode: ReportPeriodMode,
  selectedDate: string,
  selectedMonth: string
): boolean {
  if (mode === 'all') return true;
  if (!dateStr) return false;
  const clean = dateStr.slice(0, 10);
  if (mode === 'day') return clean === selectedDate;
  if (mode === 'month') return clean.slice(0, 7) === selectedMonth;
  return true;
}

export function computeFinancialReport(params: {
  periodMode: ReportPeriodMode;
  selectedDate: string;
  selectedMonth: string;
  orders: MarketplaceOrder[];
  commissions: CommissionRecord[];
  deliveries: DeliveryRecord[];
  payments: PaymentRecord[];
  expenses: ExpenseRecord[];
  registrationProofs: RegistrationPaymentProof[];
  users: DirectoryUserRecord[];
}): FinancialReportSummary {
  const {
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
  } = params;

  const periodLabel =
    periodMode === 'day' ? selectedDate : periodMode === 'month' ? selectedMonth : 'All Time';

  const activeOrders = orders.filter(
    (o) =>
      !isOrderCancelled(o.status) &&
      matchesReportPeriod(o.orderDate || o.createdAt, periodMode, selectedDate, selectedMonth)
  );
  const activeOrderIds = new Set(activeOrders.map((o) => o.id));
  const cancelledOrderIds = new Set(orders.filter((o) => isOrderCancelled(o.status)).map((o) => o.id));

  let totalSalesETB = 0;
  let b2bSalesETB = 0;
  let b2cSalesETB = 0;
  for (const o of activeOrders) {
    const sub = Number(o.subtotal ?? 0);
    totalSalesETB += sub;
    if (o.orderType === 'b2b') b2bSalesETB += sub;
    else b2cSalesETB += sub;
  }

  // Delivery fees income: prefer delivery record fee per order to avoid double counting, fallback to order.deliveryFee
  const deliveryByOrder = new Map<string, DeliveryRecord>();
  deliveries.forEach((d) => {
    deliveryByOrder.set(d.orderId, d);
  });

  let deliveryFeesIncomeETB = 0;
  const countedDeliveryOrderIds = new Set<string>();
  for (const d of deliveries) {
    if (cancelledOrderIds.has(d.orderId)) continue;
    const dDate = d.deliveryDate || d.createdAt;
    if (!matchesReportPeriod(dDate, periodMode, selectedDate, selectedMonth)) continue;
    deliveryFeesIncomeETB += Number(d.deliveryFee || 0);
    countedDeliveryOrderIds.add(d.orderId);
  }
  for (const o of activeOrders) {
    if (!countedDeliveryOrderIds.has(o.id) && o.deliveryFee && o.deliveryFee > 0) {
      deliveryFeesIncomeETB += Number(o.deliveryFee || 0);
    }
  }

  // Commissions in period (exclude cancelled orders)
  const periodCommissions = commissions.filter((c) => {
    if (cancelledOrderIds.has(c.orderId)) return false;
    const cDate = c.orderDate || c.createdAt;
    return matchesReportPeriod(cDate, periodMode, selectedDate, selectedMonth);
  });

  let supplierCommissionsETB = 0;
  let b2bCommissionsETB = 0;
  let agentCommissionsETB = 0;
  let commissionsPaidOutETB = 0;

  for (const c of periodCommissions) {
    const amt = Number(c.commissionAmount || 0);
    if (c.commissionType === 'supplier_commission') supplierCommissionsETB += amt;
    else if (c.commissionType === 'b2b_transaction') b2bCommissionsETB += amt;
    else if (c.commissionType === 'agent_referral') agentCommissionsETB += amt;

    if (isCommissionPaidOut(c.status)) {
      commissionsPaidOutETB += amt;
    }
  }

  const commissionsEarnedETB =
    supplierCommissionsETB + b2bCommissionsETB + agentCommissionsETB;

  // Payments in period
  const periodPayments = payments.filter((p) => {
    if (p.status !== 'verified' && p.status !== 'settled') return false;
    const pDate = p.paymentDate || p.createdAt;
    return matchesReportPeriod(pDate, periodMode, selectedDate, selectedMonth);
  });

  const collectedInboundETB = periodPayments
    .filter((p) => p.direction === 'inbound')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const supplierPayoutsMadeETB = periodPayments
    .filter((p) => p.direction === 'supplier_payout')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  // Registration Fees income (from APPROVED registration_proofs)
  const registrationFeesIncomeETB = registrationProofs
    .filter((pr) => {
      if (pr.status !== 'APPROVED') return false;
      const prDate = (pr.reviewedAt || pr.paymentDateTime || pr.createdAt || '').slice(0, 10);
      return matchesReportPeriod(prDate, periodMode, selectedDate, selectedMonth);
    })
    .reduce((sum, pr) => sum + Number(pr.amountPaidETB || 0), 0);

  // Expenses in period
  const filteredExpenses = expenses.filter((exp) =>
    matchesReportPeriod(exp.expenseDate || exp.createdAt, periodMode, selectedDate, selectedMonth)
  );
  const expensesByCategory: Record<ExpenseCategory, number> = {
    transport: 0,
    data_phone: 0,
    wages: 0,
    other: 0,
  };
  let expensesTotalETB = 0;
  for (const exp of filteredExpenses) {
    const amt = Number(exp.amount || 0);
    expensesTotalETB += amt;
    if (exp.category in expensesByCategory) {
      expensesByCategory[exp.category] += amt;
    } else {
      expensesByCategory.other += amt;
    }
  }

  // Net Income = Platform Commission Income (Supplier + B2B) + Delivery Fees + Registration Fees - Agent Referral Commissions - Expenses
  const netIncomeETB = Number(
    (
      supplierCommissionsETB +
      b2bCommissionsETB +
      deliveryFeesIncomeETB +
      registrationFeesIncomeETB -
      agentCommissionsETB -
      expensesTotalETB
    ).toFixed(2)
  );

  // Breakdown by Product
  const prodMap = new Map<string, ProductReportRow>();
  for (const o of activeOrders) {
    const items = getOrderItems(o);
    for (const it of items) {
      const key = it.productId || it.productName;
      const existing = prodMap.get(key);
      const itemSales = Number(it.subtotal ?? 0);
      if (!existing) {
        prodMap.set(key, {
          productId: it.productId,
          productName: it.productName,
          salesUnit: it.salesUnit,
          quantity: Number(it.quantity || 0),
          salesETB: itemSales,
          supplierCommETB: 0,
          b2bCommETB: 0,
          agentCommETB: 0,
        });
      } else {
        existing.quantity += Number(it.quantity || 0);
        existing.salesETB += itemSales;
      }
    }
  }
  for (const c of periodCommissions) {
    const key = c.productId || c.productName;
    if (!key) continue;
    const existing = prodMap.get(key);
    if (existing) {
      if (c.commissionType === 'supplier_commission') existing.supplierCommETB += c.commissionAmount;
      if (c.commissionType === 'b2b_transaction') existing.b2bCommETB += c.commissionAmount;
      if (c.commissionType === 'agent_referral') existing.agentCommETB += c.commissionAmount;
    }
  }
  const productBreakdown = Array.from(prodMap.values()).sort((a, b) => b.salesETB - a.salesETB);

  // Breakdown by Supplier (for period) + All-time Outstanding Supplier Balances
  const supplierBreakdown = computeSupplierBalances(
    activeOrders,
    periodCommissions,
    periodPayments,
    users
  );
  const supplierBalances = computeSupplierBalances(orders, commissions, payments, users);

  // Breakdown by Agent
  const agentMap = new Map<string, AgentReportRow>();
  users
    .filter((u) => u.account.role === 'agent')
    .forEach((u) => {
      agentMap.set(u.account.uid, {
        agentId: u.account.uid,
        agentName: u.account.referralCode
          ? `${u.account.displayName} (${u.account.referralCode})`
          : u.account.displayName,
        ordersCount: 0,
        salesETB: 0,
        earnedETB: 0,
        paidOutETB: 0,
        balanceOwedETB: 0,
      });
    });

  for (const o of activeOrders) {
    if (!o.agentId) continue;
    const row = agentMap.get(o.agentId) || {
      agentId: o.agentId,
      agentName: o.referralCode || `Agent ${o.agentId.slice(0, 6)}`,
      ordersCount: 0,
      salesETB: 0,
      earnedETB: 0,
      paidOutETB: 0,
      balanceOwedETB: 0,
    };
    row.ordersCount += 1;
    row.salesETB += Number(o.subtotal ?? 0);
    agentMap.set(o.agentId, row);
  }

  for (const c of periodCommissions) {
    if (c.commissionType !== 'agent_referral') continue;
    if (!c.recipientId) continue;
    const row = agentMap.get(c.recipientId) || {
      agentId: c.recipientId,
      agentName: c.recipientName || 'Agent',
      ordersCount: 0,
      salesETB: 0,
      earnedETB: 0,
      paidOutETB: 0,
      balanceOwedETB: 0,
    };
    row.earnedETB += Number(c.commissionAmount || 0);
    if (isCommissionPaidOut(c.status)) {
      row.paidOutETB += Number(c.commissionAmount || 0);
    }
    agentMap.set(c.recipientId, row);
  }

  const agentBreakdown = Array.from(agentMap.values())
    .map((r) => ({
      ...r,
      balanceOwedETB: Number((r.earnedETB - r.paidOutETB).toFixed(2)),
    }))
    .filter((r) => r.ordersCount > 0 || r.earnedETB > 0 || r.paidOutETB > 0)
    .sort((a, b) => b.salesETB - a.salesETB);

  // All-time Customer Outstanding Balances (including Credit / Overdue)
  const customerBalances = computeCustomerBalances(orders, payments);

  void activeOrderIds;

  return {
    periodLabel,
    ordersCount: activeOrders.length,
    totalSalesETB,
    b2bSalesETB,
    b2cSalesETB,
    collectedInboundETB,
    commissionsEarnedETB,
    supplierCommissionsETB,
    b2bCommissionsETB,
    agentCommissionsETB,
    commissionsPaidOutETB,
    deliveryFeesIncomeETB,
    registrationFeesIncomeETB,
    expensesTotalETB,
    expensesByCategory,
    supplierPayoutsMadeETB,
    netIncomeETB,
    productBreakdown,
    supplierBreakdown,
    agentBreakdown,
    customerBalances,
    supplierBalances,
    filteredExpenses,
  };
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildFinancialReportCsv(report: FinancialReportSummary): string {
  const rows: string[][] = [
    ['Jimaa Hararge Financial Report', report.periodLabel],
    [],
    ['SUMMARY', 'Amount (ETB)'],
    ['Active Orders Count', String(report.ordersCount)],
    ['Total Sales (B2B + B2C)', String(report.totalSalesETB)],
    ['B2B Wholesale Sales', String(report.b2bSalesETB)],
    ['B2C Retail Sales', String(report.b2cSalesETB)],
    ['Collected Inbound Customer Payments', String(report.collectedInboundETB)],
    ['Commissions Earned (Supplier + B2B + Agent)', String(report.commissionsEarnedETB)],
    ['Supplier Commissions', String(report.supplierCommissionsETB)],
    ['B2B Commissions', String(report.b2bCommissionsETB)],
    ['Agent Referral Commissions', String(report.agentCommissionsETB)],
    ['Commissions Paid Out', String(report.commissionsPaidOutETB)],
    ['Delivery Fees Income', String(report.deliveryFeesIncomeETB)],
    ['Registration Fees Income', String(report.registrationFeesIncomeETB)],
    ['Total Expenses', String(report.expensesTotalETB)],
    ['Net Income', String(report.netIncomeETB)],
    [],
    ['BREAKDOWN BY PRODUCT', 'Unit', 'Qty', 'Sales (ETB)', 'Supplier Comm', 'B2B Comm', 'Agent Comm'],
    ...report.productBreakdown.map((p) => [
      p.productName,
      p.salesUnit,
      String(p.quantity),
      String(p.salesETB),
      String(p.supplierCommETB),
      String(p.b2bCommETB),
      String(p.agentCommETB),
    ]),
    [],
    ['BREAKDOWN BY SUPPLIER (PERIOD)', 'Completed Orders', 'Fulfilled Sales', 'Platform Comm', 'Paid Out', 'Net Balance'],
    ...report.supplierBreakdown.map((s) => [
      s.supplierName,
      String(s.completedOrdersCount),
      String(s.fulfilledSalesETB),
      String(s.platformCommissionETB),
      String(s.paidOutETB),
      String(s.balanceOwedETB),
    ]),
    [],
    ['BREAKDOWN BY AGENT (PERIOD)', 'Orders', 'Sales (ETB)', 'Commission Earned', 'Paid Out', 'Balance Owed'],
    ...report.agentBreakdown.map((a) => [
      a.agentName,
      String(a.ordersCount),
      String(a.salesETB),
      String(a.earnedETB),
      String(a.paidOutETB),
      String(a.balanceOwedETB),
    ]),
    [],
    ['OUTSTANDING CUSTOMER BALANCES (ALL TIME)', 'Billed (ETB)', 'Paid (ETB)', 'Balance Due (ETB)', 'Max Days Overdue'],
    ...report.customerBalances.map((c) => [
      c.customerName,
      String(c.totalBilled),
      String(c.totalPaid),
      String(c.balanceDue),
      String(c.maxDaysOverdue),
    ]),
    [],
    ['OUTSTANDING SUPPLIER BALANCES (ALL TIME)', 'Fulfilled (ETB)', 'Platform Comm (ETB)', 'Paid Out (ETB)', 'Balance Owed (ETB)'],
    ...report.supplierBalances.map((s) => [
      s.supplierName,
      String(s.fulfilledSalesETB),
      String(s.platformCommissionETB),
      String(s.paidOutETB),
      String(s.balanceOwedETB),
    ]),
    [],
    ['EXPENSES IN PERIOD', 'Category', 'Description', 'Amount (ETB)', 'Date'],
    ...report.filteredExpenses.map((e) => [
      e.id,
      e.category,
      e.description,
      String(e.amount),
      e.expenseDate,
    ]),
  ];

  return rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
}

export interface MonetizationFinanceSummary {
  activeSubscribersCount: number;
  newThisMonthCount: number;
  expiredThisMonthCount: number;
  mrrETB: number;
  subscriptionCashInPeriodETB: number;
  featuredIncomeInPeriodETB: number;
  bannerIncomeInPeriodETB: number;
  expiringSoonList: (SubscriptionRecord & { daysLeft: number })[];
}

export function computeMonetizationFinanceSummary(params: {
  subscriptions: SubscriptionRecord[];
  featuredRequests: FeaturedListingRequest[];
  bannerRevenues: BannerRevenueRecord[];
  periodMode: ReportPeriodMode;
  selectedDate: string;
  selectedMonth: string;
}): MonetizationFinanceSummary {
  const {
    subscriptions,
    featuredRequests,
    bannerRevenues,
    periodMode,
    selectedDate,
    selectedMonth,
  } = params;
  const nowMs = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  const targetMonth = selectedMonth || selectedDate.slice(0, 7);

  const activeSubs = subscriptions.filter(
    (s) => s.status === 'ACTIVE' && (s.expiryAtMs ?? 0) > nowMs
  );

  const mrrETB = Number(
    activeSubs
      .reduce((sum, s) => {
        const monthlyEq =
          s.billingCycle === 'YEARLY'
            ? Number(s.amountPaidETB || 0) / 12
            : Number(s.amountPaidETB || 0);
        return sum + monthlyEq;
      }, 0)
      .toFixed(2)
  );

  const newThisMonthCount = subscriptions.filter(
    (s) =>
      (s.status === 'ACTIVE' || s.status === 'EXPIRED') &&
      (s.startDate || s.dateKey || s.createdAt.slice(0, 10)).slice(0, 7) === targetMonth
  ).length;

  const expiredThisMonthCount = subscriptions.filter(
    (s) =>
      s.status === 'EXPIRED' &&
      (s.expiryDate || s.dateKey || s.updatedAt.slice(0, 10)).slice(0, 7) === targetMonth
  ).length;

  const subscriptionCashInPeriodETB = subscriptions
    .filter((s) => {
      if (s.status !== 'ACTIVE' && s.status !== 'EXPIRED') return false;
      const dStr = s.startDate || s.dateKey || s.createdAt.slice(0, 10);
      return matchesReportPeriod(dStr, periodMode, selectedDate, selectedMonth);
    })
    .reduce((sum, s) => sum + Number(s.amountPaidETB || 0), 0);

  const featuredIncomeInPeriodETB = featuredRequests
    .filter((f) => {
      if (f.status !== 'APPROVED') return false;
      const dStr = (f.reviewedAt || f.dateKey || f.createdAt).slice(0, 10);
      return matchesReportPeriod(dStr, periodMode, selectedDate, selectedMonth);
    })
    .reduce((sum, f) => sum + Number(f.amountPaidETB || 0), 0);

  const bannerIncomeInPeriodETB = bannerRevenues
    .filter((b) => {
      const dStr = b.dateKey || b.startDate;
      return matchesReportPeriod(dStr, periodMode, selectedDate, selectedMonth);
    })
    .reduce((sum, b) => sum + Number(b.feeETB || 0), 0);

  const expiringSoonList = activeSubs
    .filter(
      (s) =>
        typeof s.expiryAtMs === 'number' &&
        s.expiryAtMs > nowMs &&
        s.expiryAtMs - nowMs <= 7 * oneDayMs
    )
    .map((s) => ({
      ...s,
      daysLeft: Math.max(0, Math.ceil(((s.expiryAtMs ?? nowMs) - nowMs) / oneDayMs)),
    }))
    .sort((a, b) => (a.expiryAtMs ?? 0) - (b.expiryAtMs ?? 0));

  return {
    activeSubscribersCount: activeSubs.length,
    newThisMonthCount,
    expiredThisMonthCount,
    mrrETB,
    subscriptionCashInPeriodETB,
    featuredIncomeInPeriodETB,
    bannerIncomeInPeriodETB,
    expiringSoonList,
  };
}

