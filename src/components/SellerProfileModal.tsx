import React, { useEffect, useState } from 'react';
import {
  LanguageCode,
  P2PSellerRating,
  SellerPublicProfile,
} from '../types';
import { translations } from '../utils/translations';
import {
  fetchSellerProfileByUid,
  fetchSellerRatings,
} from '../services/trustDirectoryService';
import {
  Award,
  CheckCircle2,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  ShieldAlert,
  Star,
  UserCheck,
  X,
} from 'lucide-react';

interface SellerProfileModalProps {
  lang: LanguageCode;
  sellerId: string;
  sellerNameFallback?: string;
  onClose: () => void;
  onStartCoinChat?: (seller: SellerPublicProfile) => void;
}

export const SellerProfileModal: React.FC<SellerProfileModalProps> = ({
  lang,
  sellerId,
  sellerNameFallback,
  onClose,
  onStartCoinChat,
}) => {
  const t = translations[lang];
  const [seller, setSeller] = useState<SellerPublicProfile | null>(null);
  const [ratings, setRatings] = useState<P2PSellerRating[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const [prof, rats] = await Promise.all([
          fetchSellerProfileByUid(sellerId),
          fetchSellerRatings(sellerId),
        ]);
        if (!active) return;
        setSeller(prof);
        setRatings(rats);
      } catch (err) {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load seller profile.');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [sellerId]);

  const ratingCount = seller?.ratingCount || ratings.length;
  const avgRating =
    seller && seller.ratingCount > 0
      ? seller.averageRating
      : ratings.length > 0
      ? Number((ratings.reduce((acc, r) => acc + r.rating, 0) / ratings.length).toFixed(1))
      : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-3xl border border-[#DFD9CA] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-4 sm:p-5 bg-[#006B3F] text-white flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="text-[11px] uppercase tracking-wider text-[#E8C962] font-bold block">
              {t.sellerProfileTitle}
            </span>
            <h2 className="text-lg font-bold font-display truncate">
              {seller?.displayName || sellerNameFallback || 'Marketplace Seller'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white shrink-0"
            aria-label="Close seller profile"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 text-xs">
          {loading ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-7 h-7 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto" />
              <p className="text-[#637267]">Loading seller profile...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-xl bg-[#fef2f2] border border-[#fecaca] text-[#991b1b]">
              {errorMsg}
            </div>
          ) : !seller ? (
            <div className="p-6 text-center space-y-2 bg-[#FAF8F2] rounded-2xl border border-[#e5dfd2]">
              <p className="font-bold text-[#006B3F]">
                {sellerNameFallback || 'Seller Profile'}
              </p>
              <p className="text-[#637267]">
                Public profile details are not published for this account yet.
              </p>
            </div>
          ) : (
            <>
              {/* Badges & Town */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#eee8db]">
                <div className="flex flex-wrap items-center gap-2">
                  {seller.verificationStatus === 'VERIFIED' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EDF6F0] border border-[#b8dfc0] text-[#006B3F] font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{t.verifiedBadgeLabel} (VERIFIED)</span>
                    </span>
                  ) : seller.verificationStatus === 'SUSPENDED' ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#fee2e2] border border-[#fecaca] text-[#991b1b] font-bold">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>{t.suspendedBadgeLabel}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#fef8e6] border border-[#ebd08a] text-[#8A6D1B] font-bold">
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>{t.unverifiedBadgeLabel}</span>
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-lg bg-[#F3EFE4] text-[#006B3F] font-bold uppercase text-[10px]">
                    {seller.role.replace('_', ' ')}
                  </span>
                </div>

                <div className="flex items-center gap-1 text-[#4a574d] font-semibold">
                  <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{seller.town}</span>
                </div>
              </div>

              {/* Core Trust Metrics: Rating + Completed Orders (NO phone/email/ID shown!) */}
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-[#FAF8F2] border border-[#e5dfd2]">
                  <span className="text-[10px] uppercase font-bold text-[#6e7d72] block mb-1">
                    {t.avgRatingLabel}
                  </span>
                  <div className="text-lg font-bold font-mono-numbers text-[#006B3F] flex items-center gap-1.5 tabular-nums">
                    <Star className="w-4 h-4 text-[#D4AF37] fill-[#D4AF37]" />
                    <span>{ratingCount > 0 ? avgRating.toFixed(1) : '—'}</span>
                    <span className="text-xs font-normal text-[#637267]">({ratingCount})</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-[#FAF8F2] border border-[#e5dfd2]">
                  <span className="text-[10px] uppercase font-bold text-[#6e7d72] block mb-1">
                    {t.completedOrdersLabel}
                  </span>
                  <div className="text-lg font-bold font-mono-numbers text-[#006B3F] flex items-center gap-1.5 tabular-nums">
                    <Award className="w-4 h-4 text-[#2E8B57]" />
                    <span>{seller.completedOrdersCount}</span>
                  </div>
                </div>
              </div>

              {/* Varieties & Grades Supplied */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-[#006B3F]">
                  <Package className="w-3.5 h-3.5 text-[#2E8B57]" />
                  <span>{t.gradesSuppliedLabel}</span>
                </div>
                {seller.productsSupplied.length === 0 ? (
                  <p className="text-[#6e7d72]">Hararghe Khat Varieties</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {seller.productsSupplied.map((prodName) => (
                      <span
                        key={prodName}
                        className="px-2.5 py-1 rounded-lg bg-[#F3EFE4] border border-[#dfd8ca] font-semibold text-[#006B3F]"
                      >
                        {prodName}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Strict Privacy Contact Rule Notice + Coins Chat CTA */}
              <div className="p-3.5 rounded-2xl bg-[#FCF7E8] border border-[#D4AF37] space-y-2.5">
                <div className="flex items-start gap-2 text-[#7c5812]">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t.contactViaCoinsNotice}</span>
                </div>

                {onStartCoinChat && seller.verificationStatus !== 'SUSPENDED' && (
                  <button
                    type="button"
                    onClick={() => onStartCoinChat(seller)}
                    className="w-full py-2.5 px-4 bg-[#006B3F] hover:bg-[#005230] text-white font-bold rounded-xl min-h-[44px] flex items-center justify-center gap-2"
                  >
                    <MessageSquare className="w-4 h-4 text-[#E8C962]" />
                    <span>{t.chatSellerBtn} ({t.coinsLabel})</span>
                  </button>
                )}
              </div>

              {/* Verified Buyer Reviews */}
              {ratings.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-[#eee8db]">
                  <h3 className="font-bold text-[#006B3F]">
                    Recent Reviews ({ratings.length})
                  </h3>
                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {ratings.slice(0, 8).map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-xl bg-[#FAF8F2] border border-[#eee8db] space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#006B3F]">{r.buyerName}</span>
                          <span className="inline-flex items-center gap-0.5 font-mono-numbers font-bold text-[#8A6D1B]">
                            <Star className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" />
                            {r.rating}/5
                          </span>
                        </div>
                        {r.comment && <p className="text-[#5d6a60]">{r.comment}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
