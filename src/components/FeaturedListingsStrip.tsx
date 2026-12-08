import React, { useEffect, useState } from 'react';
import {
  FeaturedListingSlot,
  FeaturedPlacement,
  LanguageCode,
  OrderType,
  Product,
} from '../types';
import { fetchPublicActiveFeaturedListings } from '../services/monetizationService';
import { Sparkles, ShoppingBag, ArrowRight } from 'lucide-react';

interface FeaturedListingsStripProps {
  placement: FeaturedPlacement;
  categoryFilter?: 'fresh' | 'basmati';
  products: Product[];
  lang: LanguageCode;
  orderType: OrderType;
  canViewWholesale: boolean;
  onSelectProductForOrder: (
    product: Product,
    orderType: OrderType,
    channel?: 'WEBSITE' | 'WHATSAPP'
  ) => void;
}

export const FeaturedListingsStrip: React.FC<FeaturedListingsStripProps> = ({
  placement,
  categoryFilter,
  products,
  lang,
  orderType,
  canViewWholesale,
  onSelectProductForOrder,
}) => {
  const [slots, setSlots] = useState<FeaturedListingSlot[]>([]);

  useEffect(() => {
    let active = true;
    fetchPublicActiveFeaturedListings(placement).then((res) => {
      if (active) setSlots(res);
    });
    return () => {
      active = false;
    };
  }, [placement]);

  const filtered = slots.filter((s) =>
    categoryFilter ? s.productCategory === categoryFilter : true
  );

  if (filtered.length === 0) return null;

  return (
    <div className="mb-8 p-4 sm:p-5 rounded-2xl bg-[#FCF7E8] border border-[#D4AF37] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#8A6D1B]" />
          <h3 className="text-sm sm:text-base font-bold text-[#1C211E] font-display">
            {lang === 'om'
              ? 'Oomisha Filatamaa'
              : lang === 'am'
              ? 'ተመራጭ ምርቶች (Filatamaa)'
              : 'Featured Listings (Filatamaa)'}
          </h3>
        </div>
        <span className="px-2 py-0.5 rounded bg-[#006B3F] text-[#E8C962] text-[10px] font-bold uppercase tracking-wider">
          Filatamaa
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filtered.slice(0, 6).map((slot) => {
          const prod = products.find((p) => p.id === slot.productId);
          if (!prod || !prod.is_available) return null;

          // Price comes STRICTLY from Admin-approved product price; never invented
          const displayPrice =
            orderType === 'b2b'
              ? canViewWholesale
                ? prod.approvedWholesalePrice
                : null
              : prod.approvedRetailPrice;

          return (
            <div
              key={slot.id}
              className="bg-white rounded-xl border border-[#DFD9CA] p-3 flex items-center gap-3 shadow-xs"
            >
              <img
                src={prod.image_url}
                alt={prod.name}
                loading="lazy"
                decoding="async"
                className="w-16 h-16 rounded-lg object-cover bg-[#EDE8DC] shrink-0"
                referrerPolicy="no-referrer"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-[#8A6D1B] uppercase tracking-wide">
                    Filatamaa
                  </span>
                  <span className="text-[10px] text-[#4B5750] truncate">
                    {slot.supplierName}
                  </span>
                </div>
                <h4 className="text-xs font-bold text-[#1C211E] truncate">{prod.name}</h4>
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {displayPrice !== null ? (
                    <span className="text-xs font-bold font-mono-numbers text-[#006B3F]">
                      {displayPrice.toLocaleString('en-ET')} ETB/{prod.salesUnit}
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold text-[#8A6D1B]">Gatii gaafadhu</span>
                  )}

                  <button
                    type="button"
                    onClick={() => onSelectProductForOrder(prod, orderType, 'WEBSITE')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#006B3F] hover:bg-[#005230] text-white text-[11px] font-bold shrink-0 min-h-[34px]"
                  >
                    <ShoppingBag className="w-3 h-3" />
                    <span>{lang === 'om' ? 'Ajaji' : lang === 'am' ? 'ይዘዙ' : 'Order'}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
