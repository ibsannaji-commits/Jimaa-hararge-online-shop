import React, { useEffect, useState } from 'react';
import {
  LanguageCode,
  P2PChat,
  P2PEscrowRecord,
  P2PListing,
  P2POrder,
  P2POrderContactPII,
  P2PSellerRating,
  P2PUnit,
  RegistrationFeeSettings,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { translations } from '../utils/translations';
import { DEFAULT_REGISTRATION_SETTINGS, BUSINESS_CONFIG } from '../data/initialData';
import {
  fetchRegistrationSettings,
  validateProofImageFile,
} from '../services/marketplaceService';
import {
  buyerConfirmP2PDelivery,
  createP2PPlatformOrderAndEscrow,
  fetchConfirmedP2POrderContact,
  fetchP2PEscrowsForBuyer,
  fetchP2POrdersForBuyer,
  fetchPublicP2PListings,
  fetchPublicP2PRatings,
  getP2PStatusLabel,
  submitP2PSellerRating,
  submitP2PSellerReport,
} from '../services/p2pService';
import {
  linkOrderToP2PChat,
  startOrGetP2PChat,
  subscribeMyP2PChats,
} from '../services/coinChatService';
import { P2PChatModal } from './P2PChatModal';
import { SellerProfileModal } from './SellerProfileModal';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Flag,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Star,
  Upload,
  X,
} from 'lucide-react';

interface P2PMarketplacePageProps {
  lang: LanguageCode;
  onOpenPortal: () => void;
  onOpenBuyCoins?: () => void;
}

export const P2PMarketplacePage: React.FC<P2PMarketplacePageProps> = ({
  lang,
  onOpenPortal,
  onOpenBuyCoins,
}) => {
  const t = translations[lang];
  const { firebaseUser, profile, isAccountActive } = useAuth();

  const [listings, setListings] = useState<P2PListing[]>([]);
  const [ratings, setRatings] = useState<P2PSellerRating[]>([]);
  const [myOrders, setMyOrders] = useState<P2POrder[]>([]);
  const [myEscrows, setMyEscrows] = useState<P2PEscrowRecord[]>([]);
  const [confirmedContacts, setConfirmedContacts] = useState<Record<string, P2POrderContactPII>>({});
  const [regSettings, setRegSettings] = useState<RegistrationFeeSettings>(DEFAULT_REGISTRATION_SETTINGS);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<'all' | P2PUnit>('all');

  // Checkout Modal State
  const [checkoutListing, setCheckoutListing] = useState<P2PListing | null>(null);
  const [orderQty, setOrderQty] = useState('1');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState(BUSINESS_CONFIG.subcities[0]);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'telebirr' | 'cbe' | 'bank_transfer'>('telebirr');
  const [buyerTxId, setBuyerTxId] = useState('');
  const [buyerPaymentDate, setBuyerPaymentDate] = useState(() => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  });
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [copiedTelebirr, setCopiedTelebirr] = useState(false);

  // Rating State
  const [ratingTargetOrder, setRatingTargetOrder] = useState<P2POrder | null>(null);
  const [ratingScore, setRatingScore] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  // Report State
  const [reportTarget, setReportTarget] = useState<{
    sellerId: string;
    sellerName: string;
    listingId?: string;
    orderId?: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('');

  // Phase 7: Paid P2P Chat State
  const [myChats, setMyChats] = useState<P2PChat[]>([]);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [pendingDealChat, setPendingDealChat] = useState<P2PChat | null>(null);
  const [sellerModalTarget, setSellerModalTarget] = useState<{ uid: string; name: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [pubListings, pubRatings, settings] = await Promise.all([
        fetchPublicP2PListings(),
        fetchPublicP2PRatings(),
        fetchRegistrationSettings(),
      ]);
      setListings(pubListings);
      setRatings(pubRatings);
      setRegSettings(settings);

      if (firebaseUser && profile && isAccountActive) {
        const [ords, escs] = await Promise.all([
          fetchP2POrdersForBuyer(firebaseUser.uid),
          fetchP2PEscrowsForBuyer(firebaseUser.uid),
        ]);
        setMyOrders(ords);
        setMyEscrows(escs);

        // Fetch contact PII ONLY for confirmed+ orders
        const confirmed = ords.filter((o) =>
          ['CONFIRMED_ESCROW_HELD', 'DELIVERED_BY_SELLER', 'COMPLETED_BY_BUYER', 'PAYOUT_COMPLETED'].includes(
            o.status
          )
        );
        const contactMap: Record<string, P2POrderContactPII> = {};
        await Promise.all(
          confirmed.map(async (o) => {
            const c = await fetchConfirmedP2POrderContact(o.id);
            if (c) contactMap[o.id] = c;
          })
        );
        setConfirmedContacts(contactMap);
      } else {
        setMyOrders([]);
        setMyEscrows([]);
        setConfirmedContacts({});
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load P2P marketplace.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [firebaseUser?.uid, isAccountActive]);

  useEffect(() => {
    if (profile?.pii?.phone && !buyerPhone) {
      setBuyerPhone(profile.pii.phone);
    }
  }, [profile?.pii?.phone]);

  useEffect(() => {
    if (!firebaseUser || !isAccountActive) {
      setMyChats([]);
      return;
    }
    const unsub = subscribeMyP2PChats(firebaseUser.uid, setMyChats);
    return () => unsub();
  }, [firebaseUser?.uid, isAccountActive]);

  const confirmedOrderIdsByListing: Record<string, string> = {};
  myOrders.forEach((o) => {
    if (
      ['CONFIRMED_ESCROW_HELD', 'DELIVERED_BY_SELLER', 'COMPLETED_BY_BUYER', 'PAYOUT_COMPLETED'].includes(
        o.status
      )
    ) {
      confirmedOrderIdsByListing[o.listingId] = o.id;
    }
  });

  const unreadChatsTotal = myChats.reduce((sum, ch) => {
    if (!firebaseUser) return sum;
    return sum + (ch.buyerId === firebaseUser.uid ? ch.unreadByBuyer : ch.unreadBySeller);
  }, 0);

  const handleOpenChatWithSeller = async (listing: P2PListing) => {
    if (!firebaseUser || !profile || !isAccountActive) {
      onOpenPortal();
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const chat = await startOrGetP2PChat({
        listing,
        buyerUid: firebaseUser.uid,
        buyerName: profile.account.displayName,
        hasConfirmedOrder: Boolean(confirmedOrderIdsByListing[listing.id]),
      });
      setActiveChatId(chat.id);
      setChatModalOpen(true);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to open P2P chat.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateOrderFromChat = (chat: P2PChat) => {
    const found = listings.find((l) => l.id === chat.listingId);
    if (!found || found.quantity <= 0) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Oomishni kun yeroo ammaa hin argamu ykn dhumateera.'
            : lang === 'am'
            ? 'ይህ ምርት በአሁኑ ጊዜ የለም ወይም ተሽጦ አልቋል።'
            : 'This listing is currently unavailable or sold out.',
      });
      setChatModalOpen(false);
      return;
    }
    setPendingDealChat(chat);
    setChatModalOpen(false);
    handleOpenCheckout(found);
  };

  const getSellerRatingSummary = (sellerId: string) => {
    const list = ratings.filter((r) => r.sellerId === sellerId);
    if (list.length === 0) return { avg: 0, count: 0 };
    const sum = list.reduce((acc, r) => acc + r.rating, 0);
    return { avg: Number((sum / list.length).toFixed(1)), count: list.length };
  };

  const filteredListings = listings.filter((l) => {
    if (unitFilter !== 'all' && l.unit !== unitFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const hay = `${l.title} ${l.sellerName} ${l.location} ${l.description || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const handleOpenCheckout = (listing: P2PListing) => {
    setNotice(null);
    setCheckoutListing(listing);
    setOrderQty('1');
    setBuyerTxId('');
    setProofFile(null);
    setProofPreviewUrl('');
    setDeliveryLocation(listing.location || BUSINESS_CONFIG.subcities[0]);
  };

  const handleSelectProof = (file: File | null) => {
    if (!file) {
      setProofFile(null);
      setProofPreviewUrl('');
      return;
    }
    try {
      validateProofImageFile(file);
      setProofFile(file);
      setProofPreviewUrl(URL.createObjectURL(file));
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Invalid screenshot.' });
    }
  };

  const handlePlaceEscrowOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutListing || !firebaseUser || !profile) return;
    if (!proofFile) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Maaloo suuraa ragaa kaffaltii olkaa’i.'
            : lang === 'am'
            ? 'እባክዎ የክፍያ ደረሰኝ ስክሪንሾት ይስቀሉ።'
            : 'Please upload your escrow payment screenshot proof.',
      });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const res = await createP2PPlatformOrderAndEscrow({
        listing: checkoutListing,
        buyerId: firebaseUser.uid,
        buyerName: profile.account.displayName,
        buyerPhone: buyerPhone.trim(),
        deliveryLocation,
        deliveryAddress,
        deliveryNotes,
        quantity: Number(orderQty),
        paymentMethod,
        buyerTxId,
        buyerPaymentDate,
        screenshotFile: proofFile,
      });

      if (pendingDealChat && pendingDealChat.listingId === checkoutListing.id) {
        await linkOrderToP2PChat({
          chat: pendingDealChat,
          orderId: res.order.id,
          orderCode: res.order.orderCode,
          hasConfirmedOrder: false,
          actorUid: firebaseUser.uid,
          actorName: profile.account.displayName,
        });
        setPendingDealChat(null);
      }

      setCheckoutListing(null);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? `Ajajni P2P (${res.order.orderCode}) fi kaffaltiin Escrow galmaa’aniiru! Admin mirkaneessuu eegaa jira.`
            : lang === 'am'
            ? `የP2P ትዕዛዝ (${res.order.orderCode}) እና የኤስክሮ ክፍያ ተመዝግቧል! የአስተዳዳሪ ማረጋገጫ በመጠበቅ ላይ ነው።`
            : `Order ${res.order.orderCode} placed! Platform holds payment in escrow pending Admin verification.`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to place P2P order.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelivery = async (order: P2POrder, escrow: P2PEscrowRecord) => {
    if (!firebaseUser || !profile) return;
    setBusy(true);
    setNotice(null);
    try {
      await buyerConfirmP2PDelivery({
        order,
        escrow,
        buyerUid: firebaseUser.uid,
        buyerName: profile.account.displayName,
      });
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? `Mirkaneessiteetta (${order.orderCode})! Admin kaffaltii gurguraaf gadi lakkisa.`
            : lang === 'am'
            ? `መቀበልዎን አረጋግጠዋል (${order.orderCode})! አስተዳዳሪው ክፍያውን ለሻጭ ይለቃል።`
            : `Delivery confirmed for ${order.orderCode}! Super Admin can now release seller payout.`,
      });
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Confirmation failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingTargetOrder || !firebaseUser || !profile) return;
    setBusy(true);
    setNotice(null);
    try {
      await submitP2PSellerRating({
        order: ratingTargetOrder,
        buyerId: firebaseUser.uid,
        buyerName: profile.account.displayName,
        rating: ratingScore,
        comment: ratingComment,
      });
      setRatingTargetOrder(null);
      setRatingScore(5);
      setRatingComment('');
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Madaalliin kee galmaa’eera!'
            : lang === 'am'
            ? 'ደረጃዎ ተመዝግቧል!'
            : 'Thank you! Your seller rating has been published.',
      });
      await loadData();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Rating submission failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportTarget || !firebaseUser || !profile) return;
    setBusy(true);
    setNotice(null);
    try {
      await submitP2PSellerReport({
        reporterId: firebaseUser.uid,
        reporterName: profile.account.displayName,
        sellerId: reportTarget.sellerId,
        sellerName: reportTarget.sellerName,
        listingId: reportTarget.listingId,
        orderId: reportTarget.orderId,
        reason: reportReason,
      });
      setReportTarget(null);
      setReportReason('');
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Gabaasni kee Admin bira gaheera.'
            : lang === 'am'
            ? 'ሪፖርትዎ ለአስተዳዳሪ ተልኳል።'
            : 'Report submitted privately for Super Admin review.',
      });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to submit report.' });
    } finally {
      setBusy(false);
    }
  };

  const copyTelebirrNumber = () => {
    const clean = regSettings.telebirrNumber.replace(/\s+/g, '');
    navigator.clipboard.writeText(clean);
    setCopiedTelebirr(true);
    setTimeout(() => setCopiedTelebirr(false), 2000);
  };

  return (
    <section className="py-6 sm:py-10 px-3 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8 pb-24 md:pb-12">
      {/* P2P Header Banner */}
      <div className="bg-gradient-to-br from-[#006B3F] to-[#1e4b30] text-white rounded-3xl p-5 sm:p-8 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/10 border border-white/15 text-[11px] font-bold text-[#E8C962]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t.p2pPlatformOnlyBadge}</span>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {firebaseUser && isAccountActive && (
              <button
                type="button"
                onClick={() => {
                  setActiveChatId(null);
                  setChatModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold transition-colors min-h-[40px] flex items-center gap-1.5"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#E8C962]" />
                <span>
                  {lang === 'om' ? 'Chaatii P2P' : lang === 'am' ? 'P2P ውይይት' : 'My P2P Chats'} ({myChats.length})
                </span>
                {unreadChatsTotal > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-[#E8C962] text-[#006B3F] text-[10px] font-mono-numbers">
                    {unreadChatsTotal}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPortal}
              className="px-3.5 py-2 rounded-xl bg-[#E8C962] text-[#006B3F] text-xs font-bold hover:bg-[#e5c57f] transition-colors min-h-[40px]"
            >
              {lang === 'om'
                ? 'Akka Gurguraa P2P Galmaa’i'
                : lang === 'am'
                ? 'P2P ሻጭ ሆነው ይመዝገቡ'
                : 'Sell on P2P (Peer Seller Portal)'}
            </button>
          </div>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold font-display">{t.p2pTitle}</h1>
          <p className="text-xs sm:text-sm text-[#d6e3d9] mt-1.5 max-w-3xl leading-relaxed">
            {t.p2pSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-[#E8C962] bg-black/20 rounded-xl px-3.5 py-2.5 border border-white/10">
          <Lock className="w-3.5 h-3.5 shrink-0" />
          <span>{t.p2pNoPhoneNotice}</span>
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

      {errorMsg && (
        <div className="p-4 rounded-xl bg-[#fef2f2] text-[#991b1b] border border-[#fecaca] text-xs flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1.5 bg-white border border-[#fecaca] rounded-lg font-bold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Search & Unit Filters */}
      <div className="bg-white rounded-2xl border border-[#DFD9CA] p-3.5 sm:p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6e7d72] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              lang === 'om'
                ? 'Oomisha P2P, bakka ykn gurguraa barbaadi...'
                : lang === 'am'
                ? 'የP2P ምርት፣ ቦታ ወይም ሻጭ ይፈልጉ...'
                : 'Search P2P product, location, or seller...'
            }
            className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8F2] border border-[#d6cec0] rounded-xl min-h-[42px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(['all', 'firii', 'kg', 'piece'] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => setUnitFilter(u)}
              className={`px-3 py-2 rounded-xl font-bold border min-h-[40px] capitalize ${
                unitFilter === u
                  ? 'bg-[#006B3F] text-white border-[#006B3F]'
                  : 'bg-[#FAF8F2] text-[#4a574d] border-[#d6cec0]'
              }`}
            >
              {u === 'all' ? (lang === 'om' ? 'Hunda' : lang === 'am' ? 'ሁሉም' : 'All Units') : u}
            </button>
          ))}
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="p-2 rounded-xl bg-[#F3EFE4] border border-[#d6cec0] text-[#006B3F] min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Refresh P2P Listings"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Approved Listings Grid */}
      {loading ? (
        <div className="py-16 text-center">
          <div className="w-8 h-8 border-3 border-[#006B3F] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-xs text-[#637267]">
            {lang === 'om'
              ? 'Tarree P2P fe’aa jira...'
              : lang === 'am'
              ? 'የP2P ዝርዝሮችን በመጫን ላይ...'
              : 'Loading P2P marketplace...'}
          </p>
        </div>
      ) : filteredListings.length === 0 ? (
        <div className="p-10 bg-white rounded-2xl border border-[#DFD9CA] text-center space-y-2">
          <ShoppingBag className="w-8 h-8 text-[#9ca89e] mx-auto" />
          <p className="text-sm font-bold text-[#006B3F]">
            {lang === 'om'
              ? 'Ammatti oomishni P2P mirkanaa’e hin jiru.'
              : lang === 'am'
              ? 'በአሁኑ ጊዜ የጸደቁ የP2P ምርቶች የሉም።'
              : 'No Admin-approved P2P listings available yet.'}
          </p>
          <p className="text-xs text-[#6e7d72]">
            {lang === 'om'
              ? 'Gurgurtoonni P2P gatii erga dhiyeessanii Admin mirkaneessuun asitti mul’ata.'
              : lang === 'am'
              ? 'የP2P ሻጮች ዋጋ ካቀረቡና አስተዳዳሪው ካጸደቀ በኋላ እዚህ ይታያሉ።'
              : 'Listings appear here immediately once a verified Peer Seller submits and Super Admin approves the price.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {filteredListings.map((item) => {
            const sellerStats = getSellerRatingSummary(item.sellerId);
            const isOwnListing = firebaseUser?.uid === item.sellerId;
            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-[#DFD9CA] overflow-hidden shadow-xs flex flex-col justify-between"
              >
                <div>
                  {/* Photo Header */}
                  <div className="relative h-48 bg-[#f1ede4]">
                    <img
                      src={item.photos[0]}
                      alt={item.title}
                      loading="lazy" decoding="async"
                      className="w-full h-full object-cover"
                    />
                    {item.photos.length > 1 && (
                      <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/65 text-white text-[10px] font-bold">
                        +{item.photos.length - 1} photos
                      </span>
                    )}
                    <span className="absolute top-2 left-2 px-2 py-1 rounded-lg bg-[#EDF6F0] text-[#006B3F] border border-[#BBDAC6] text-[10px] font-bold">
                      Admin Approved Price
                    </span>
                  </div>

                  {/* Body */}
                  <div className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-base font-bold text-[#006B3F] font-display leading-snug">
                        {item.title}
                      </h2>
                      <span className="px-2 py-0.5 rounded bg-[#F3EFE4] font-bold uppercase text-[10px] text-[#006B3F] shrink-0">
                        {item.unit}
                      </span>
                    </div>

                    {item.description && (
                      <p className="text-[#5d6a60] line-clamp-2 leading-relaxed">{item.description}</p>
                    )}

                    {/* Approved Price + Qty */}
                    <div className="p-3 rounded-xl bg-[#FAF8F2] border border-[#eee8db] flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-[#6e7d72] block">
                          {lang === 'om' ? 'Gatii Mirkanaa’e' : lang === 'am' ? 'የጸደቀ ዋጋ' : 'Approved Price'}
                        </span>
                        <span className="text-lg font-bold font-mono-numbers text-[#006B3F]">
                          {item.approvedPrice!.toLocaleString('en-ET')} ETB
                          <span className="text-xs font-normal text-[#5d6a60]"> / {item.unit}</span>
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] uppercase font-bold text-[#6e7d72] block">
                          {lang === 'om' ? 'Hafe' : lang === 'am' ? 'ቀሪ ብዛት' : 'Available'}
                        </span>
                        <span className="font-mono-numbers font-bold text-[#006B3F]">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                    </div>

                    {/* Seller & Location (NO direct phone!) */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[#4a574d]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <MapPin className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                        <span className="truncate font-semibold">{item.location}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 font-bold text-[#006B3F]">
                        <Star className="w-3.5 h-3.5 text-[#D4AF37] fill-[#D4AF37]" />
                        <span>{sellerStats.count > 0 ? `${sellerStats.avg} (${sellerStats.count})` : 'New Seller'}</span>
                      </div>
                    </div>

                    <div className="text-[11px] text-[#6e7d72] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSellerModalTarget({ uid: item.sellerId, name: item.sellerName })
                        }
                        className="truncate text-left hover:underline font-semibold text-[#006B3F]"
                      >
                        Seller: <strong className="text-[#006B3F]">{item.sellerName}</strong> →
                      </button>
                      <span className="text-[10px] italic">Phone locked until order confirmation</span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="p-4 pt-0 flex flex-wrap items-center gap-2">
                  {isOwnListing ? (
                    <span className="flex-1 py-2.5 text-center text-xs font-bold rounded-xl bg-[#F3EFE4] text-[#5d6a60]">
                      Your Listing
                    </span>
                  ) : item.quantity <= 0 ? (
                    <span className="flex-1 py-2.5 text-center text-xs font-bold rounded-xl bg-[#fef2f2] text-[#991b1b]">
                      Sold Out
                    </span>
                  ) : !firebaseUser || !isAccountActive ? (
                    <button
                      type="button"
                      onClick={onOpenPortal}
                      className="flex-1 py-2.5 px-3 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl min-h-[44px]"
                    >
                      {lang === 'om'
                        ? 'Bituuf Seeni (Portal)'
                        : lang === 'am'
                        ? 'ለመግዛት ይግቡ (Portal)'
                        : 'Sign In / Activate to Order'}
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenCheckout(item)}
                        className="flex-1 py-2.5 px-3 text-xs font-bold text-white bg-[#006B3F] hover:bg-[#005230] rounded-xl min-h-[44px]"
                      >
                        {lang === 'om'
                          ? 'Ajaja & Kaffaltii Escrow'
                          : lang === 'am'
                          ? 'በመድረኩ ይዘዙ (Escrow)'
                          : 'Order on Platform'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOpenChatWithSeller(item)}
                        className="py-2.5 px-3 text-xs font-bold text-[#006B3F] bg-[#FCF7E8] hover:bg-[#f7ecd2] border border-[#D4AF37] rounded-xl min-h-[44px] flex items-center gap-1.5"
                      >
                        <MessageSquare className="w-3.5 h-3.5 text-[#8A6D1B]" />
                        <span>{t.chatSellerBtn}</span>
                      </button>
                    </>
                  )}

                  {firebaseUser && isAccountActive && !isOwnListing && (
                    <button
                      type="button"
                      onClick={() =>
                        setReportTarget({
                          sellerId: item.sellerId,
                          sellerName: item.sellerName,
                          listingId: item.id,
                        })
                      }
                      className="p-2.5 rounded-xl border border-[#f0c4c4] text-[#991b1b] hover:bg-[#fef2f2] min-h-[44px] min-w-[44px] flex items-center justify-center"
                      title="Report Seller"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Buyer's Own P2P Orders & Escrow Tracker */}
      {firebaseUser && isAccountActive && (
        <div className="bg-white rounded-2xl border border-[#DFD9CA] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#006B3F] font-display flex items-center gap-2">
                <Package className="w-5 h-5 text-[#2E8B57]" />
                <span>
                  {lang === 'om'
                    ? `Ajajoota P2P fi Escrow Keetii (${myOrders.length})`
                    : lang === 'am'
                    ? `የእርስዎ የP2P ትዕዛዞች እና ኤስክሮ (${myOrders.length})`
                    : `My P2P Purchases & Escrow (${myOrders.length})`}
                </span>
              </h2>
              <p className="text-xs text-[#637267]">
                {lang === 'om'
                  ? 'Hanga meeshaan si gahutti kaffaltiin platform keessatti eegama. Yoo gahuu mirkaneessite gurguraaf kaffalama.'
                  : lang === 'am'
                  ? 'ምርቱ እስኪደርስዎ ድረስ ክፍያው በመድረኩ በኤስክሮ ይጠበቃል። መድረሱን ሲያረጋግጡ ለሻጩ ይለቀቃል።'
                  : 'Funds remain safely held by the platform until delivery is confirmed.'}
              </p>
            </div>
          </div>

          {myOrders.length === 0 ? (
            <p className="text-xs text-[#6e7d72]">
              {lang === 'om'
                ? 'Hanga ammaatti ajaja P2P hin goone.'
                : lang === 'am'
                ? 'እስካሁን ምንም የP2P ትዕዛዝ አላስገቡም።'
                : 'You have not placed any P2P platform orders yet.'}
            </p>
          ) : (
            <div className="space-y-3">
              {myOrders.map((ord) => {
                const escrow = myEscrows.find((e) => e.orderId === ord.id);
                const contact = confirmedContacts[ord.id];
                const isConfirmedOrLater = [
                  'CONFIRMED_ESCROW_HELD',
                  'DELIVERED_BY_SELLER',
                  'COMPLETED_BY_BUYER',
                  'PAYOUT_COMPLETED',
                ].includes(ord.status);

                return (
                  <div
                    key={ord.id}
                    className="p-4 rounded-xl bg-[#FAF8F2] border border-[#e6dfd1] text-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-numbers font-bold text-sm text-[#006B3F]">
                          {ord.orderCode}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#EDF6F0] text-[#006B3F] font-bold text-[11px]">
                          {getP2PStatusLabel(ord.status, lang)}
                        </span>
                        {escrow && (
                          <span className="px-2 py-0.5 rounded bg-white border border-[#d6cec0] font-mono-numbers text-[10px]">
                            Escrow: {escrow.escrowStatus}
                          </span>
                        )}
                      </div>
                      <span className="font-mono-numbers font-bold text-sm text-[#006B3F]">
                        {ord.totalAmount.toLocaleString('en-ET')} ETB
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[#4a574d]">
                      <div>
                        Item:{' '}
                        <strong className="text-[#006B3F]">
                          {ord.productTitle} ({ord.quantity} {ord.unit})
                        </strong>
                      </div>
                      <div>
                        Seller: <strong className="text-[#006B3F]">{ord.sellerName}</strong>
                      </div>
                      <div>
                        Location: <strong>{ord.location}</strong>
                      </div>
                    </div>

                    {/* Phone visibility strictly gated by order confirmation */}
                    {isConfirmedOrLater && contact ? (
                      <div className="p-2.5 rounded-lg bg-[#EDF6F0] border border-[#BBDAC6] text-[#006B3F] flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Confirmed Seller Contact:</strong>{' '}
                          <span className="font-mono-numbers">
                            {contact.sellerPhone || 'Admin coordinating delivery'}
                          </span>
                        </span>
                        <span className="font-mono-numbers">Your Phone: {contact.buyerPhone}</span>
                      </div>
                    ) : (
                      <div className="p-2.5 rounded-lg bg-white border border-[#e6dfd1] text-[#6e7d72] flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                        <span>
                          Direct phone numbers remain hidden until Super Admin confirms your escrow payment.
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {ord.status === 'DELIVERED_BY_SELLER' && escrow && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleConfirmDelivery(ord, escrow)}
                          className="px-4 py-2 bg-[#006B3F] hover:bg-[#005230] text-white font-bold rounded-xl min-h-[40px]"
                        >
                          {lang === 'om'
                            ? 'Meeshaan Na Gaheera (Mirkaneessi)'
                            : lang === 'am'
                            ? 'እቃው ደርሶኛል (አረጋግጥ)'
                            : 'Confirm Delivery Received'}
                        </button>
                      )}

                      {['COMPLETED_BY_BUYER', 'PAYOUT_COMPLETED'].includes(ord.status) &&
                        !ord.ratedByBuyer && (
                          <button
                            type="button"
                            onClick={() => {
                              setRatingTargetOrder(ord);
                              setRatingScore(5);
                              setRatingComment('');
                            }}
                            className="px-3.5 py-2 bg-[#FCF7E8] border border-[#D4AF37] text-[#8A6D1B] font-bold rounded-xl flex items-center gap-1.5 min-h-[40px]"
                          >
                            <Star className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'om'
                                ? 'Gurguraa Madaali'
                                : lang === 'am'
                                ? 'ለሻጩ ደረጃ ይስጡ'
                                : 'Rate Seller'}
                            </span>
                          </button>
                        )}

                      {ord.ratedByBuyer && (
                        <span className="px-2.5 py-1 rounded bg-[#EDF6F0] text-[#006B3F] font-bold">
                          ✓ Seller Rated
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setReportTarget({
                            sellerId: ord.sellerId,
                            sellerName: ord.sellerName,
                            listingId: ord.listingId,
                            orderId: ord.id,
                          })
                        }
                        className="px-3 py-2 rounded-xl border border-[#f0c4c4] text-[#991b1b] font-bold flex items-center gap-1 min-h-[40px]"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ON-PLATFORM P2P ORDER & ESCROW CHECKOUT MODAL */}
      {checkoutListing && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => {
            setCheckoutListing(null);
            setPendingDealChat(null);
          }}
        >
          <div
            className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#eee8db]">
              <div>
                <span className="text-[10px] font-bold uppercase text-[#8A6D1B]">
                  On-Platform Escrow Checkout
                </span>
                <h2 className="text-lg font-bold text-[#006B3F] font-display">
                  {checkoutListing.title}
                </h2>
                <p className="text-xs text-[#637267]">
                  Seller: {checkoutListing.sellerName} · Approved Price:{' '}
                  <strong className="font-mono-numbers text-[#006B3F]">
                    {checkoutListing.approvedPrice?.toLocaleString('en-ET')} ETB/{checkoutListing.unit}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCheckoutListing(null);
                  setPendingDealChat(null);
                }}
                className="p-2 rounded-full bg-[#F3EFE4] text-[#006B3F]"
                aria-label="Close checkout"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePlaceEscrowOrder} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#006B3F] mb-1">
                    Quantity ({checkoutListing.unit}) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max={checkoutListing.quantity}
                    step="0.5"
                    required
                    value={orderQty}
                    onChange={(e) => setOrderQty(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-[#EDF6F0] border border-[#BBDAC6] flex flex-col justify-center">
                  <span className="text-[10px] font-bold uppercase text-[#006B3F]">Escrow Total</span>
                  <span className="text-base font-bold font-mono-numbers text-[#006B3F]">
                    {(
                      (Number(orderQty) || 0) * Number(checkoutListing.approvedPrice || 0)
                    ).toLocaleString('en-ET')}{' '}
                    ETB
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#006B3F] mb-1">
                    Your Phone (Hidden until confirmed) *
                  </label>
                  <input
                    type="tel"
                    required
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    placeholder="09..."
                    className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#006B3F] mb-1">Delivery Area *</label>
                  <input
                    type="text"
                    required
                    value={deliveryLocation}
                    onChange={(e) => setDeliveryLocation(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#006B3F] mb-1">
                  Exact Landmark / Drop-off Address *
                </label>
                <input
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Subcity / street / landmark"
                  className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                />
              </div>

              {/* Platform Escrow Account Box */}
              <div className="p-3 rounded-xl bg-[#FCF7E8] border border-[#D4AF37] flex items-center justify-between gap-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#8A6D1B]">
                    Pay Into Platform Escrow Account:
                  </div>
                  <div className="text-sm font-bold font-mono-numbers text-[#006B3F]">
                    Telebirr {regSettings.telebirrNumber} · {regSettings.telebirrAccountName}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copyTelebirrNumber}
                  className="px-3 py-1.5 bg-[#006B3F] text-white rounded-lg font-bold flex items-center gap-1 shrink-0"
                >
                  {copiedTelebirr ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedTelebirr ? t.copiedText : 'Copy'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-[#006B3F] mb-1">Method *</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as 'telebirr' | 'cbe' | 'bank_transfer')}
                    className="w-full px-2.5 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                  >
                    <option value="telebirr">Telebirr</option>
                    <option value="cbe">CBE</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#006B3F] mb-1">Transaction ID *</label>
                  <input
                    type="text"
                    required
                    value={buyerTxId}
                    onChange={(e) => setBuyerTxId(e.target.value)}
                    placeholder="e.g. TXN12345"
                    className="w-full px-2.5 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#006B3F] mb-1">Payment Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={buyerPaymentDate}
                    onChange={(e) => setBuyerPaymentDate(e.target.value)}
                    className="w-full px-2 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl font-mono-numbers"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center justify-between gap-2 p-3 bg-[#FAF8F2] border border-dashed border-[#D4AF37] rounded-xl cursor-pointer">
                  <span className="flex items-center gap-2 font-semibold text-[#006B3F] truncate">
                    <Upload className="w-4 h-4 text-[#8A6D1B] shrink-0" />
                    <span className="truncate">
                      {proofFile
                        ? `${proofFile.name} (${(proofFile.size / 1024).toFixed(0)} KB)`
                        : 'Upload Payment Receipt Screenshot (Image ≤ 5 MB) *'}
                    </span>
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={(e) => handleSelectProof(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                {proofPreviewUrl && (
                  <img
                    src={proofPreviewUrl}
                    alt="Escrow receipt preview"
                    className="mt-2 max-h-32 rounded-xl border border-[#d6cec0] object-contain"
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-[#006B3F] mb-1">Delivery Notes</label>
                <input
                  type="text"
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Optional time/dropoff instructions"
                  className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 bg-[#006B3F] hover:bg-[#005230] text-white font-bold rounded-xl min-h-[44px] disabled:opacity-50"
              >
                {busy ? 'Submitting...' : 'Submit P2P Escrow Order'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* RATE SELLER MODAL */}
      {ratingTargetOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setRatingTargetOrder(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#006B3F] font-display">
                Rate {ratingTargetOrder.sellerName}
              </h3>
              <button
                type="button"
                onClick={() => setRatingTargetOrder(null)}
                className="p-1.5 rounded-full bg-[#F3EFE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitRating} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#006B3F] mb-1.5">Star Rating *</label>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingScore(star)}
                      className={`p-2 rounded-xl border ${
                        ratingScore >= star
                          ? 'bg-[#FCF7E8] border-[#D4AF37] text-[#D4AF37]'
                          : 'bg-[#FAF8F2] border-[#d6cec0] text-[#9ca89e]'
                      }`}
                    >
                      <Star className={`w-5 h-5 ${ratingScore >= star ? 'fill-[#D4AF37]' : ''}`} />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-[#006B3F] mb-1">Review Comment</label>
                <textarea
                  rows={3}
                  value={ratingComment}
                  onChange={(e) => setRatingComment(e.target.value)}
                  placeholder="Share product quality & delivery experience..."
                  className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 bg-[#006B3F] text-white font-bold rounded-xl min-h-[42px]"
              >
                {busy ? 'Saving...' : 'Submit Rating'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REPORT SELLER MODAL */}
      {reportTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          onClick={() => setReportTarget(null)}
        >
          <div
            className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#991b1b] font-display">
                Report {reportTarget.sellerName}
              </h3>
              <button
                type="button"
                onClick={() => setReportTarget(null)}
                className="p-1.5 rounded-full bg-[#F3EFE4]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#006B3F] mb-1">
                  Reason for reporting to Super Admin *
                </label>
                <textarea
                  rows={3}
                  required
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Describe misleading photo, quality issue, off-platform contact attempt, or non-delivery..."
                  className="w-full px-3 py-2 bg-[#FAF8F2] border border-[#d6cec0] rounded-xl"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 bg-[#991b1b] text-white font-bold rounded-xl min-h-[42px]"
              >
                {busy ? 'Submitting...' : 'Submit Private Report'}
              </button>
            </form>
          </div>
        </div>
      )}
      {/* PAID P2P CHAT DRAWER / MODAL */}
      {chatModalOpen && (
        <P2PChatModal
          lang={lang}
          initialChatId={activeChatId}
          confirmedOrderIdsByListing={confirmedOrderIdsByListing}
          onClose={() => setChatModalOpen(false)}
          onOpenBuyCoins={() => {
            setChatModalOpen(false);
            onOpenBuyCoins?.();
          }}
          onCreateOrderFromChat={handleCreateOrderFromChat}
        />
      )}
      {/* PUBLIC SELLER PROFILE MODAL */}
      {sellerModalTarget && (
        <SellerProfileModal
          lang={lang}
          sellerId={sellerModalTarget.uid}
          sellerNameFallback={sellerModalTarget.name}
          onClose={() => setSellerModalTarget(null)}
        />
      )}
    </section>
  );
};
