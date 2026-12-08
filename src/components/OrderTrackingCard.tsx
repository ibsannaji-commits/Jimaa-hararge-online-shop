import React from 'react';
import { LanguageCode, MarketplaceOrder } from '../types';
import { translations } from '../utils/translations';
import { getOrderItems } from '../utils/orderHelpers';
import { Check, CheckCircle2, Clock, Package, Truck, XCircle } from 'lucide-react';

interface OrderTrackingCardProps {
  order: MarketplaceOrder;
  lang: LanguageCode;
  compact?: boolean;
}

export const OrderTrackingCard: React.FC<OrderTrackingCardProps> = ({
  order,
  lang,
  compact = false,
}) => {
  const t = translations[lang];
  const items = getOrderItems(order);

  const isCancelled = order.status === 'cancelled';

  const currentStage = (() => {
    switch (order.status) {
      case 'completed':
      case 'delivered':
        return 4;
      case 'in_delivery':
      case 'in_fulfillment':
        return 3;
      case 'confirmed':
      case 'quoted':
        return 2;
      case 'pending':
      case 'PRICE_REQUEST':
      default:
        return 1;
    }
  })();

  const steps = [
    { key: 'placed', step: 1, label: t.trackPlaced, Icon: Clock },
    { key: 'confirmed', step: 2, label: t.trackConfirmed, Icon: CheckCircle2 },
    { key: 'transit', step: 3, label: t.trackInTransit, Icon: Truck },
    { key: 'delivered', step: 4, label: t.trackDelivered, Icon: Package },
  ];

  return (
    <div
      className={`bg-white rounded-2xl border border-[#DFD9CA] ${
        compact ? 'p-3.5 space-y-3' : 'p-4 sm:p-5 space-y-4'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono-numbers font-bold text-[#006B3F]">{order.orderCode}</span>
          <span className="text-[#8A6D1B]" aria-hidden="true">·</span>
          <span className="text-[#4B5750] truncate">
            {items.map((i) => `${i.productName} (${i.quantity} ${i.salesUnit})`).join(', ')}
          </span>
        </div>
        <span className="text-[11px] font-mono-numbers text-[#4B5750] shrink-0">
          {order.orderDate || order.createdAt.slice(0, 10)}
        </span>
      </div>

      {isCancelled ? (
        <div className="p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-xs font-semibold flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{t.trackCancelled}</span>
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 sm:gap-3" role="list" aria-label={t.orderTrackingTitle}>
          {steps.map(({ key, step, label, Icon }) => {
            const done = currentStage >= step;
            const active = currentStage === step;
            return (
              <div key={key} role="listitem" className="flex flex-col items-center text-center gap-1.5">
                <div className="relative w-full flex items-center justify-center">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors ${
                      done
                        ? 'bg-[#006B3F] border-[#006B3F] text-white'
                        : 'bg-[#FAF8F2] border-[#DFD9CA] text-[#6B786F]'
                    } ${active ? 'ring-2 ring-[#D4AF37]/70' : ''}`}
                  >
                    {done && step < currentStage ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Icon className="w-3.5 h-3.5" />
                    )}
                  </div>
                </div>
                <span
                  className={`text-[10px] sm:text-[11px] leading-tight font-semibold ${
                    done ? 'text-[#006B3F]' : 'text-[#5A675E]'
                  }`}
                >
                  {label}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
