import React, { useEffect, useState } from 'react';
import {
  LanguageCode,
  P2PChat,
  P2PEscrowRecord,
  P2PListing,
  P2POrder,
  P2POrderContactPII,
  P2PSellerRating,
  P2PSettings,
  P2PUnit,
} from '../types';
import { BUSINESS_CONFIG, DEFAULT_P2P_SETTINGS } from '../data/initialData';
import {
  createP2PListing,
  fetchConfirmedP2POrderContact,
  fetchP2PEscrowsForSeller,
  fetchP2POrdersForSeller,
  fetchP2PSettings,
  fetchPublicP2PRatings,
  fetchSellerOwnP2PListings,
  getP2PStatusLabel,
  sellerDeleteP2PListing,
  sellerMarkP2PDelivered,
  sellerUpdateP2PListingStatusOrQty,
  uploadP2PListingPhoto,
} from '../services/p2pService';
import { subscribeMyP2PChats } from '../services/coinChatService';
import { P2PChatModal } from './P2PChatModal';
import { translations } from '../utils/translations';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Lock,
  MessageSquare,
  Package,
  Plus,
  RefreshCw,
  ShieldAlert,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';

interface PeerSellerPortalSectionProps {
  lang: LanguageCode;
  sellerUid: string;
  sellerName: string;
  isApproved: boolean;
  isVerifiedAccount?: boolean;
  isSuspended: boolean;
  suspendedReason?: string | null;
  onOpenBuyCoins?: () => void;
}

export const PeerSellerPortalSection: React.FC<PeerSellerPortalSectionProps> = ({
  lang,
  sellerUid,
  sellerName,
  isApproved,
  isVerifiedAccount = false,
  isSuspended,
  suspendedReason,
  onOpenBuyCoins,
}) => {
  const t = translations[lang];

  const [listings, setListings] = useState<P2PListing[]>([]);
  const [orders, setOrders] = useState<P2POrder[]>([]);
  const [escrows, setEscrows] = useState<P2PEscrowRecord[]>([]);
  const [ratings, setRatings] = useState<P2PSellerRating[]>([]);
  const [p2pSettings, setP2pSettings] = useState<P2PSettings>(DEFAULT_P2P_SETTINGS);
  const [confirmedContacts, setConfirmedContacts] = useState<Record<string, P2POrderContactPII>>({});

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Create Listing Form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('10');
  const [unit, setUnit] = useState<P2PUnit>('firii');
  const [location, setLocation] = useState(BUSINESS_CONFIG.subcities[0]);
  const [sellerPrice, setSellerPrice] = useState('');
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Paid P2P Chats
  const [myChats, setMyChats] = useState<P2PChat[]>([]);
  const [chatModalOpen, setChatModalOpen] = useState(false);

  const loadSellerWorkspace = async () => {
    setBusy(true);
    try {
      const [ownListings, sellerOrders, sellerEscrows, pubRatings, settings] = await Promise.all([
        fetchSellerOwnP2PListings(sellerUid),
        fetchP2POrdersForSeller(sellerUid),
        fetchP2PEscrowsForSeller(sellerUid),
        fetchPublicP2PRatings(),
        fetchP2PSettings(),
      ]);
      setListings(ownListings);
      setOrders(sellerOrders);
      setEscrows(sellerEscrows);
      setRatings(pubRatings.filter((r) => r.sellerId === sellerUid));
      setP2pSettings(settings);

      // Contact PII only loads after Admin confirms order
      const confirmed = sellerOrders.filter((o) =>
        ['CONFIRMED_ESCROW_HELD', 'DELIVERED_BY_SELLER', 'COMPLETED_BY_BUYER', 'PAYOUT_COMPLETED'].includes(
          o.status
        )
      );
      const map: Record<string, P2POrderContactPII> = {};
      await Promise.all(
        confirmed.map(async (o) => {
          const c = await fetchConfirmedP2POrderContact(o.id);
          if (c) map[o.id] = c;
        })
      );
      setConfirmedContacts(map);
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load P2P seller data.' });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (sellerUid && isApproved) {
      loadSellerWorkspace();
      const unsub = subscribeMyP2PChats(sellerUid, setMyChats);
      return () => unsub();
    }
  }, [sellerUid, isApproved]);

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    setNotice(null);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 4 - photoUrls.length)) {
        const url = await uploadP2PListingPhoto(sellerUid, file);
        uploaded.push(url);
      }
      setPhotoUrls((prev) => [...prev, ...uploaded].slice(0, 4));
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Photo upload failed.' });
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuspended) return;
    if (!isVerifiedAccount) {
      setNotice({
        type: 'error',
        text:
          lang === 'om'
            ? 'Akkaawuntiin kee oomisha galchuuf dura Admin’n "Mirkanaa’e" (VERIFIED) ta’uu qaba.'
            : lang === 'am'
            ? 'ምርት ከመለጠፍዎ በፊት መለያዎ በአስተዳዳሪ "Mirkanaa’e" (VERIFIED) መሆን አለበት።'
            : 'Super Admin verification ("Mirkanaa\'e" / VERIFIED) is required before listing products.',
      });
      return;
    }
    const priceNum = Number(sellerPrice);
    const qtyNum = Number(quantity);
    if (!(priceNum > 0) || !(qtyNum > 0)) {
      setNotice({ type: 'error', text: 'Price and quantity must be greater than 0.' });
      return;
    }
    if (photoUrls.length === 0) {
      setNotice({ type: 'error', text: 'Please upload at least 1 product photo.' });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      await createP2PListing({
        sellerId: sellerUid,
        sellerName,
        title,
        description,
        quantity: qtyNum,
        unit,
        location,
        photos: photoUrls,
        sellerPrice: priceNum,
      });
      setTitle('');
      setDescription('');
      setSellerPrice('');
      setPhotoUrls([]);
      setNotice({
        type: 'success',
        text:
          lang === 'om'
            ? 'Oomishni kee akka PENDING_APPROVALtti galmaa’eera! Admin erga mirkaneessee mul’ata.'
            : lang === 'am'
            ? 'ምርትዎ እንደ PENDING_APPROVAL ተመዝግቧል! አስተዳዳሪ ዋጋውን ሲያጸድቅ ይታያል።'
            : 'Listing submitted as PENDING_APPROVAL. Buyers will see it after Admin approves your price.',
      });
      await loadSellerWorkspace();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create listing.' });
    } finally {
      setBusy(false);
    }
  };

  const handleMarkDelivered = async (order: P2POrder, escrow: P2PEscrowRecord) => {
    setBusy(true);
    setNotice(null);
    try {
      await sellerMarkP2PDelivered({
        order,
        escrow,
        sellerUid,
        sellerName,
      });
      setNotice({
        type: 'success',
        text: `Marked ${order.orderCode} as Delivered! Waiting for buyer confirmation.`,
      });
      await loadSellerWorkspace();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update delivery status.' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (item: P2PListing) => {
    setBusy(true);
    try {
      await sellerUpdateP2PListingStatusOrQty({
        listingId: item.id,
        isActive: !item.isActive,
        quantity: item.quantity,
      });
      await loadSellerWorkspace();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to update listing.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteListing = async (listingId: string) => {
    setBusy(true);
    try {
      await sellerDeleteP2PListing(listingId);
      await loadSellerWorkspace();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Failed to delete listing.' });
    } finally {
      setBusy(false);
    }
  };

  if (isSuspended) {
    return (
      <div className="p-5 sm:p-6 bg-[#fef2f2] border border-[#fecaca] rounded-2xl text-xs text-[#991b1b] space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>
            {lang === 'om'
              ? 'Akkaawuntiin Gurguraa P2P Kee Dhorkameera (Suspended)'
              : lang === 'am'
              ? 'የP2P ሻጭ መለያዎ ታግዷል (Suspended)'
              : 'Your Peer Seller Account Is Suspended'}
          </span>
        </div>
        <p>
          {suspendedReason || 'Super Admin suspended this seller account. Public listings are hidden.'}
        </p>
      </div>
    );
  }

  if (!isApproved) return null;

  const avgRating =
    ratings.length > 0
      ? (ratings.reduce((acc, r) => acc + r.rating, 0) / ratings.length).toFixed(1)
      : '—';

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs flex items-center gap-2 ${
            notice.type === 'success'
              ? 'bg-[#ecf7ed] text-[#1e582e] border border-[#c4e4c8]'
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

      {/* Commission Rate Banner + Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72] block">My Listings</span>
          <strong className="text-xl font-mono-numbers text-[#143521]">{listings.length}</strong>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72] block">P2P Orders</span>
          <strong className="text-xl font-mono-numbers text-[#143521]">{orders.length}</strong>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72] block">Seller Rating</span>
          <strong className="text-xl font-mono-numbers text-[#c2953e] flex items-center gap-1">
            <Star className="w-4 h-4 fill-[#c2953e]" />
            {avgRating} ({ratings.length})
          </strong>
        </div>
        <div className="p-4 bg-white rounded-2xl border border-[#ded7ca]">
          <span className="text-[#6e7d72] block">Platform Commission</span>
          {p2pSettings.commissionRatePercent !== null ? (
            <strong className="text-xl font-mono-numbers text-[#143521]">
              {p2pSettings.commissionRatePercent}%
            </strong>
          ) : (
            <span className="text-[11px] font-bold text-[#9a6f1e] inline-flex items-center gap-1 mt-1">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Rate not set (0%)
            </span>
          )}
        </div>
      </div>

      {/* Paid P2P Buyer Chats Bar */}
      <div className="p-4 bg-[#143521] text-white rounded-2xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <MessageSquare className="w-4 h-4 text-[#f0d494] shrink-0" />
          <div>
            <div className="font-bold">
              {lang === 'om'
                ? `Chaatii Maamiloota P2P (${myChats.length})`
                : lang === 'am'
                ? `የP2P ገዢ ውይይቶች (${myChats.length})`
                : `P2P Buyer Chats (${myChats.length})`}
            </div>
            <div className="text-[11px] text-[#d6e3d9]">
              {lang === 'om'
                ? 'Ergaalee dubbisuun bilisaa; deebisuuf Coins fayyadami.'
                : lang === 'am'
                ? 'መልዕክቶችን ማንበብ ነፃ ነው፤ ለመመለስ ኮይን ይጠቀሙ።'
                : 'Reading buyer messages is free; replying costs coins based on character length.'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setChatModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-[#f0d494] hover:bg-[#e5c57f] text-[#143521] text-xs font-bold flex items-center gap-1.5 min-h-[40px]"
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>
            {lang === 'om' ? 'Chaatii Bani' : lang === 'am' ? 'ውይይት ክፈት' : 'Open Buyer Chats'}
          </span>
          {myChats.reduce((s, c) => s + (c.sellerId === sellerUid ? c.unreadBySeller : 0), 0) > 0 && (
            <span className="px-1.5 py-0.5 rounded bg-[#143521] text-[#f0d494] text-[10px] font-mono-numbers">
              {myChats.reduce((s, c) => s + (c.sellerId === sellerUid ? c.unreadBySeller : 0), 0)}
            </span>
          )}
        </button>
      </div>

      {p2pSettings.commissionRatePercent === null && (
        <div className="p-3 rounded-xl bg-[#fef8e6] border border-[#ebd08a] text-xs text-[#7c5812] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{t.p2pRateNotSetWarning}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create P2P Listing Form */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[#143521] font-display flex items-center gap-2">
              <Plus className="w-4 h-4 text-[#256338]" />
              <span>
                {lang === 'om'
                  ? 'Oomisha P2P Haaraa Galchi'
                  : lang === 'am'
                  ? 'አዲስ የP2P ምርት ይለጥፉ'
                  : 'List New P2P Product'}
              </span>
            </h2>
            <button
              type="button"
              onClick={loadSellerWorkspace}
              className="p-2 rounded-lg bg-[#f4f1ea] text-[#143521]"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            </button>
          </div>

          <p className="text-xs text-[#637267]">
            {lang === 'om'
              ? 'Gatiin ati galchitu hanga Super Admin mirkaneessutti maamilaaf hin mul’atu.'
              : lang === 'am'
              ? 'የሚያስገቡት ዋጋ በዋና አስተዳዳሪ እስኪጸድቅ ድረስ ለገዢዎች አይታይም።'
              : 'Prices are submitted by you and must be APPROVED by Super Admin before buyers see your listing.'}
          </p>

          {!isVerifiedAccount ? (
            <div className="p-4 rounded-xl bg-[#fef8e6] border border-[#ebd08a] text-xs text-[#7c5812] space-y-1.5">
              <div className="font-bold flex items-center gap-1.5 text-[#143521]">
                <Lock className="w-4 h-4 text-[#9a6f1e]" />
                <span>
                  {lang === 'om'
                    ? 'Mirkaneessa "Mirkanaa\'e" (VERIFIED) Eegamaa Jira'
                    : lang === 'am'
                    ? 'የ"Mirkanaa\'e" (VERIFIED) ማረጋገጫ ያስፈልጋል'
                    : 'Verification Required ("Mirkanaa\'e")'}
                </span>
              </div>
              <p className="leading-relaxed">
                {lang === 'om'
                  ? 'Oomisha P2P galchuu dura Super Admin eenyummaa kee mirkaneessee "VERIFIED" gochuu qaba.'
                  : lang === 'am'
                  ? 'የP2P ምርቶችን ከመለጠፍዎ በፊት ዋና አስተዳዳሪ መለያዎን VERIFIED (Mirkanaa\'e) ማድረግ አለበት።'
                  : 'You must be marked VERIFIED ("Mirkanaa\'e") by Super Admin before you can publish new P2P listings.'}
              </p>
            </div>
          ) : (
          <form onSubmit={handleCreateListing} className="space-y-3 text-xs">
            <div>
              <label className="block font-semibold text-[#143521] mb-1">Product Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Fresh Hararghe Shafaa Booke"
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Harvest details, freshness, quality..."
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold text-[#143521] mb-1">Qty *</label>
                <input
                  type="number"
                  min="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#143521] mb-1">Unit *</label>
                <select
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as P2PUnit)}
                  className="w-full px-2.5 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
                >
                  <option value="firii">firii</option>
                  <option value="kg">kg</option>
                  <option value="piece">piece</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#143521] mb-1">Price (ETB) *</label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={sellerPrice}
                  onChange={(e) => setSellerPrice(e.target.value)}
                  placeholder="ETB"
                  className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">Location *</label>
              <input
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Bole, Addis Ababa"
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                Product Photos (1–4 images, compressed for 3G) *
              </label>
              <label className="flex items-center justify-between gap-2 p-3 bg-[#faf9f6] border border-dashed border-[#c2953e] rounded-xl cursor-pointer">
                <span className="flex items-center gap-2 font-semibold text-[#143521]">
                  <Upload className="w-4 h-4 text-[#9a6f1e]" />
                  <span>{uploadingPhoto ? 'Uploading...' : `Upload Photos (${photoUrls.length}/4)`}</span>
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  disabled={uploadingPhoto || photoUrls.length >= 4}
                  onChange={(e) => handleUploadPhotos(e.target.files)}
                  className="hidden"
                />
              </label>
              {photoUrls.length > 0 && (
                <div className="grid grid-cols-4 gap-2 mt-2">
                  {photoUrls.map((url, idx) => (
                    <div key={url} className="relative">
                      <img
                        src={url}
                        alt={`Upload ${idx + 1}`}
                        className="w-full h-16 object-cover rounded-lg border border-[#d6cec0]"
                      />
                      <button
                        type="button"
                        onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#991b1b] text-white text-[10px] font-bold"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy || uploadingPhoto}
              className="w-full py-3 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[44px] disabled:opacity-50"
            >
              {busy ? 'Submitting...' : 'Submit Listing for Price Approval'}
            </button>
          </form>
          )}
        </div>

        {/* My Listings & My P2P Orders */}
        <div className="lg:col-span-7 space-y-6">
          {/* Seller Own Listings */}
          <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-3">
            <h3 className="text-base font-bold text-[#143521] font-display">
              My P2P Listings ({listings.length})
            </h3>
            {listings.length === 0 ? (
              <p className="text-xs text-[#6e7d72]">You have not submitted any P2P listings yet.</p>
            ) : (
              <div className="space-y-3">
                {listings.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#e6dfd1] flex flex-col sm:flex-row gap-3 text-xs"
                  >
                    <img
                      src={item.photos[0]}
                      alt={item.title}
                      className="w-full sm:w-20 h-28 sm:h-20 rounded-xl object-cover shrink-0 bg-[#f1ede4]"
                    />
                    <div className="flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-sm text-[#143521]">{item.title}</strong>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            item.approvalStatus === 'APPROVED'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : item.approvalStatus === 'REJECTED'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {item.approvalStatus}
                        </span>
                      </div>
                      <div className="text-[#4a574d]">
                        Qty: <strong>{item.quantity} {item.unit}</strong> · Location: {item.location}
                      </div>
                      <div className="font-mono-numbers">
                        Submitted: <strong>{item.sellerPrice.toLocaleString('en-ET')} ETB</strong> ·{' '}
                        Published:{' '}
                        <strong className="text-[#1e582e]">
                          {item.approvedPrice !== null
                            ? `${item.approvedPrice.toLocaleString('en-ET')} ETB`
                            : 'Pending Admin Approval'}
                        </strong>
                      </div>
                      {item.adminNote && (
                        <div className="text-[11px] text-[#7b2f2f] italic">
                          Admin Note: “{item.adminNote}”
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2 pt-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleActive(item)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                        >
                          {item.isActive ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteListing(item.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#fef2f2] border border-[#fecaca] font-bold text-[#991b1b] inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3 h-3" />
                          Delete
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Seller Own Orders & Escrow Payouts */}
          <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 sm:p-6 space-y-3">
            <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
              <Package className="w-4 h-4 text-[#c2953e]" />
              <span>My P2P Orders & Escrow Payouts ({orders.length})</span>
            </h3>
            {orders.length === 0 ? (
              <p className="text-xs text-[#6e7d72]">No buyer orders on your P2P listings yet.</p>
            ) : (
              <div className="space-y-3">
                {orders.map((ord) => {
                  const escrow = escrows.find((e) => e.orderId === ord.id);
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
                      className="p-4 rounded-xl bg-[#faf9f6] border border-[#e6dfd1] text-xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-numbers font-bold text-sm text-[#143521]">
                            {ord.orderCode}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold text-[10px]">
                            {getP2PStatusLabel(ord.status, lang)}
                          </span>
                        </div>
                        <span className="font-mono-numbers font-bold text-[#143521]">
                          Gross: {ord.totalAmount.toLocaleString('en-ET')} ETB
                        </span>
                      </div>

                      <div className="text-[#4a574d]">
                        <strong>{ord.productTitle}</strong> ({ord.quantity} {ord.unit}) · Buyer:{' '}
                        <strong>{ord.buyerName}</strong> · Drop-off: {ord.location}
                      </div>

                      {isConfirmedOrLater && contact ? (
                        <div className="p-2.5 rounded-lg bg-[#ecf7ed] border border-[#c4e4c8] text-[#1e582e]">
                          <strong>Confirmed Buyer Phone:</strong>{' '}
                          <span className="font-mono-numbers">{contact.buyerPhone}</span>
                          {contact.deliveryAddress ? ` · Address: ${contact.deliveryAddress}` : ''}
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-lg bg-white border border-[#e6dfd1] text-[#6e7d72] flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 text-[#c2953e] shrink-0" />
                          <span>
                            Buyer phone locked until Super Admin confirms escrow receipt.
                          </span>
                        </div>
                      )}

                      {escrow && escrow.escrowStatus === 'PAYOUT_COMPLETED' && (
                        <div className="p-2.5 rounded-lg bg-white border border-[#c4e4c8] font-mono-numbers text-[#1e582e]">
                          Payout Released: <strong>{escrow.netPayoutAmount.toLocaleString('en-ET')} ETB</strong>{' '}
                          (Commission {escrow.commissionRatePercent}%: -{escrow.commissionAmount} ETB
                          {escrow.payoutRef ? ` · Ref: ${escrow.payoutRef}` : ''})
                        </div>
                      )}

                      {ord.status === 'CONFIRMED_ESCROW_HELD' && escrow && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleMarkDelivered(ord, escrow)}
                          className="px-4 py-2 bg-[#143521] hover:bg-[#0c2416] text-white font-bold rounded-xl min-h-[40px]"
                        >
                          Mark Order Delivered to Buyer
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      {chatModalOpen && (
        <P2PChatModal
          lang={lang}
          confirmedOrderIdsByListing={orders.reduce<Record<string, string>>((acc, o) => {
            if (
              [
                'CONFIRMED_ESCROW_HELD',
                'DELIVERED_BY_SELLER',
                'COMPLETED_BY_BUYER',
                'PAYOUT_COMPLETED',
              ].includes(o.status)
            ) {
              acc[o.listingId] = o.id;
            }
            return acc;
          }, {})}
          onClose={() => setChatModalOpen(false)}
          onOpenBuyCoins={() => {
            setChatModalOpen(false);
            onOpenBuyCoins?.();
          }}
        />
      )}
    </div>
  );
};
