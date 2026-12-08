import React, { useEffect, useMemo, useState } from 'react';
import {
  LanguageCode,
  LiveEvent,
  LiveEventReminder,
  LiveEventScheduleState,
  OrderType,
  Product,
} from '../types';
import { translations } from '../utils/translations';
import { useAuth } from '../contexts/AuthContext';
import {
  fetchMyLiveEventReminders,
  fetchPublicLiveEvents,
  recordLiveEventOrderClick,
  submitLiveEventReport,
  toggleLiveEventReminder,
} from '../services/liveEventsService';
import { openWhatsAppBusinessOrder } from '../utils/orderHelpers';
import { SellerProfileModal } from './SellerProfileModal';
import {
  AlertCircle,
  Bell,
  BellRing,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Flag,
  MapPin,
  MessageCircle,
  Play,
  Radio,
  ShoppingBag,
  Sparkles,
  UserCheck,
  Video,
  X,
} from 'lucide-react';

interface LiveEventsPageProps {
  products: Product[];
  lang: LanguageCode;
  onSelectProductForOrder: (
    product: Product,
    orderType: OrderType,
    preferredChannel: 'WEBSITE' | 'WHATSAPP',
    initialQty?: number,
    liveEventId?: string | null
  ) => void;
  onOpenPortal: () => void;
}

type LiveSectionTab = 'ALL' | 'LIVE' | 'UPCOMING' | 'REPLAY' | 'REMINDERS';

export const LiveEventsPage: React.FC<LiveEventsPageProps> = ({
  products,
  lang,
  onSelectProductForOrder,
  onOpenPortal,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, isAuthVerified } = useAuth();

  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [reminders, setReminders] = useState<LiveEventReminder[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [sectionTab, setSectionTab] = useState<LiveSectionTab>('ALL');

  // Interactive embed & qty states per event
  const [loadedEmbeds, setLoadedEmbeds] = useState<Record<string, boolean>>({});
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reminderBusyId, setReminderBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Seller profile & report modals
  const [inspectSeller, setInspectSeller] = useState<{ id: string; name: string } | null>(null);
  const [reportingEvent, setReportingEvent] = useState<LiveEvent | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [evList, remList] = await Promise.all([
        fetchPublicLiveEvents(),
        firebaseUser && isAuthVerified
          ? fetchMyLiveEventReminders(firebaseUser.uid).catch(() => [])
          : Promise.resolve([]),
      ]);
      setEvents(evList);
      setReminders(remList);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'om'
          ? "Tamsaasa fe'uu hin dandeenye."
          : lang === 'am'
          ? 'የቀጥታ ስርጭቶችን መጫን አልተቻለም።'
          : 'Failed to load live events.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [firebaseUser?.uid, isAuthVerified]);

  const reminderIds = useMemo(() => new Set(reminders.map((r) => r.eventId)), [reminders]);

  const productById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) map.set(p.id, p);
    return map;
  }, [products]);

  const liveNowList = useMemo(() => events.filter((e) => e.liveState === 'LIVE'), [events]);
  const upcomingList = useMemo(() => events.filter((e) => e.liveState === 'UPCOMING'), [events]);
  const replaysList = useMemo(() => events.filter((e) => e.liveState === 'REPLAY'), [events]);
  const myReminderEvents = useMemo(
    () => events.filter((e) => reminderIds.has(e.id)),
    [events, reminderIds]
  );

  const getQtyForEvent = (ev: LiveEvent, prod?: Product): number => {
    if (quantities[ev.id] && quantities[ev.id] >= 1) return quantities[ev.id];
    return prod?.minOrderKg || 1;
  };

  const handleToggleReminder = async (ev: LiveEvent) => {
    if (!firebaseUser || !isAuthVerified) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Yaadachiisa olkaa’uuf maaloo jalqaba Account / Portal seeni.'
            : lang === 'am'
            ? 'ማስታወሻ ለማስቀመጥ እባክዎ መጀመሪያ በመለያ ይግቡ።'
            : 'Please sign in first to save a live event reminder.',
      });
      onOpenPortal();
      return;
    }

    setReminderBusyId(ev.id);
    setNotice(null);
    const currentlySaved = reminderIds.has(ev.id);
    try {
      const savedNow = await toggleLiveEventReminder({
        event: ev,
        userId: firebaseUser.uid,
        currentlySaved,
      });
      if (savedNow) {
        setReminders((prev) => [
          ...prev.filter((r) => r.eventId !== ev.id),
          {
            id: `${ev.id}_${firebaseUser.uid}`,
            eventId: ev.id,
            userId: firebaseUser.uid,
            eventTitle: ev.title,
            scheduledAt: ev.scheduledAt,
            createdAt: new Date().toISOString(),
          },
        ]);
      } else {
        setReminders((prev) => prev.filter((r) => r.eventId !== ev.id));
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update reminder.',
      });
    } finally {
      setReminderBusyId(null);
    }
  };

  const handleOrderNow = async (ev: LiveEvent) => {
    const matchedProd = productById.get(ev.productId) || {
      id: ev.productId,
      code: ev.productCode || 'LIVE',
      name: ev.productName,
      description: null,
      origin: ev.supplierTown || 'Harargee',
      image_url: '/src/assets/images/khat_shafaa_madhichoo_1793212059850.jpg',
      salesUnit: ev.salesUnit,
      category: ev.productCategory,
      is_available: true,
      approvedRetailPrice: null,
      approvedWholesalePrice: null,
      wholesaleMinQty: ev.productCategory === 'basmati' ? 5 : 10,
      product_variants: [],
    };
    const qty = getQtyForEvent(ev, matchedProd);

    if (firebaseUser && isAuthVerified) {
      recordLiveEventOrderClick({
        eventId: ev.id,
        clickType: 'WEBSITE',
        productId: ev.productId,
        userId: firebaseUser.uid,
      });
    }

    onSelectProductForOrder(matchedProd, 'b2c', 'WEBSITE', qty, ev.id);
  };

  const handleOrderWhatsApp = (ev: LiveEvent) => {
    const matchedProd = productById.get(ev.productId);
    const qty = getQtyForEvent(ev, matchedProd);
    const approvedPrice =
      matchedProd && typeof matchedProd.approvedRetailPrice === 'number'
        ? matchedProd.approvedRetailPrice
        : null;

    if (firebaseUser && isAuthVerified) {
      recordLiveEventOrderClick({
        eventId: ev.id,
        clickType: 'WHATSAPP',
        productId: ev.productId,
        userId: firebaseUser.uid,
      });
    }

    const priceLine =
      approvedPrice !== null
        ? `${approvedPrice.toLocaleString('en-ET')} ETB/${ev.salesUnit} (${(
            approvedPrice * qty
          ).toLocaleString('en-ET')} ETB)`
        : 'Gatii gaafadhu (Price on request)';

    const lines =
      lang === 'om'
        ? [
            'Akkam Jimaa Harargee! Tamsaasa Kallattii (Live Event) irraa ajajuu barbaada:',
            `• Tamsaasa: ${ev.title}`,
            `• Oomisha: ${ev.productName} (${qty} ${ev.salesUnit})`,
            `• Gatii: ${priceLine}`,
            `• Dhiyeessaa: ${ev.supplierName} (${ev.supplierTown})`,
          ]
        : lang === 'am'
        ? [
            'ሰላም Jimaa Hararge! ከቀጥታ ስርጭት (Live Event) ትዕዛዝ ለመስጠት እፈልጋለሁ:',
            `• ዝግጅት: ${ev.title}`,
            `• ምርት: ${ev.productName} (${qty} ${ev.salesUnit})`,
            `• ዋጋ: ${priceLine}`,
            `• አቅራቢ: ${ev.supplierName} (${ev.supplierTown})`,
          ]
        : [
            'Hello Jimaa Hararge! I want to order from this Live Event:',
            `• Live Show: ${ev.title}`,
            `• Product: ${ev.productName} (${qty} ${ev.salesUnit})`,
            `• Price: ${priceLine}`,
            `• Supplier: ${ev.supplierName} (${ev.supplierTown})`,
          ];

    openWhatsAppBusinessOrder(lines.join('\n'));
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingEvent) return;
    if (!firebaseUser || !isAuthVerified) {
      onOpenPortal();
      return;
    }

    setReportBusy(true);
    setNotice(null);
    try {
      await submitLiveEventReport({
        event: reportingEvent,
        reporterId: firebaseUser.uid,
        reporterName: profile?.account.displayName || firebaseUser.displayName || 'Marketplace User',
        reason: reportReason,
      });
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Gabaasni kee Admin bira gaheera. Galatoomi!'
            : lang === 'am'
            ? 'ሪፖርትዎ ለአስተዳዳሪ ተልኳል። እናመሰግናለን!'
            : 'Report submitted to Super Admin for moderation review.',
      });
      setReportingEvent(null);
      setReportReason('');
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit report.',
      });
    } finally {
      setReportBusy(false);
    }
  };

  const renderStateBadge = (state: LiveEventScheduleState) => {
    if (state === 'LIVE') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#991b1b] text-white text-[10px] font-bold uppercase tracking-wider">
          <Radio className="w-3 h-3 animate-pulse" />
          <span>LIVE NOW</span>
        </span>
      );
    }
    if (state === 'REPLAY') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F3EFE4] border border-[#d6cec0] text-[#4a574d] text-[10px] font-bold uppercase tracking-wider">
          <Video className="w-3 h-3" />
          <span>REPLAY</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#fef8e6] border border-[#ebd08a] text-[#8a5d14] text-[10px] font-bold uppercase tracking-wider">
        <Calendar className="w-3 h-3" />
        <span>UPCOMING</span>
      </span>
    );
  };

  const renderEventCard = (ev: LiveEvent) => {
    const prod = productById.get(ev.productId);
    const approvedPrice =
      prod && typeof prod.approvedRetailPrice === 'number' ? prod.approvedRetailPrice : null;
    const minQty = prod?.minOrderKg || 1;
    const qty = getQtyForEvent(ev, prod);
    const isReminded = reminderIds.has(ev.id);
    const isPlayerLoaded = Boolean(loadedEmbeds[ev.id]);

    return (
      <article
        key={ev.id}
        className="bg-white rounded-2xl border border-[#DFD9CA] overflow-hidden shadow-xs flex flex-col"
      >
        {/* Stream Preview / Lazy Zero-Autoplay-Sound Player */}
        <div className="relative bg-[#006B3F] aspect-video overflow-hidden">
          {isPlayerLoaded && ev.embedUrl ? (
            <iframe
              src={ev.embedUrl}
              title={ev.title}
              className="w-full h-full border-0"
              loading="lazy"
              allow="encrypted-media; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            <div className="w-full h-full relative flex flex-col items-center justify-center p-4 text-center text-white">
              {ev.thumbnailUrl && (
                <img
                  src={ev.thumbnailUrl}
                  alt={ev.title}
                  loading="lazy" decoding="async"
                  className="absolute inset-0 w-full h-full object-cover opacity-40"
                />
              )}
              <div className="relative z-10 flex flex-col items-center gap-2.5 max-w-xs">
                <span className="px-2.5 py-0.5 rounded bg-black/50 text-[#E8C962] text-[10px] font-bold uppercase tracking-wider">
                  {ev.platform === 'youtube'
                    ? 'YouTube Live'
                    : ev.platform === 'tiktok'
                    ? 'TikTok Live'
                    : 'Facebook Live'}
                </span>

                {ev.embedUrl ? (
                  <button
                    type="button"
                    onClick={() => setLoadedEmbeds((prev) => ({ ...prev, [ev.id]: true }))}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF8F2] text-[#006B3F] hover:bg-[#E8C962] text-xs font-bold shadow-md min-h-[44px]"
                  >
                    <Play className="w-4 h-4 fill-[#006B3F]" />
                    <span>{t.liveLoadStreamBtn}</span>
                  </button>
                ) : (
                  <a
                    href={ev.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FAF8F2] text-[#006B3F] hover:bg-[#E8C962] text-xs font-bold shadow-md min-h-[44px]"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>{t.liveOpenExternalBtn}</span>
                  </a>
                )}

                <span className="text-[10px] text-[#d6e3d9]">
                  {lang === 'om'
                    ? 'Sagalee malee / 3G qusataa'
                    : lang === 'am'
                    ? 'ያለ ራስ-ሰር ድምፅ · ለ3G ተስማሚ'
                    : 'No autoplay audio · 3G data saver'}
                </span>
              </div>
            </div>
          )}

          <div className="absolute top-2.5 left-2.5 z-10">{renderStateBadge(ev.liveState)}</div>
          <a
            href={ev.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute top-2.5 right-2.5 z-10 p-2 rounded-lg bg-black/55 hover:bg-black/75 text-white"
            title={t.liveOpenExternalBtn}
            aria-label={t.liveOpenExternalBtn}
          >
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>

        {/* Event Info + Supplier VERIFIED Badge + Featured Product */}
        <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-[#637267] mb-1">
                <span className="inline-flex items-center gap-1 font-mono-numbers">
                  <Calendar className="w-3.5 h-3.5 text-[#D4AF37]" />
                  {new Date(ev.scheduledAt).toLocaleString()}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (!firebaseUser || !isAuthVerified) {
                      onOpenPortal();
                      return;
                    }
                    setReportingEvent(ev);
                  }}
                  className="inline-flex items-center gap-1 text-[#768579] hover:text-[#991b1b] text-[11px] font-semibold"
                >
                  <Flag className="w-3 h-3" />
                  <span>{t.liveReportBtn}</span>
                </button>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-[#006B3F] font-display leading-snug">
                {ev.title}
              </h3>
              {ev.description && (
                <p className="text-xs text-[#5d6a60] mt-1 leading-relaxed line-clamp-3">
                  {ev.description}
                </p>
              )}
            </div>

            {/* Verified Supplier Profile Link (NO Phone / Email PII) */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF8F2] border border-[#eee8db] text-xs">
              <button
                type="button"
                onClick={() => setInspectSeller({ id: ev.supplierId, name: ev.supplierName })}
                className="text-left min-w-0 flex items-center gap-2 hover:underline"
              >
                <UserCheck className="w-4 h-4 text-[#006B3F] shrink-0" />
                <div className="min-w-0">
                  <div className="font-bold text-[#006B3F] truncate">{ev.supplierName}</div>
                  <div className="text-[11px] text-[#637267] flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#D4AF37]" />
                    <span>{ev.supplierTown}</span>
                  </div>
                </div>
              </button>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#EDF6F0] border border-[#b8dfc0] text-[#006B3F] text-[10px] font-bold shrink-0">
                <CheckCircle2 className="w-3 h-3" />
                <span>{t.verifiedBadgeLabel}</span>
              </span>
            </div>

            {/* Featured Product & Admin-Approved Price Only */}
            <div className="p-3 rounded-xl bg-[#f7fbf8] border border-[#d6ebd9] space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#2E8B57]">
                  {t.liveFeaturedProduct} ({ev.productCategory === 'basmati' ? 'Basmati KG' : 'Fresh'})
                </span>
                <span className="text-[10px] font-mono-numbers px-1.5 py-0.5 rounded bg-white border border-[#d6ebd9] text-[#006B3F] font-semibold">
                  {ev.salesUnit}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-[#006B3F] truncate">
                  {ev.productName}
                </div>
                {approvedPrice !== null ? (
                  <div className="font-mono-numbers font-bold text-[#006B3F] whitespace-nowrap">
                    {approvedPrice.toLocaleString('en-ET')} ETB/{ev.salesUnit}
                  </div>
                ) : (
                  <div className="px-2 py-0.5 rounded bg-[#fef8e6] border border-[#ebd08a] text-[#8a5d14] font-bold text-[11px] whitespace-nowrap">
                    Gatii gaafadhu
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <label className="text-[11px] text-[#4a574d] font-semibold shrink-0">
                  {t.quantity} ({ev.salesUnit}):
                </label>
                <input
                  type="number"
                  min={minQty}
                  value={qty}
                  onChange={(e) => {
                    const val = Math.max(minQty, Number(e.target.value) || minQty);
                    setQuantities((prev) => ({ ...prev, [ev.id]: val }));
                  }}
                  className="w-24 px-2.5 py-1 text-xs bg-white border border-[#cfc5b5] rounded-lg font-mono-numbers text-[#006B3F]"
                />
              </div>
            </div>
          </div>

          {/* CTA Buttons: Order Now + Order via WhatsApp + Remind Me */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleOrderNow(ev)}
                className="w-full py-2.5 px-3 bg-[#006B3F] hover:bg-[#005230] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#E8C962]" />
                <span>{t.liveOrderNowBtn}</span>
              </button>

              <button
                type="button"
                onClick={() => handleOrderWhatsApp(ev)}
                className="w-full py-2.5 px-3 bg-[#EDF6F0] hover:bg-[#dcf0df] border border-[#b8dfc0] text-[#006B3F] text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 min-h-[44px]"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#006B3F]" />
                <span>{t.liveOrderWhatsAppBtn}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={reminderBusyId === ev.id}
              onClick={() => handleToggleReminder(ev)}
              className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border min-h-[42px] transition-colors ${
                isReminded
                  ? 'bg-[#FCF7E8] border-[#D4AF37] text-[#7c5812]'
                  : 'bg-[#FAF8F2] hover:bg-[#f1ede4] border-[#d6cec0] text-[#006B3F]'
              }`}
            >
              {isReminded ? (
                <BellRing className="w-3.5 h-3.5 text-[#D4AF37]" />
              ) : (
                <Bell className="w-3.5 h-3.5 text-[#526054]" />
              )}
              <span>{isReminded ? t.liveRemindedBtn : t.liveRemindMeBtn}</span>
            </button>
          </div>
        </div>
      </article>
    );
  };

  const renderSection = (title: string, items: LiveEvent[], accentIcon: React.ReactNode) => (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-[#e5dfd2] pb-2.5">
        <div className="flex items-center gap-2">
          {accentIcon}
          <h2 className="text-lg sm:text-xl font-bold text-[#006B3F] font-display">{title}</h2>
        </div>
        <span className="text-xs font-mono-numbers font-bold px-2.5 py-0.5 rounded-lg bg-[#F3EFE4] text-[#006B3F]">
          {items.length}
        </span>
      </div>
      {items.length === 0 ? (
        <div className="p-8 bg-white rounded-2xl border border-[#DFD9CA] text-center text-xs text-[#6e7d72]">
          {t.liveEmptyMsg}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map(renderEventCard)}
        </div>
      )}
    </section>
  );

  return (
    <div className="py-8 sm:py-12 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Page Header Banner */}
      <div className="bg-gradient-to-br from-[#006B3F] to-[#1e4d2e] text-white rounded-3xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 text-[#E8C962] text-[11px] font-bold uppercase tracking-wider">
              <Radio className="w-3.5 h-3.5" />
              <span>Jimaa Hararge Live</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold font-display">{t.livePageTitle}</h1>
            <p className="text-xs sm:text-sm text-[#d6e3d9] leading-relaxed">
              {t.livePageSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <div className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs">
              <span className="text-[#E8C962] font-bold block font-mono-numbers text-base">
                {liveNowList.length}
              </span>
              <span className="text-[11px] text-[#d6e3d9]">{t.liveTabNow}</span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs">
              <span className="text-[#E8C962] font-bold block font-mono-numbers text-base">
                {upcomingList.length}
              </span>
              <span className="text-[11px] text-[#d6e3d9]">{t.liveTabUpcoming}</span>
            </div>
            <div className="px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs">
              <span className="text-[#E8C962] font-bold block font-mono-numbers text-base">
                {replaysList.length}
              </span>
              <span className="text-[11px] text-[#d6e3d9]">{t.liveTabReplays}</span>
            </div>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-[#EDF6F0] text-[#006B3F] border border-[#BBDAC6]'
              : 'bg-[#fef2f2] text-[#991b1b] border border-[#fecaca]'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Filter Tabs (Live now / Upcoming / Replays / My Reminders) */}
      <div className="flex items-center gap-1.5 overflow-x-auto p-1.5 bg-[#F3EFE4] rounded-2xl border border-[#DFD9CA]">
        {(
          [
            { id: 'ALL', label: `${t.liveFilterAll} (${events.length})` },
            { id: 'LIVE', label: `${t.liveTabNow} (${liveNowList.length})` },
            { id: 'UPCOMING', label: `${t.liveTabUpcoming} (${upcomingList.length})` },
            { id: 'REPLAY', label: `${t.liveTabReplays} (${replaysList.length})` },
            { id: 'REMINDERS', label: `${t.liveTabMyReminders} (${myReminderEvents.length})` },
          ] as { id: LiveSectionTab; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSectionTab(tab.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap min-h-[40px] transition-all ${
              sectionTab === tab.id
                ? 'bg-white text-[#006B3F] shadow-xs'
                : 'text-[#526054] hover:text-[#006B3F]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Main Content Area: Loading / Error / Sections */}
      {loading ? (
        <div className="py-20 text-center space-y-3 bg-white rounded-3xl border border-[#DFD9CA]">
          <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-[#637267]">{t.liveLoadingMsg}</p>
        </div>
      ) : errorMsg ? (
        <div className="p-8 bg-[#fef2f2] border border-[#fecaca] rounded-2xl text-center space-y-3 text-xs text-[#991b1b]">
          <AlertCircle className="w-6 h-6 mx-auto" />
          <p className="font-bold">{errorMsg}</p>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2 bg-[#006B3F] text-white font-bold rounded-xl"
          >
            Retry
          </button>
        </div>
      ) : sectionTab === 'ALL' ? (
        <div className="space-y-10">
          {renderSection(
            t.liveTabNow,
            liveNowList,
            <Radio className="w-5 h-5 text-[#991b1b]" />
          )}
          {renderSection(
            t.liveTabUpcoming,
            upcomingList,
            <Calendar className="w-5 h-5 text-[#D4AF37]" />
          )}
          {renderSection(
            t.liveTabReplays,
            replaysList,
            <Video className="w-5 h-5 text-[#2E8B57]" />
          )}
        </div>
      ) : sectionTab === 'LIVE' ? (
        renderSection(t.liveTabNow, liveNowList, <Radio className="w-5 h-5 text-[#991b1b]" />)
      ) : sectionTab === 'UPCOMING' ? (
        renderSection(
          t.liveTabUpcoming,
          upcomingList,
          <Calendar className="w-5 h-5 text-[#D4AF37]" />
        )
      ) : sectionTab === 'REPLAY' ? (
        renderSection(t.liveTabReplays, replaysList, <Video className="w-5 h-5 text-[#2E8B57]" />)
      ) : !firebaseUser || !isAuthVerified ? (
        <div className="p-8 bg-white rounded-2xl border border-[#DFD9CA] text-center space-y-3 text-xs">
          <Sparkles className="w-7 h-7 text-[#D4AF37] mx-auto" />
          <p className="font-bold text-[#006B3F]">
            {lang === 'om'
              ? 'Yaadachiisa kee ilaaluuf maaloo seeni.'
              : lang === 'am'
              ? 'የተቀመጡ ማስታወሻዎችን ለማየት እባክዎ ይግቡ።'
              : 'Sign in to view and manage your saved live event reminders.'}
          </p>
          <button
            type="button"
            onClick={onOpenPortal}
            className="px-5 py-2.5 bg-[#006B3F] text-white font-bold rounded-xl"
          >
            {t.signInBtn}
          </button>
        </div>
      ) : (
        renderSection(
          t.liveTabMyReminders,
          myReminderEvents,
          <BellRing className="w-5 h-5 text-[#D4AF37]" />
        )
      )}

      {/* Non-PII Seller Profile Modal */}
      {inspectSeller && (
        <SellerProfileModal
          lang={lang}
          sellerId={inspectSeller.id}
          sellerNameFallback={inspectSeller.name}
          onClose={() => setInspectSeller(null)}
        />
      )}

      {/* Moderation Report Modal */}
      {reportingEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setReportingEvent(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl border border-[#DFD9CA] p-5 sm:p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[#006B3F] font-display flex items-center gap-1.5">
                <Flag className="w-4 h-4 text-[#991b1b]" />
                <span>{t.liveReportBtn}</span>
              </h3>
              <button
                type="button"
                onClick={() => setReportingEvent(null)}
                className="p-1.5 rounded-lg hover:bg-[#F3EFE4] text-[#526054]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#637267]">
              Event: <strong className="text-[#006B3F]">{reportingEvent.title}</strong>
            </p>
            <form onSubmit={handleSubmitReport} className="space-y-3 text-xs">
              <textarea
                rows={4}
                required
                minLength={4}
                maxLength={500}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder={
                  lang === 'om'
                    ? 'Sababa gabaasaa barreessi (fakkeenyaaf linkii sobaa, oomisha dogoggoraa)...'
                    : lang === 'am'
                    ? 'የሪፖርቱን ምክንያት ይጻፉ...'
                    : 'Describe why this live event violates marketplace rules...'
                }
                className="w-full p-3 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
              />
              <div className="flex gap-2 justify-end">
                <button
                  type="button"
                  onClick={() => setReportingEvent(null)}
                  className="px-4 py-2 rounded-xl border border-[#d6cec0] font-bold text-[#4a574d]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={reportBusy}
                  className="px-4 py-2 rounded-xl bg-[#991b1b] hover:bg-[#7f1d1d] text-white font-bold disabled:opacity-50"
                >
                  {reportBusy ? '...' : t.liveReportBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
