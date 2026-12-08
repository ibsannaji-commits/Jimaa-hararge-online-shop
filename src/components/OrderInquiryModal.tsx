import React, { useState, useEffect } from 'react';
import {
  LanguageCode,
  MarketplaceOrder,
  MarketplaceOrderItem,
  OrderType,
  PreferredTime,
  Product,
} from '../types';
import { translations } from '../utils/translations';
import { BUSINESS_CONFIG } from '../data/initialData';
import { saveOrderInquiry } from '../services/productService';
import { createMarketplaceOrder, fetchOrdersForRole } from '../services/marketplaceService';
import { useAuth } from '../contexts/AuthContext';
import {
  buildWhatsAppOrderMessage,
  getOrderItems,
  getOrderStatusLabel,
  getPreferredTimeLabel,
  openWhatsAppBusinessOrder,
} from '../utils/orderHelpers';
import { PhoneAuthPanel } from './PhoneAuthPanel';
import { validateEthiopianPhoneInput, maskPhoneForLocalCache } from '../utils/rateLimiter';
import {
  X,
  MessageCircle,
  Send,
  CheckCircle2,
  AlertCircle,
  LogIn,
  Plus,
  Trash2,
  RotateCcw,
  Clock,
} from 'lucide-react';

interface OrderInquiryModalProps {
  product: Product | null;
  allProducts?: Product[];
  initialOrderType?: OrderType;
  initialChannel?: 'WEBSITE' | 'WHATSAPP';
  initialQuantity?: number;
  liveEventId?: string | null;
  lang: LanguageCode;
  onClose: () => void;
  onOpenPortal?: () => void;
  onOrderSaved?: () => void;
}

interface OrderLineDraft {
  productId: string;
  quantity: number;
}

export const OrderInquiryModal: React.FC<OrderInquiryModalProps> = ({
  product,
  allProducts = [],
  initialOrderType = 'b2c',
  initialChannel = 'WEBSITE',
  initialQuantity,
  liveEventId = null,
  lang,
  onClose,
  onOpenPortal,
  onOrderSaved,
}) => {
  const t = translations[lang];
  const {
    firebaseUser,
    profile,
    effectiveRole,
    isApproved,
    isSuperAdmin,
    isAccountActive,
    isPaymentRejected,
    isAuthVerified,
  } = useAuth();

  const activeCatalog = (allProducts.length > 0 ? allProducts : product ? [product] : []).filter(
    (p) => p.is_available
  );

  const [orderType, setOrderType] = useState<OrderType>(initialOrderType);
  const [lines, setLines] = useState<OrderLineDraft[]>(() => {
    const startProd = product || activeCatalog[0];
    const minQ =
      initialOrderType === 'b2b'
        ? startProd?.wholesaleMinQty || 10
        : startProd?.minOrderKg || 1;
    const initQ = initialQuantity ? Math.max(minQ, initialQuantity) : minQ;
    return startProd ? [{ productId: startProd.id, quantity: initQ }] : [];
  });

  const [name, setName] = useState(
    profile?.account.displayName || firebaseUser?.displayName || ''
  );
  const [phone, setPhone] = useState(profile?.pii?.phone || '');
  const [subcity, setSubcity] = useState(
    profile?.pii?.regionOrSubcity && BUSINESS_CONFIG.subcities.includes(profile.pii.regionOrSubcity)
      ? profile.pii.regionOrSubcity
      : BUSINESS_CONFIG.subcities[0]
  );
  const [specificAddress, setSpecificAddress] = useState(profile?.pii?.address || '');
  const [preferredTime, setPreferredTime] = useState<PreferredTime>('morning');
  const [referralCode, setReferralCode] = useState(
    effectiveRole === 'agent'
      ? profile?.account.referralCode || ''
      : profile?.account.referredByCode || ''
  );
  const [notes, setNotes] = useState('');

  // Previous B2B orders for 1-Tap Repeat
  const [previousB2BOrders, setPreviousB2BOrders] = useState<MarketplaceOrder[]>([]);

  const [submittedOrder, setSubmittedOrder] = useState<MarketplaceOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (firebaseUser && !name) {
      setName(profile?.account.displayName || firebaseUser.displayName || '');
    }
    if (profile?.pii?.phone && !phone) {
      setPhone(profile.pii.phone);
    }
    if (profile?.account.referredByCode && !referralCode) {
      setReferralCode(profile.account.referredByCode);
    }
  }, [firebaseUser, profile]);

  useEffect(() => {
    const loadPrevOrders = async () => {
      if (!firebaseUser || !isAuthVerified || orderType !== 'b2b') return;
      try {
        const roleToFetch =
          effectiveRole === 'guest' ? 'b2b_customer' : effectiveRole;
        const list = await fetchOrdersForRole(roleToFetch, firebaseUser.uid);
        setPreviousB2BOrders(list.filter((o) => o.orderType === 'b2b').slice(0, 5));
      } catch {
        // Non-blocking
      }
    };
    loadPrevOrders();
  }, [firebaseUser?.uid, orderType, effectiveRole]);

  if (!product && activeCatalog.length === 0) return null;

  const canSeeWholesale =
    isSuperAdmin ||
    (isApproved &&
      (effectiveRole === 'b2b_customer' || effectiveRole === 'agent' || effectiveRole === 'supplier'));

  const resolveItemPrice = (prod: Product): number | null => {
    if (orderType === 'b2b') {
      return canSeeWholesale ? prod.approvedWholesalePrice : null;
    }
    return prod.approvedRetailPrice;
  };

  const builtItems: MarketplaceOrderItem[] = lines
    .map((line) => {
      const prod = activeCatalog.find((p) => p.id === line.productId) || activeCatalog[0];
      if (!prod) return null;
      const qty = Math.max(1, Number(line.quantity) || 1);
      const up = resolveItemPrice(prod);
      return {
        productId: prod.id,
        productCode: prod.code,
        productName: prod.name,
        salesUnit: prod.salesUnit,
        quantity: qty,
        unitPrice: up,
        subtotal: up !== null ? up * qty : null,
      };
    })
    .filter((x): x is MarketplaceOrderItem => x !== null);

  const hasUnpriced = builtItems.some((it) => it.unitPrice === null);
  const grandTotal = hasUnpriced
    ? null
    : builtItems.reduce((sum, it) => sum + (it.subtotal ?? 0), 0);

  const handleOrderTypeSwitch = (nextType: OrderType) => {
    setOrderType(nextType);
    if (nextType === 'b2c') {
      const firstLine = lines[0];
      if (firstLine) {
        const prod = activeCatalog.find((p) => p.id === firstLine.productId);
        const minKg = prod?.minOrderKg || 1;
        setLines([{ ...firstLine, quantity: Math.max(minKg, firstLine.quantity) }]);
      }
    } else if (nextType === 'b2b') {
      setLines((prev) =>
        prev.map((ln) => {
          const prod = activeCatalog.find((p) => p.id === ln.productId);
          const minQ = prod?.wholesaleMinQty || 10;
          return { ...ln, quantity: ln.quantity < minQ ? minQ : ln.quantity };
        })
      );
    }
  };

  const handleAddB2BLine = () => {
    const unused = activeCatalog.find((p) => !lines.some((l) => l.productId === p.id)) || activeCatalog[0];
    if (!unused) return;
    setLines((prev) => [
      ...prev,
      { productId: unused.id, quantity: unused.wholesaleMinQty || 10 },
    ]);
  };

  const handleApplyRepeatOrder = (prevOrder: MarketplaceOrder) => {
    const prevItems = getOrderItems(prevOrder);
    const nextLines: OrderLineDraft[] = prevItems
      .map((it) => ({
        productId: it.productId,
        quantity: it.quantity,
      }))
      .filter((l) => activeCatalog.some((p) => p.id === l.productId));

    if (nextLines.length > 0) {
      setLines(nextLines);
      if (prevOrder.subcity) setSubcity(prevOrder.subcity);
      if (prevOrder.specificAddress) setSpecificAddress(prevOrder.specificAddress);
      if (prevOrder.preferredTime) setPreferredTime(prevOrder.preferredTime);
      setError('');
    }
  };

  const handleSubmit = async (channel: 'WEBSITE' | 'WHATSAPP') => {
    if (!firebaseUser || !isAuthVerified) {
      setError(
        lang === 'om'
          ? 'Maaloo jalqaba lakkoofsa bilbilaa ykn Google Account keetiin seeni.'
          : lang === 'am'
          ? 'እባክዎ መጀመሪያ በስልክ ቁጥር ወይም በGoogle ይግቡ።'
          : 'Please sign in with Phone OTP or Google first to submit your order.'
      );
      return;
    }

    if (!name.trim() || !phone.trim()) {
      setError(
        lang === 'om'
          ? 'Maaloo maqaa fi bilbila kee guuti.'
          : lang === 'am'
          ? 'እባክዎ ስምዎን እና ስልክ ቁጥርዎን ያስገቡ።'
          : 'Please enter your name and phone number.'
      );
      return;
    }

    if (builtItems.length === 0) {
      setError('Please select at least one product.');
      return;
    }

    if (orderType === 'b2b') {
      for (const it of builtItems) {
        const prod = activeCatalog.find((p) => p.id === it.productId);
        const minQ = prod?.wholesaleMinQty || 10;
        if (it.quantity < minQ) {
          setError(`B2B minimum for ${it.productName} is ${minQ} ${it.salesUnit}.`);
          return;
        }
      }
    } else {
      for (const it of builtItems) {
        const prod = activeCatalog.find((p) => p.id === it.productId);
        const minKg = prod?.minOrderKg || 1;
        if (it.quantity < minKg) {
          setError(
            lang === 'om'
              ? `Ajajni xiqqaan ${it.productName} ${minKg} ${it.salesUnit} dha.`
              : lang === 'am'
              ? `ለ${it.productName} ዝቅተኛው ትዕዛዝ ${minKg} ${it.salesUnit} ነው።`
              : `Minimum order for ${it.productName} is ${minKg} ${it.salesUnit}.`
          );
          return;
        }
      }
    }

    const phoneCheck = validateEthiopianPhoneInput(phone, lang);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error || 'Enter a valid Ethiopian phone number.');
      return;
    }

    setError('');
    setBusy(true);
    try {
      // Store only masked phone in local browser cache; full contact lives in protected Firestore /orders/{id}/private/contact
      saveOrderInquiry({
        customerName: name.trim(),
        customerPhone: maskPhoneForLocalCache(phoneCheck.normalized),
        subcity,
        specificAddress: specificAddress.trim(),
        notes: `${orderType.toUpperCase()} (${preferredTime})${referralCode ? ` [Ref: ${referralCode}]` : ''} — ${notes.trim()}`,
        items: builtItems.map((it) => ({
          productId: it.productId,
          productName: it.productName,
          unit: it.salesUnit,
          quantity: it.quantity,
          price: it.unitPrice,
        })),
        deliveryFee: null,
      });

      const resolvedAgentId =
        effectiveRole === 'agent' && isApproved
          ? firebaseUser.uid
          : profile?.account.agentId || null;

      const created = await createMarketplaceOrder({
        orderType,
        channel,
        customerId: firebaseUser.uid,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        subcity,
        specificAddress: specificAddress.trim(),
        preferredTime,
        notes: notes.trim(),
        items: builtItems,
        agentId: resolvedAgentId,
        referralCode: referralCode.trim() || profile?.account.referredByCode || null,
        createdByUid: firebaseUser.uid,
        createdByName: name.trim(),
        liveEventId: liveEventId ?? null,
      });

      onOrderSaved?.();

      if (channel === 'WHATSAPP') {
        const waMsg = buildWhatsAppOrderMessage({
          orderCode: created.orderCode,
          orderType,
          items: builtItems,
          subcity,
          specificAddress: specificAddress.trim(),
          preferredTime,
          customerName: name.trim(),
          customerPhone: phone.trim(),
          referralCode: referralCode.trim() || null,
          notes: notes.trim(),
          lang,
        });
        openWhatsAppBusinessOrder(waMsg);
      }

      setSubmittedOrder(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit order.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-xl bg-white rounded-3xl border border-[#ded7ca] shadow-2xl p-5 sm:p-7 my-6 text-left">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-[#768579] hover:text-[#143521] rounded-xl hover:bg-[#f4f1ea] transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {submittedOrder ? (
          <div className="text-center py-5">
            <div className="w-14 h-14 bg-[#ecf7ed] rounded-full flex items-center justify-center mx-auto mb-4 text-[#1e582e]">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-[#143521] font-display mb-2">
              {submittedOrder.status === 'PRICE_REQUEST'
                ? lang === 'om'
                  ? 'Gaaffiin Gatii Galmaa’eera!'
                  : lang === 'am'
                  ? 'የዋጋ ጥያቄዎ ተመዝግቧል!'
                  : 'Price Request Saved!'
                : lang === 'om'
                ? "Ajajni Galmaa'eera!"
                : lang === 'am'
                ? 'ትዕዛዙ ተመዝግቧል!'
                : 'Order Submitted!'}
            </h3>
            <p className="text-xs sm:text-sm text-[#5d6a60] mb-5 max-w-md mx-auto">
              {submittedOrder.status === 'PRICE_REQUEST'
                ? lang === 'om'
                  ? 'Gatiin ammallee waan hin mirkanoofneef akka PRICE_REQUEST (Gatii gaafadhu)tti galmaa’eera.'
                  : lang === 'am'
                  ? 'የጸደቀ ዋጋ ስለሌለ ትዕዛዙ እንደ PRICE_REQUEST (Gatii gaafadhu) ተቀምጧል።'
                  : 'No admin-approved price yet — saved as PRICE_REQUEST (“Gatii gaafadhu”).'
                : t.orderSentSuccess}
            </p>
            <div className="p-4 bg-[#faf9f6] rounded-xl border border-[#ede7dc] text-xs text-[#526054] mb-6 text-left space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono-numbers font-bold text-[#256338]">
                  #{submittedOrder.orderCode}
                </span>
                <span className="px-2 py-0.5 rounded bg-[#fef3c7] text-[#92400e] font-bold text-[10px]">
                  {getOrderStatusLabel(submittedOrder.status, lang)}
                </span>
              </div>
              {getOrderItems(submittedOrder).map((it, idx) => (
                <div key={idx} className="font-semibold text-[#143521]">
                  • {it.productName}: {it.quantity} {it.salesUnit} (
                  {it.subtotal !== null ? `${it.subtotal.toLocaleString('en-ET')} ETB` : 'Gatii gaafadhu'})
                </div>
              ))}
              <div>
                {submittedOrder.subcity} · {getPreferredTimeLabel(submittedOrder.preferredTime, lang)}
              </div>
              <div>
                Channel: <strong>{submittedOrder.channel}</strong>
              </div>
            </div>
            <button
              onClick={onClose}
              className="px-6 py-2.5 text-xs font-bold text-white bg-[#143521] rounded-xl hover:bg-[#0c2416]"
            >
              {lang === 'om' ? 'Cufi' : lang === 'am' ? 'ዝጋ' : 'Close'}
            </button>
          </div>
        ) : !firebaseUser || !isAuthVerified ? (
          <div className="py-4">
            <PhoneAuthPanel lang={lang} />
          </div>
        ) : !isSuperAdmin && (!profile || !isAccountActive) ? (
          <div className="py-6 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto ${
                isPaymentRejected
                  ? 'bg-[#fef2f2] text-[#991b1b]'
                  : 'bg-[#fef8e6] text-[#9a6f1e]'
              }`}
            >
              {isPaymentRejected ? <AlertCircle className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
            </div>
            <h2 className="text-xl font-bold text-[#143521] font-display">
              {!profile
                ? lang === 'om'
                  ? 'Galmee fi Kaffaltii Telebirr Xumuri'
                  : lang === 'am'
                  ? 'ምዝገባ እና የቴሌብር ክፍያ ያጠናቅቁ'
                  : 'Complete Registration & Fee First'
                : isPaymentRejected
                ? lang === 'om'
                  ? 'Ragaan Kaffaltii Kufameera (PAYMENT_REJECTED)'
                  : lang === 'am'
                  ? 'የክፍያ ማስረጃው ውድቅ ተደርጓል (PAYMENT_REJECTED)'
                  : 'Payment Proof Rejected'
                : lang === 'om'
                ? 'Kaffaltiin Kee Mirkanaa’uu Eegaa Jira'
                : lang === 'am'
                ? 'ክፍያዎ በአስተዳዳሪ እየተገመገመ ነው'
                : 'Payment Under Admin Review'}
            </h2>
            <p className="text-xs text-[#637267] max-w-sm mx-auto leading-relaxed">
              {!profile
                ? lang === 'om'
                  ? 'Ajaja dabarsuu dura gara Portal deemtee kaffaltii galmee Telebirr (0944 615 768) xumuri.'
                  : lang === 'am'
                  ? 'ትዕዛዝ ከማስገባትዎ በፊት ወደ ፖርታል ገጽ ሄደው የምዝገባ ክፍያ (Telebirr 0944 615 768) እና ደረሰኝ ያስገቡ።'
                  : 'Before placing an order, complete your marketplace registration and Telebirr payment proof in the Portal.'
                : isPaymentRejected
                ? profile.account.paymentRejectionReason ||
                  (lang === 'om'
                    ? 'Maaloo gara Portal deemtee ragaa Telebirr sirrii deebisii ergi.'
                    : lang === 'am'
                    ? 'እባክዎ ወደ ፖርታል ገብተው ትክክለኛ የቴሌብር ደረሰኝ በድጋሚ ያስገቡ።'
                    : 'Your previous payment proof was rejected. Please resubmit your Telebirr proof in the Portal.')
                : lang === 'om'
                ? 'Haalli akkaawuntii kee PENDING_PAYMENT_REVIEW irra jira. Admin kaffaltii Telebirr erga mirkaneessee booda ajajuu dandeessa.'
                : lang === 'am'
                ? 'የመለያዎ ሁኔታ PENDING_PAYMENT_REVIEW ላይ ነው። አስተዳዳሪ ክፍያዎን ካጸደቀ በኋላ ማዘዝ ይችላሉ።'
                : 'Your account status is PENDING_PAYMENT_REVIEW. Ordering unlocks as soon as Super Admin approves your Telebirr payment.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              {onOpenPortal && (
                <button
                  type="button"
                  onClick={onOpenPortal}
                  className="flex-1 py-3 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[44px]"
                >
                  {lang === 'om'
                    ? 'Gara Portal Deemi'
                    : lang === 'am'
                    ? 'ወደ ፖርታል ሂድ'
                    : 'Go to Registration Portal'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="py-3 px-4 text-xs font-semibold text-[#5d6a60] bg-[#f4f1ea] rounded-xl min-h-[44px]"
              >
                {lang === 'om' ? 'Cufi' : lang === 'am' ? 'ዝጋ' : 'Close'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-4 pr-8">
              <span className="text-xs font-semibold text-[#c2953e] uppercase tracking-wider">
                {initialChannel === 'WHATSAPP'
                  ? `WhatsApp Business (${BUSINESS_CONFIG.whatsappOrderBusinessInternational})`
                  : 'Jimaa Hararge'}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold text-[#143521] font-display mt-0.5">
                {t.modalTitle}
              </h2>
              <p className="text-xs text-[#637267] mt-0.5">{t.modalSubtitle}</p>
            </div>

            {error && (
              <div className="p-3 bg-[#fef2f2] text-[#991b1b] border border-[#fecaca] rounded-xl text-xs flex items-center gap-2 mb-4">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form className="space-y-4">
              {/* Order Type Switcher */}
              <div className="grid grid-cols-2 gap-1.5 bg-[#f4f1ea] p-1 rounded-xl border border-[#ded7ca]">
                <button
                  type="button"
                  onClick={() => handleOrderTypeSwitch('b2c')}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                    orderType === 'b2c'
                      ? 'bg-[#143521] text-white'
                      : 'text-[#637267] hover:text-[#143521]'
                  }`}
                >
                  {lang === 'om' ? 'Maamila (B2C)' : lang === 'am' ? 'ችርቻሮ (B2C)' : 'Retail (B2C)'}
                </button>
                <button
                  type="button"
                  onClick={() => handleOrderTypeSwitch('b2b')}
                  className={`py-2 text-xs font-bold rounded-lg transition-colors ${
                    orderType === 'b2b'
                      ? 'bg-[#143521] text-white'
                      : 'text-[#637267] hover:text-[#143521]'
                  }`}
                >
                  {lang === 'om'
                    ? 'Jumlaa (B2B Multi-Item)'
                    : lang === 'am'
                    ? 'ጅምላ (B2B)'
                    : 'Wholesale (B2B Multi)'}
                </button>
              </div>

              {/* 1-Tap Repeat Previous B2B Order */}
              {orderType === 'b2b' && previousB2BOrders.length > 0 && (
                <div className="p-3 bg-[#fdf8ec] border border-[#e5c987] rounded-2xl space-y-2 text-xs">
                  <div className="font-bold text-[#143521] flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-[#9a6f1e]" />
                    <span>
                      {lang === 'om'
                        ? 'Ajaja B2B Duraanii Irra Deebi’i (1-Tap):'
                        : lang === 'am'
                        ? 'የቀድሞ የB2B ትዕዛዝን በአንድ ንኪ ይድገሙ:'
                        : 'Repeat Previous B2B Order (1-Tap):'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {previousB2BOrders.map((po) => (
                      <button
                        key={po.id}
                        type="button"
                        onClick={() => handleApplyRepeatOrder(po)}
                        className="px-2.5 py-1.5 bg-white hover:bg-[#f4f1ea] border border-[#d6cec0] rounded-lg font-semibold text-[#143521] text-[11px]"
                      >
                        #{po.orderCode} · {po.productName} ({getOrderItems(po).length})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Product Line Items */}
              <div className="p-3.5 bg-[#f8f6f1] rounded-2xl border border-[#e5dfd2] space-y-3">
                {lines.map((line, index) => {
                  const selectedProd =
                    activeCatalog.find((p) => p.id === line.productId) || activeCatalog[0];
                  const unitPrice = selectedProd ? resolveItemPrice(selectedProd) : null;
                  const unitText = selectedProd?.salesUnit === 'kg' ? 'kg' : 'firii';

                  return (
                    <div
                      key={`${index}-${line.productId}`}
                      className="p-2.5 bg-white rounded-xl border border-[#ded7ca] space-y-2"
                    >
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-7">
                          <label className="block text-[10px] font-semibold text-[#6e7d72] mb-0.5">
                            {lang === 'om'
                              ? 'Gosa Jimaa'
                              : lang === 'am'
                              ? 'ዝርያ'
                              : 'Product'}
                          </label>
                          <select
                            value={line.productId}
                            onChange={(e) => {
                              const nextPid = e.target.value;
                              const nextProd = activeCatalog.find((p) => p.id === nextPid);
                              setLines((prev) =>
                                prev.map((item, i) =>
                                  i === index
                                    ? {
                                        productId: nextPid,
                                        quantity:
                                          orderType === 'b2b'
                                            ? Math.max(nextProd?.wholesaleMinQty || 10, item.quantity)
                                            : Math.max(nextProd?.minOrderKg || 1, item.quantity),
                                      }
                                    : item
                                )
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-semibold text-[#143521]"
                          >
                            {activeCatalog.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.salesUnit})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-4">
                          <label className="block text-[10px] font-semibold text-[#6e7d72] mb-0.5">
                            {t.quantity} ({unitText})
                          </label>
                          <input
                            type="number"
                            min={
                              orderType === 'b2b'
                                ? selectedProd?.wholesaleMinQty || 1
                                : selectedProd?.minOrderKg || 1
                            }
                            value={line.quantity}
                            onChange={(e) => {
                              const q = Math.max(1, Number(e.target.value) || 1);
                              setLines((prev) =>
                                prev.map((item, i) => (i === index ? { ...item, quantity: q } : item))
                              );
                            }}
                            className="w-full px-2 py-1.5 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers font-bold text-center"
                          />
                        </div>

                        <div className="col-span-1 flex justify-end pt-4">
                          {orderType === 'b2b' && lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setLines((prev) => prev.filter((_, i) => i !== index))
                              }
                              className="p-1 text-[#991b1b] hover:bg-[#fee2e2] rounded"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-[#637267]">
                        <span>
                          Unit: <strong className="uppercase text-[#143521]">{unitText}</strong>
                        </span>
                        {unitPrice !== null ? (
                          <span className="font-mono-numbers font-bold text-[#143521]">
                            {(unitPrice * line.quantity).toLocaleString('en-ET')} ETB (
                            {unitPrice.toLocaleString('en-ET')}/{unitText})
                          </span>
                        ) : (
                          <span className="font-bold text-[#b45309] bg-[#fef3c7] px-2 py-0.5 rounded">
                            Gatii gaafadhu
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {orderType === 'b2b' && (
                  <button
                    type="button"
                    onClick={handleAddB2BLine}
                    className="w-full py-2 text-xs font-bold text-[#143521] bg-white hover:bg-[#f4f1ea] border border-dashed border-[#c2953e] rounded-xl flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>
                      {lang === 'om'
                        ? 'Gosa Jimaa Biraa Dabali'
                        : lang === 'am'
                        ? 'ሌላ ዝርያ ጨምር'
                        : 'Add Another Product'}
                    </span>
                  </button>
                )}

                <div className="flex items-center justify-between text-xs pt-2 border-t border-[#ebe4d7]">
                  <span className="text-[#6e7d72] font-semibold">
                    {lang === 'om'
                      ? 'Gatii Waligalaa:'
                      : lang === 'am'
                      ? 'ጠቅላላ ዋጋ:'
                      : 'Approved Total:'}
                  </span>
                  {grandTotal !== null ? (
                    <span className="text-base font-bold text-[#143521] font-mono-numbers">
                      {grandTotal.toLocaleString('en-ET')} ETB
                    </span>
                  ) : (
                    <span className="font-bold text-[#b45309] bg-[#fef3c7] px-2.5 py-0.5 rounded">
                      Gatii gaafadhu (PRICE_REQUEST)
                    </span>
                  )}
                </div>
              </div>

              {/* Customer Contact & Delivery Area + Preferred Time */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {t.customerName} *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {t.customerPhone} *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09... / +251..."
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {t.deliverySubcity} *
                  </label>
                  <select
                    value={subcity}
                    onChange={(e) => setSubcity(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  >
                    {BUSINESS_CONFIG.subcities.map((sc) => (
                      <option key={sc} value={sc}>
                        {sc}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#c2953e]" />
                    <span>
                      {lang === 'om'
                        ? 'Yeroo Geejjibaa Filatamu *'
                        : lang === 'am'
                        ? 'ተመራጭ የመላኪያ ሰዓት *'
                        : 'Preferred Delivery Time *'}
                    </span>
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreferredTime('morning')}
                      className={`py-2 text-xs font-bold rounded-xl border ${
                        preferredTime === 'morning'
                          ? 'bg-[#143521] text-white border-[#143521]'
                          : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                      }`}
                    >
                      {getPreferredTimeLabel('morning', lang)}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreferredTime('evening')}
                      className={`py-2 text-xs font-bold rounded-xl border ${
                        preferredTime === 'evening'
                          ? 'bg-[#143521] text-white border-[#143521]'
                          : 'bg-[#faf9f6] text-[#143521] border-[#d6cec0]'
                      }`}
                    >
                      {getPreferredTimeLabel('evening', lang)}
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {t.specificAddress}
                  </label>
                  <input
                    type="text"
                    value={specificAddress}
                    onChange={(e) => setSpecificAddress(e.target.value)}
                    placeholder={t.specificAddressPlaceholder}
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143521] mb-1">
                    {t.referralCodeLabel}
                  </label>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value)}
                    placeholder="AGT-XXXX"
                    className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143521] mb-1">
                  {t.notes}
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t.notesPlaceholder}
                  className="w-full px-3 py-2 text-xs bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                />
              </div>

              <div className="pt-3 border-t border-[#ede7dc] flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmit('WHATSAPP')}
                  className="flex-1 py-3 px-4 text-xs font-bold text-white bg-[#143521] hover:bg-[#0c2416] active:scale-[0.98] rounded-xl transition-all shadow-xs flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50"
                >
                  <MessageCircle className="w-4 h-4 text-[#89e09d]" />
                  <span>
                    {lang === 'om'
                      ? 'Ajaja WhatsApp’n Ergi'
                      : lang === 'am'
                      ? 'በዋትስአፕ ይዘዙ'
                      : 'Order via WhatsApp'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSubmit('WEBSITE')}
                  className="py-3 px-4 text-xs font-semibold text-[#143521] bg-[#f4efe5] hover:bg-[#eae3d5] active:scale-[0.98] rounded-xl transition-colors flex items-center justify-center gap-1.5 min-h-[44px] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5 text-[#5e6d62]" />
                  <span>{t.btnSaveSystem}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
