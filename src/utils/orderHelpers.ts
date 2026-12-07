import { BUSINESS_CONFIG } from '../data/initialData';
import {
  LanguageCode,
  MarketplaceOrder,
  MarketplaceOrderItem,
  OrderChannel,
  OrderStatus,
  PreferredTime,
  SalesUnit,
} from '../types';

export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOrderStatusLabel(status: OrderStatus, lang: LanguageCode): string {
  switch (status) {
    case 'PRICE_REQUEST':
      return lang === 'om'
        ? 'Gatii gaafadhu (PRICE_REQUEST)'
        : lang === 'am'
        ? 'ዋጋ ይጠይቁ (PRICE_REQUEST)'
        : 'Gatii gaafadhu (PRICE_REQUEST)';
    case 'pending':
      return lang === 'om'
        ? 'Eegaa'
        : lang === 'am'
        ? 'በመጠባበቅ ላይ (Eegaa)'
        : 'Eegaa (Pending)';
    case 'confirmed':
      return lang === 'om'
        ? "Mirkanaa'e"
        : lang === 'am'
        ? "ተረጋግጧል (Mirkanaa'e)"
        : "Mirkanaa'e (Confirmed)";
    case 'in_delivery':
    case 'in_fulfillment':
      return lang === 'om'
        ? 'Geejjibame'
        : lang === 'am'
        ? 'በመጓጓዝ ላይ (Geejjibame)'
        : 'Geejjibame (In Delivery)';
    case 'completed':
    case 'delivered':
      return lang === 'om'
        ? 'Xumurame'
        : lang === 'am'
        ? 'ተጠናቅቋል (Xumurame)'
        : 'Xumurame (Completed)';
    case 'cancelled':
      return lang === 'om'
        ? 'Haqame'
        : lang === 'am'
        ? 'ተሰርዟል (Haqame)'
        : 'Haqame (Cancelled)';
    case 'quoted':
      return lang === 'om' ? 'Gatiin Dhiyaate' : lang === 'am' ? 'ዋጋ ቀርቧል' : 'Quoted';
    default:
      return status;
  }
}

export function getOrderStatusBadgeClass(status: OrderStatus): string {
  switch (status) {
    case 'completed':
    case 'delivered':
    case 'confirmed':
      return 'bg-[#ecf7ed] text-[#1e582e]';
    case 'cancelled':
      return 'bg-[#fee2e2] text-[#991b1b]';
    case 'in_delivery':
    case 'in_fulfillment':
      return 'bg-[#e0f2fe] text-[#075985]';
    case 'PRICE_REQUEST':
      return 'bg-[#fef3c7] text-[#b45309]';
    default:
      return 'bg-[#f4f1ea] text-[#7c5812]';
  }
}

export function getPreferredTimeLabel(
  time: PreferredTime | undefined,
  lang: LanguageCode
): string {
  if (time === 'evening') {
    return lang === 'om' ? 'Galgala' : lang === 'am' ? 'ማታ (Evening)' : 'Evening';
  }
  return lang === 'om' ? 'Ganama' : lang === 'am' ? 'ጠዋት (Morning)' : 'Morning';
}

export function normalizeOrderChannel(channel: OrderChannel): 'WEBSITE' | 'WHATSAPP' | 'WHATSAPP_MANUAL' {
  if (channel === 'WHATSAPP_MANUAL') return 'WHATSAPP_MANUAL';
  if (channel === 'WHATSAPP' || channel === 'whatsapp') return 'WHATSAPP';
  return 'WEBSITE';
}

export function getOrderItems(order: MarketplaceOrder): MarketplaceOrderItem[] {
  if (order.items && order.items.length > 0) {
    return order.items;
  }
  return [
    {
      productId: order.productId,
      productCode: order.productCode,
      productName: order.productName,
      salesUnit: order.salesUnit,
      quantity: order.quantity,
      unitPrice: order.unitPrice,
      subtotal: order.subtotal,
    },
  ];
}

export function buildWhatsAppOrderMessage(params: {
  orderCode: string;
  orderType: 'b2b' | 'b2c';
  items: MarketplaceOrderItem[];
  subcity: string;
  specificAddress?: string;
  preferredTime?: PreferredTime;
  customerName: string;
  customerPhone?: string;
  referralCode?: string | null;
  notes?: string;
  lang: LanguageCode;
}): string {
  const {
    orderCode,
    orderType,
    items,
    subcity,
    specificAddress,
    preferredTime = 'morning',
    customerName,
    customerPhone,
    referralCode,
    notes,
    lang,
  } = params;

  const lines = items
    .map((it) => {
      const unitStr = it.salesUnit === 'kg' ? 'kg' : 'firii';
      const priceStr =
        it.unitPrice !== null && it.subtotal !== null
          ? `${it.unitPrice.toLocaleString('en-ET')} ETB/${unitStr} (${it.subtotal.toLocaleString('en-ET')} ETB)`
          : 'Gatii gaafadhu';
      return `• ${it.productName}: ${it.quantity} ${unitStr} — ${priceStr}`;
    })
    .join('\n');

  const timeText = getPreferredTimeLabel(preferredTime, lang);
  const typeLabel = orderType === 'b2b' ? 'B2B Wholesale' : 'B2C Retail';

  if (lang === 'om') {
    return `Akkam Jimaa Hararge,\n\nAjaja ${typeLabel} (#${orderCode}):\n${lines}\n\n• Bakka Geejjibaa: ${subcity}${specificAddress ? ` (${specificAddress})` : ''}\n• Yeroo Filatame: ${timeText}\n• Maamila: ${customerName}${customerPhone ? ` (${customerPhone})` : ''}${referralCode ? `\n• Koodii Agent: ${referralCode}` : ''}${notes ? `\n• Yaada: ${notes}` : ''}\n\nMaaloo naaf mirkaneessaa.`;
  }
  if (lang === 'am') {
    return `ሰላም Jimaa Hararge፣\n\nየ${typeLabel} ትዕዛዝ (#${orderCode}):\n${lines}\n\n• መላኪያ አካባቢ: ${subcity}${specificAddress ? ` (${specificAddress})` : ''}\n• ተመራጭ ሰዓት: ${timeText}\n• ደንበኛ: ${customerName}${customerPhone ? ` (${customerPhone})` : ''}${referralCode ? `\n• የወኪል ኮድ: ${referralCode}` : ''}${notes ? `\n• ማስታወሻ: ${notes}` : ''}\n\nእባክዎ ትዕዛዙን ያረጋግጡልኝ።`;
  }
  return `Hello Jimaa Hararge,\n\n${typeLabel} Order (#${orderCode}):\n${lines}\n\n• Delivery Area: ${subcity}${specificAddress ? ` (${specificAddress})` : ''}\n• Preferred Time: ${timeText}\n• Customer: ${customerName}${customerPhone ? ` (${customerPhone})` : ''}${referralCode ? `\n• Agent Code: ${referralCode}` : ''}${notes ? `\n• Notes: ${notes}` : ''}\n\nPlease confirm fulfillment.`;
}

export function openWhatsAppBusinessOrder(messageText: string): void {
  const waNumber = BUSINESS_CONFIG.whatsappOrderBusinessWaMe || '251706615768';
  const url = `https://wa.me/${waNumber}?text=${encodeURIComponent(messageText)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

export interface AgentCustomerTotalEntry {
  customerId: string;
  customerName: string;
  orderCode: string;
  quantity: number;
  salesUnit: SalesUnit;
  channel: string;
}

export interface AgentProductTotalRow {
  key: string;
  agentId: string;
  agentName: string;
  productId: string;
  productName: string;
  salesUnit: SalesUnit;
  quantities: number[];
  totalQuantity: number;
  formulaText: string;
  customers: AgentCustomerTotalEntry[];
}

export function computeAgentTotalsForDate(
  orders: MarketplaceOrder[],
  selectedDate: string,
  agentNameMap: Record<string, string> = {}
): AgentProductTotalRow[] {
  const grouped = new Map<string, AgentProductTotalRow>();

  for (const order of orders) {
    if (!order.agentId) continue;
    if (order.status === 'cancelled') continue;

    const orderDate = order.orderDate || order.createdAt.slice(0, 10);
    if (selectedDate && orderDate !== selectedDate) continue;

    const agentId = order.agentId;
    const agentName =
      agentNameMap[agentId] ||
      (order.referralCode ? `Agent (${order.referralCode})` : `Agent ${agentId.slice(0, 6)}`);

    const items = getOrderItems(order);
    for (const item of items) {
      const key = `${agentId}::${item.productId || item.productName}`;
      const existing = grouped.get(key);
      const entry: AgentCustomerTotalEntry = {
        customerId: order.customerId,
        customerName: order.customerName,
        orderCode: order.orderCode,
        quantity: item.quantity,
        salesUnit: item.salesUnit,
        channel: normalizeOrderChannel(order.channel),
      };

      if (!existing) {
        grouped.set(key, {
          key,
          agentId,
          agentName,
          productId: item.productId,
          productName: item.productName,
          salesUnit: item.salesUnit,
          quantities: [item.quantity],
          totalQuantity: item.quantity,
          formulaText: '',
          customers: [entry],
        });
      } else {
        existing.quantities.push(item.quantity);
        existing.totalQuantity += item.quantity;
        existing.customers.push(entry);
      }
    }
  }

  return Array.from(grouped.values())
    .map((row) => {
      const unitUpper = row.salesUnit === 'kg' ? 'KG' : 'FIRII';
      const expr =
        row.quantities.length > 1
          ? `${row.quantities.join('+')} = ${row.totalQuantity} ${unitUpper}`
          : `${row.totalQuantity} ${unitUpper}`;
      return {
        ...row,
        formulaText: expr,
      };
    })
    .sort((a, b) => a.agentName.localeCompare(b.agentName) || a.productName.localeCompare(b.productName));
}
