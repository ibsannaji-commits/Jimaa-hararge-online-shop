import React, { useEffect, useState } from 'react';
import {
  DirectoryUserRecord,
  LanguageCode,
  P2PCommissionHistoryEntry,
  P2PEscrowRecord,
  P2PListing,
  P2POrder,
  P2PSellerRating,
  P2PSellerReport,
  P2PSettings,
} from '../types';
import {
  adminCancelP2POrder,
  adminMarkEscrowPaymentReceived,
  adminReleaseP2PPayout,
  adminResolveP2PReport,
  adminReviewP2PListing,
  adminSaveP2PCommissionRate,
  adminSetPeerSellerSuspension,
  getP2PStatusLabel,
  loadPrivateP2PEscrowProofUrl,
} from '../services/p2pService';
import { translations } from '../utils/translations';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  DollarSign,
  Eye,
  Flag,
  MapPin,
  Package,
  ShieldAlert,
  Star,
  UserCheck,
} from 'lucide-react';

interface AdminP2PPanelProps {
  lang: LanguageCode;
  adminUid: string;
  adminName: string;
  p2pSettings: P2PSettings;
  commissionHistory: P2PCommissionHistoryEntry[];
  listings: P2PListing[];
  orders: P2POrder[];
  escrows: P2PEscrowRecord[];
  reports: P2PSellerReport[];
  ratings: P2PSellerRating[];
  users: DirectoryUserRecord[];
  onRefresh: () => Promise<void>;
  onNotice: (n: { type: 'success' | 'error'; text: string } | null) => void;
  onZoomImage: (url: string) => void;
}

type P2PSubTab = 'listings' | 'escrow' | 'commission' | 'moderation';

export const AdminP2PPanel: React.FC<AdminP2PPanelProps> = ({
  lang,
  adminUid,
  adminName,
  p2pSettings,
  commissionHistory,
  listings,
  orders,
  escrows,
  reports,
  ratings,
  users,
  onRefresh,
  onNotice,
  onZoomImage,
}) => {
  const t = translations[lang];
  const [subTab, setSubTab] = useState<P2PSubTab>('listings');
  const [busy, setBusy] = useState(false);

  // Commission Rate Form
  const [rateInput, setRateInput] = useState(
    p2pSettings.commissionRatePercent !== null ? String(p2pSettings.commissionRatePercent) : ''
  );
  const [rateNote, setRateNote] = useState('');

  useEffect(() => {
    setRateInput(
      p2pSettings.commissionRatePercent !== null ? String(p2pSettings.commissionRatePercent) : ''
    );
  }, [p2pSettings.commissionRatePercent]);

  // Listing Review Inputs
  const [listingFilter, setListingFilter] = useState<'pending' | 'all'>('pending');
  const [listingEdits, setListingEdits] = useState<
    Record<string, { approvedPrice: string; adminNote: string }>
  >({});

  // Escrow Receipt Image URLs & Payout Form State
  const [escrowProofUrls, setEscrowProofUrls] = useState<Record<string, string>>({});
  const [payoutInputs, setPayoutInputs] = useState<
    Record<string, { method: string; ref: string; note: string }>
  >({});

  // Moderation / Report Inputs & Seller Suspend Reasons
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [suspendReasons, setSuspendReasons] = useState<Record<string, string>>({});

  const pendingListings = listings.filter((l) => l.approvalStatus === 'PENDING_APPROVAL');
  const displayedListings = listingFilter === 'pending' ? pendingListings : listings;
  const openReports = reports.filter((r) => r.status === 'OPEN');
  const pendingEscrowsCount = escrows.filter(
    (e) => e.escrowStatus === 'BUYER_PAID' || e.escrowStatus === 'BUYER_CONFIRMED'
  ).length;

  const peerSellers = users.filter((u) => u.account.role === 'peer_seller');

  const getSellerRatingStats = (sellerId: string) => {
    const list = ratings.filter((r) => r.sellerId === sellerId);
    if (list.length === 0) return { avg: 0, count: 0 };
    const sum = list.reduce((acc, r) => acc + r.rating, 0);
    return { avg: Number((sum / list.length).toFixed(1)), count: list.length };
  };

  // Commission Save
  const handleSaveCommissionRate = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = rateInput.trim() === '' ? null : Number(rateInput);
    if (parsed !== null && (!Number.isFinite(parsed) || parsed < 0 || parsed > 100)) {
      onNotice({
        type: 'error',
        text: 'Commission percentage must be between 0 and 100.',
      });
      return;
    }

    setBusy(true);
    onNotice(null);
    try {
      await adminSaveP2PCommissionRate({
        previousRatePercent: p2pSettings.commissionRatePercent,
        newRatePercent: parsed,
        adminUid,
        adminName,
        note: rateNote,
      });
      setRateNote('');
      await onRefresh();
      onNotice({
        type: 'success',
        text:
          parsed === null
            ? 'P2P commission rate cleared (defaults to 0%).'
            : `P2P commission rate saved at ${parsed}%.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save P2P commission rate.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Listing Price Review
  const handleReviewListing = async (listing: P2PListing, decision: 'APPROVED' | 'REJECTED') => {
    const edit = listingEdits[listing.id];
    const finalPrice = edit?.approvedPrice ? Number(edit.approvedPrice) : listing.sellerPrice;
    const adminNote = edit?.adminNote?.trim() || '';

    if (decision === 'APPROVED' && (!(finalPrice > 0) || !Number.isFinite(finalPrice))) {
      onNotice({ type: 'error', text: 'Approved listing price must be greater than 0 ETB.' });
      return;
    }

    setBusy(true);
    onNotice(null);
    try {
      await adminReviewP2PListing({
        listing,
        decision,
        approvedPrice: decision === 'APPROVED' ? finalPrice : undefined,
        adminNote,
        adminUid,
        adminName,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `Approved & published "${listing.title}" at ${finalPrice.toLocaleString('en-ET')} ETB.`
            : `Rejected listing "${listing.title}".`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to review P2P listing.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Load Private Buyer Payment Screenshot
  const handleLoadEscrowScreenshot = async (escrow: P2PEscrowRecord) => {
    if (!escrow.proofScreenshotPath && !escrow.proofScreenshotUrl) return;
    if (escrowProofUrls[escrow.id]) {
      onZoomImage(escrowProofUrls[escrow.id]);
      return;
    }
    setBusy(true);
    try {
      const url = await loadPrivateP2PEscrowProofUrl(
        escrow.proofScreenshotPath || '',
        escrow.proofScreenshotUrl
      );
      setEscrowProofUrls((prev) => ({ ...prev, [escrow.id]: url }));
      onZoomImage(url);
    } catch {
      onNotice({ type: 'error', text: 'Unable to load private escrow payment screenshot.' });
    } finally {
      setBusy(false);
    }
  };

  // Mark Payment Received -> CONFIRMED_ESCROW_HELD
  const handleMarkReceived = async (order: P2POrder, escrow: P2PEscrowRecord) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminMarkEscrowPaymentReceived({
        order,
        escrow,
        adminUid,
        adminName,
        note: payoutInputs[escrow.id]?.note,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Escrow received & order ${order.orderCode} confirmed (phones unlocked for buyer/seller).`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to confirm escrow receipt.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Release Seller Payout Minus Dynamic Commission
  const handleReleasePayout = async (order: P2POrder, escrow: P2PEscrowRecord) => {
    const inp = payoutInputs[escrow.id] ?? { method: 'telebirr', ref: '', note: '' };
    setBusy(true);
    onNotice(null);
    try {
      const res = await adminReleaseP2PPayout({
        order,
        escrow,
        payoutMethod: inp.method || 'telebirr',
        payoutRef: inp.ref || '',
        payoutNote: inp.note || '',
        adminUid,
        adminName,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Released ${res.netPayoutAmount.toLocaleString('en-ET')} ETB to seller (Commission ${res.rateUsed}% = ${res.commissionAmount.toLocaleString('en-ET')} ETB).`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to release seller payout.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Cancel / Refund P2P Order
  const handleCancelOrder = async (order: P2POrder, escrow?: P2PEscrowRecord) => {
    const reason = payoutInputs[escrow?.id || order.id]?.note || 'Cancelled by Super Admin';
    setBusy(true);
    onNotice(null);
    try {
      await adminCancelP2POrder({
        order,
        escrow,
        reason,
        adminUid,
        adminName,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Order ${order.orderCode} cancelled & escrow marked REFUNDED.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to cancel P2P order.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Resolve/Dismiss Report
  const handleResolveReport = async (
    report: P2PSellerReport,
    status: 'RESOLVED' | 'DISMISSED'
  ) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminResolveP2PReport({
        reportId: report.id,
        status,
        adminNote: reportNotes[report.id] || '',
        adminUid,
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: `Report against ${report.sellerName} marked ${status}.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update report.',
      });
    } finally {
      setBusy(false);
    }
  };

  // Suspend / Unsuspend Peer Seller
  const handleToggleSuspension = async (sellerUid: string, suspend: boolean, displayName: string) => {
    setBusy(true);
    onNotice(null);
    try {
      await adminSetPeerSellerSuspension({
        sellerUid,
        suspend,
        reason: suspendReasons[sellerUid]?.trim() || 'Policy violation / moderation action',
      });
      await onRefresh();
      onNotice({
        type: 'success',
        text: suspend
          ? `Peer Seller "${displayName}" suspended — listings hidden from buyers.`
          : `Peer Seller "${displayName}" unsuspended — approved listings restored.`,
      });
    } catch (err) {
      onNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update seller suspension.',
      });
    } finally {
      setBusy(false);
    }
  };

  const activeRate = p2pSettings.commissionRatePercent;

  return (
    <div className="space-y-6">
      {/* Header + Dynamic Commission Warning */}
      <div className="bg-white rounded-2xl border border-[#ded7ca] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#143521] font-display">
            {lang === 'om'
              ? 'Bulchiinsa Gabaa P2P & Escrow'
              : lang === 'am'
              ? 'የP2P ገበያ እና የኤስክሮ (Escrow) አስተዳደር'
              : 'P2P Marketplace, Escrow & Seller Moderation'}
          </h2>
          <p className="text-xs text-[#637267] mt-0.5">
            {lang === 'om'
              ? 'Gatii P2P mirkaneessi, kaffaltii escrow to’adhu, komishinii P2P qindeessi fi gurgurtoota to’adhu.'
              : lang === 'am'
              ? 'የP2P ምርቶችን ዋጋ ያጽድቁ፣ የኤስክሮ ክፍያዎችን ይቆጣጠሩ፣ የP2P ኮሚሽን ይወስኑ እና ሻጮችን ይቆጣጠሩ።'
              : 'Approve seller prices before publication, hold buyer escrow payments, release net payouts, and moderate sellers.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {activeRate === null ? (
            <span className="px-3 py-1.5 rounded-xl bg-[#fef3c7] border border-[#f59e0b]/40 text-[#92400e] font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>{t.p2pRateNotSetWarning}</span>
            </span>
          ) : (
            <span className="px-3 py-1.5 rounded-xl bg-[#ecf7ed] border border-[#c4e4c8] text-[#1e582e] font-bold font-mono-numbers">
              P2P Commission: {activeRate}%
            </span>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 p-1.5 bg-[#f4f1ea] rounded-2xl border border-[#ded7ca] text-xs">
        <button
          type="button"
          onClick={() => setSubTab('listings')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold transition-all min-h-[38px] ${
            subTab === 'listings' ? 'bg-white text-[#143521] shadow-xs' : 'text-[#6e7d72]'
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          <span>
            {lang === 'om' ? 'Gatii Meeshaalee' : lang === 'am' ? 'የP2P ዋጋ ማጽደቂያ' : 'Listing Approvals'} (
            {pendingListings.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('escrow')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold transition-all min-h-[38px] ${
            subTab === 'escrow' ? 'bg-white text-[#143521] shadow-xs' : 'text-[#6e7d72]'
          }`}
        >
          <DollarSign className="w-3.5 h-3.5 text-[#c2953e]" />
          <span>
            {lang === 'om' ? 'Ajajoota & Escrow' : lang === 'am' ? 'ትዕዛዞች እና ኤስክሮ' : 'Orders & Escrow'} (
            {pendingEscrowsCount}/{orders.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('commission')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold transition-all min-h-[38px] ${
            subTab === 'commission' ? 'bg-white text-[#143521] shadow-xs' : 'text-[#6e7d72]'
          }`}
        >
          <Clock className="w-3.5 h-3.5 text-[#256338]" />
          <span>
            {lang === 'om' ? 'Komishinii P2P' : lang === 'am' ? 'የP2P ኮሚሽን መጠን' : 'P2P Commission Rate'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('moderation')}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold transition-all min-h-[38px] ${
            subTab === 'moderation' ? 'bg-white text-[#143521] shadow-xs' : 'text-[#6e7d72]'
          }`}
        >
          <Flag className="w-3.5 h-3.5 text-[#991b1b]" />
          <span>
            {lang === 'om' ? 'Gabaasa & To’annoo' : lang === 'am' ? 'ሪፖርቶች እና እገዳ' : 'Reports & Sellers'} (
            {openReports.length})
          </span>
        </button>
      </div>

      {/* 1. P2P LISTING PRICE APPROVAL QUEUE */}
      {subTab === 'listings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setListingFilter('pending')}
                className={`px-3 py-1.5 rounded-lg font-bold border ${
                  listingFilter === 'pending'
                    ? 'bg-[#143521] text-white border-[#143521]'
                    : 'bg-white text-[#5d6a60] border-[#d6cec0]'
                }`}
              >
                Pending Only ({pendingListings.length})
              </button>
              <button
                type="button"
                onClick={() => setListingFilter('all')}
                className={`px-3 py-1.5 rounded-lg font-bold border ${
                  listingFilter === 'all'
                    ? 'bg-[#143521] text-white border-[#143521]'
                    : 'bg-white text-[#5d6a60] border-[#d6cec0]'
                }`}
              >
                All Listings ({listings.length})
              </button>
            </div>
          </div>

          {displayedListings.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
              {listingFilter === 'pending'
                ? 'No pending P2P listing price approvals.'
                : 'No P2P listings submitted yet.'}
            </div>
          ) : (
            <div className="space-y-4">
              {displayedListings.map((listing) => {
                const edit = listingEdits[listing.id] ?? {
                  approvedPrice: String(listing.approvedPrice ?? listing.sellerPrice),
                  adminNote: listing.adminNote ?? '',
                };

                return (
                  <div
                    key={listing.id}
                    className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs"
                  >
                    <div className="lg:col-span-3 flex gap-2 overflow-x-auto">
                      {listing.photos.map((url, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onZoomImage(url)}
                          className="shrink-0 w-24 h-24 rounded-xl overflow-hidden border border-[#e5dfd2] bg-[#faf9f6]"
                        >
                          <img src={url} alt={listing.title} className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>

                    <div className="lg:col-span-5 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-sm text-[#143521]">{listing.title}</span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                            listing.approvalStatus === 'APPROVED'
                              ? 'bg-[#ecf7ed] text-[#1e582e]'
                              : listing.approvalStatus === 'REJECTED'
                              ? 'bg-[#fee2e2] text-[#991b1b]'
                              : 'bg-[#fef3c7] text-[#92400e]'
                          }`}
                        >
                          {listing.approvalStatus}
                        </span>
                        {listing.sellerSuspended && (
                          <span className="px-2 py-0.5 rounded bg-[#fee2e2] text-[#991b1b] font-bold text-[10px]">
                            SELLER SUSPENDED
                          </span>
                        )}
                      </div>

                      <div className="text-[#5d6a60] flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          Seller: <strong className="text-[#143521]">{listing.sellerName}</strong>
                        </span>
                        <span className="font-mono-numbers">
                          Stock: <strong>{listing.quantity} {listing.unit}</strong>
                        </span>
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-[#c2953e]" />
                          {listing.location}
                        </span>
                      </div>

                      {listing.description && (
                        <p className="text-[#637267] italic">{listing.description}</p>
                      )}

                      <div className="pt-1 flex flex-wrap gap-3 font-mono-numbers">
                        <span>
                          Seller Submitted:{' '}
                          <strong className="text-[#143521]">
                            {listing.sellerPrice.toLocaleString('en-ET')} ETB/{listing.unit}
                          </strong>
                        </span>
                        {listing.approvedPrice !== null && (
                          <span className="text-[#1e582e]">
                            Published:{' '}
                            <strong>
                              {listing.approvedPrice.toLocaleString('en-ET')} ETB/{listing.unit}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-4 space-y-2.5 border-t lg:border-t-0 lg:border-l border-[#eee8db] pt-3 lg:pt-0 lg:pl-4">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#143521] mb-1">
                          Final Approved Price (ETB/{listing.unit}) *
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          value={edit.approvedPrice}
                          onChange={(e) =>
                            setListingEdits((prev) => ({
                              ...prev,
                              [listing.id]: { ...edit, approvedPrice: e.target.value },
                            }))
                          }
                          className="w-full px-3 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
                        />
                      </div>

                      <div>
                        <input
                          type="text"
                          value={edit.adminNote}
                          onChange={(e) =>
                            setListingEdits((prev) => ({
                              ...prev,
                              [listing.id]: { ...edit, adminNote: e.target.value },
                            }))
                          }
                          placeholder="Admin review note..."
                          className="w-full px-3 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                        />
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewListing(listing, 'APPROVED')}
                          className="flex-1 py-2 px-3 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-lg min-h-[38px]"
                        >
                          {lang === 'om' ? 'Mirkaneessi' : lang === 'am' ? 'አጽድቅ' : 'Approve & Publish'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleReviewListing(listing, 'REJECTED')}
                          className="px-3 py-2 font-bold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] rounded-lg min-h-[38px]"
                        >
                          {lang === 'om' ? 'Kufisi' : lang === 'am' ? 'ውድቅ አድርግ' : 'Reject'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. P2P ESCROW & ORDERS MANAGEMENT */}
      {subTab === 'escrow' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="p-10 bg-white rounded-2xl border border-[#ded7ca] text-center text-xs text-[#6e7d72]">
              No P2P escrow orders placed yet.
            </div>
          ) : (
            orders.map((ord) => {
              const escrow = escrows.find((e) => e.orderId === ord.id);
              const payoutInp = payoutInputs[escrow?.id || ord.id] ?? {
                method: 'telebirr',
                ref: '',
                note: '',
              };
              const previewRate = activeRate ?? 0;
              const estComm = escrow ? Number(((escrow.grossAmount * previewRate) / 100).toFixed(2)) : 0;
              const estNet = escrow ? Number(Math.max(0, escrow.grossAmount - estComm).toFixed(2)) : 0;

              return (
                <div
                  key={ord.id}
                  className="p-4 sm:p-5 bg-white rounded-2xl border border-[#ded7ca] space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#eee8db]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-numbers font-bold text-sm text-[#143521]">
                        {ord.orderCode}
                      </span>
                      <span className="font-bold text-[#143521]">{ord.productTitle}</span>
                      <span className="px-2 py-0.5 rounded bg-[#f4f1ea] font-mono-numbers">
                        {ord.quantity} {ord.unit} · {ord.totalAmount.toLocaleString('en-ET')} ETB
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-[#ecf7ed] text-[#1e582e] font-bold text-[11px]">
                        {getP2PStatusLabel(ord.status, lang)}
                      </span>
                      {escrow && (
                        <span className="px-2 py-0.5 rounded bg-[#fef8e6] text-[#9a6f1e] font-mono-numbers font-bold text-[11px]">
                          Escrow: {escrow.escrowStatus}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <div className="lg:col-span-6 space-y-1.5 text-[#5d6a60]">
                      <div>
                        Buyer: <strong className="text-[#143521]">{ord.buyerName}</strong> · Seller:{' '}
                        <strong className="text-[#143521]">{ord.sellerName}</strong>
                      </div>
                      <div>
                        Location: <strong className="text-[#143521]">{ord.location}</strong>
                        {ord.deliveryNotes ? ` (${ord.deliveryNotes})` : ''}
                      </div>

                      {escrow && (
                        <div className="p-3 rounded-xl bg-[#faf9f6] border border-[#e6dfd1] space-y-1">
                          <div>
                            Method: <strong className="uppercase">{escrow.paymentMethod}</strong> · TxID:{' '}
                            <strong className="font-mono-numbers text-[#143521]">{escrow.buyerTxId}</strong>
                          </div>
                          {escrow.escrowStatus === 'PAYOUT_COMPLETED' ? (
                            <div className="text-[#1e582e] font-mono-numbers font-semibold">
                              Paid Out: {escrow.netPayoutAmount.toLocaleString('en-ET')} ETB (Comm{' '}
                              {escrow.commissionRatePercent}% ={' '}
                              {escrow.commissionAmount.toLocaleString('en-ET')} ETB)
                              {escrow.payoutRef ? ` · Ref: ${escrow.payoutRef}` : ''}
                            </div>
                          ) : (
                            <div className="font-mono-numbers">
                              Est. Payout ({previewRate}% comm{activeRate === null ? ' — rate not set' : ''}):{' '}
                              <strong className="text-[#143521]">
                                {estNet.toLocaleString('en-ET')} ETB
                              </strong>{' '}
                              (Fee: {estComm.toLocaleString('en-ET')} ETB)
                            </div>
                          )}

                          {(escrow.proofScreenshotPath || escrow.proofScreenshotUrl) && (
                            <button
                              type="button"
                              onClick={() => handleLoadEscrowScreenshot(escrow)}
                              className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-[#d6cec0] font-bold text-[#143521]"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#9a6f1e]" />
                              <span>View Private Payment Proof</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="lg:col-span-6 space-y-2.5">
                      {escrow &&
                        escrow.escrowStatus !== 'PAYOUT_COMPLETED' &&
                        escrow.escrowStatus !== 'REFUNDED' && (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <select
                                value={payoutInp.method}
                                onChange={(e) =>
                                  setPayoutInputs((prev) => ({
                                    ...prev,
                                    [escrow.id]: { ...payoutInp, method: e.target.value },
                                  }))
                                }
                                className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                              >
                                <option value="telebirr">Telebirr</option>
                                <option value="cbe">CBE</option>
                                <option value="bank_transfer">Bank Transfer</option>
                              </select>
                              <input
                                type="text"
                                value={payoutInp.ref}
                                onChange={(e) =>
                                  setPayoutInputs((prev) => ({
                                    ...prev,
                                    [escrow.id]: { ...payoutInp, ref: e.target.value },
                                  }))
                                }
                                placeholder="Payout Ref / TxID"
                                className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg font-mono-numbers"
                              />
                              <input
                                type="text"
                                value={payoutInp.note}
                                onChange={(e) =>
                                  setPayoutInputs((prev) => ({
                                    ...prev,
                                    [escrow.id]: { ...payoutInp, note: e.target.value },
                                  }))
                                }
                                placeholder="Admin note..."
                                className="px-2.5 py-1.5 bg-[#faf9f6] border border-[#d6cec0] rounded-lg"
                              />
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {escrow.escrowStatus === 'BUYER_PAID' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleMarkReceived(ord, escrow)}
                                  className="px-3.5 py-2 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[38px]"
                                >
                                  1. Mark Payment Received &amp; Confirm Order
                                </button>
                              )}

                              {(escrow.escrowStatus === 'BUYER_CONFIRMED' ||
                                escrow.escrowStatus === 'SELLER_DELIVERED') && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleReleasePayout(ord, escrow)}
                                  className="px-3.5 py-2 font-bold text-white bg-[#1e582e] hover:bg-[#143521] rounded-xl min-h-[38px]"
                                >
                                  2. Release Seller Payout ({estNet.toLocaleString('en-ET')} ETB)
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleCancelOrder(ord, escrow)}
                                className="px-3 py-2 font-bold text-[#991b1b] bg-[#fee2e2] hover:bg-[#fecaca] rounded-xl min-h-[38px]"
                              >
                                Cancel / Refund
                              </button>
                            </div>
                          </>
                        )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 3. P2P COMMISSION RATE SETTINGS & HISTORY */}
      {subTab === 'commission' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveCommissionRate}
            className="lg:col-span-5 bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-4 text-xs"
          >
            <div>
              <h3 className="text-base font-bold text-[#143521] font-display">
                {lang === 'om'
                  ? 'Komishinii Gabaa P2P (%)'
                  : lang === 'am'
                  ? 'የP2P ገበያ ኮሚሽን መጠን (%)'
                  : 'Set P2P Marketplace Commission Rate (%)'}
              </h3>
              <p className="text-[#637267] mt-1">
                {t.p2pRateNotSetWarning}
              </p>
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">
                P2P Commission Rate (%) — leave empty for unset (0%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={rateInput}
                onChange={(e) => setRateInput(e.target.value)}
                placeholder="e.g. 5"
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl font-mono-numbers"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143521] mb-1">Change Note</label>
              <input
                type="text"
                value={rateNote}
                onChange={(e) => setRateNote(e.target.value)}
                placeholder="Reason for P2P rate update..."
                className="w-full px-3 py-2 bg-[#faf9f6] border border-[#d6cec0] rounded-xl"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 font-bold text-white bg-[#143521] hover:bg-[#0c2416] rounded-xl min-h-[42px]"
            >
              Save P2P Commission Rate
            </button>
          </form>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#143521] font-display">
              P2P Commission Rate Audit History ({commissionHistory.length})
            </h3>
            {commissionHistory.length === 0 ? (
              <p className="text-[#6e7d72]">No rate changes logged yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {commissionHistory.map((h) => (
                  <div
                    key={h.id}
                    className="p-3 rounded-xl bg-[#faf9f6] border border-[#eee8db] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <span className="font-mono-numbers font-bold text-[#143521]">
                        {h.previousRatePercent === null ? 'Not Set' : `${h.previousRatePercent}%`} →{' '}
                        {h.newRatePercent === null ? 'Not Set (0%)' : `${h.newRatePercent}%`}
                      </span>
                      {h.note && <span className="block text-[#5d6a60] italic">{h.note}</span>}
                    </div>
                    <div className="text-right text-[11px] text-[#6e7d72]">
                      <div>{h.changedByName || 'Super Admin'}</div>
                      <div className="font-mono-numbers">{new Date(h.changedAt).toLocaleString()}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. SELLER REPORTS, RATINGS & SUSPENSION */}
      {subTab === 'moderation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Peer Sellers List with Suspend/Unsuspend */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#c2953e]" />
              <span>Peer Sellers ({peerSellers.length})</span>
            </h3>

            {peerSellers.length === 0 ? (
              <p className="text-[#6e7d72]">No Peer Sellers registered yet.</p>
            ) : (
              <div className="space-y-3">
                {peerSellers.map((u) => {
                  const stats = getSellerRatingStats(u.account.uid);
                  const suspended = Boolean(u.account.isSuspended);
                  return (
                    <div
                      key={u.account.uid}
                      className={`p-3.5 rounded-xl border space-y-2 ${
                        suspended
                          ? 'bg-[#fef2f2] border-[#fecaca]'
                          : 'bg-[#faf9f6] border-[#eee8db]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-sm text-[#143521]">
                            {u.pii?.businessName || u.account.displayName}
                          </span>
                          <span className="ml-2 text-[#637267]">({u.account.approvalStatus})</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {stats.count > 0 && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#fdf8ec] text-[#9a6f1e] font-bold">
                              <Star className="w-3 h-3 fill-[#c2953e] text-[#c2953e]" />
                              {stats.avg} ({stats.count})
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                              suspended
                                ? 'bg-[#991b1b] text-white'
                                : 'bg-[#ecf7ed] text-[#1e582e]'
                            }`}
                          >
                            {suspended ? 'SUSPENDED' : 'ACTIVE'}
                          </span>
                        </div>
                      </div>

                      {u.pii && (
                        <div className="text-[#5d6a60]">
                          Phone: {u.pii.phone || '—'} · Payout: {u.pii.payoutAccount || '—'}
                        </div>
                      )}

                      {suspended && u.account.suspendedReason && (
                        <div className="text-[#991b1b] font-semibold">
                          Reason: {u.account.suspendedReason}
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2 pt-1">
                        {!suspended && (
                          <input
                            type="text"
                            value={suspendReasons[u.account.uid] || ''}
                            onChange={(e) =>
                              setSuspendReasons((prev) => ({
                                ...prev,
                                [u.account.uid]: e.target.value,
                              }))
                            }
                            placeholder="Suspension reason..."
                            className="flex-1 px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                          />
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            handleToggleSuspension(
                              u.account.uid,
                              !suspended,
                              u.account.displayName
                            )
                          }
                          className={`px-3 py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 min-h-[36px] ${
                            suspended
                              ? 'bg-[#143521] text-white'
                              : 'bg-[#fee2e2] text-[#991b1b] hover:bg-[#fecaca]'
                          }`}
                        >
                          {suspended ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Unsuspend Seller</span>
                            </>
                          ) : (
                            <>
                              <Ban className="w-3.5 h-3.5" />
                              <span>Suspend Seller</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Buyer Reports Queue */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-[#ded7ca] p-5 space-y-3 text-xs">
            <h3 className="text-base font-bold text-[#143521] font-display flex items-center gap-2">
              <Flag className="w-4 h-4 text-[#991b1b]" />
              <span>Private Buyer Reports ({reports.length})</span>
            </h3>

            {reports.length === 0 ? (
              <p className="text-[#6e7d72]">No seller reports submitted.</p>
            ) : (
              <div className="space-y-3">
                {reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="p-3.5 rounded-xl bg-[#faf9f6] border border-[#eee8db] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-[#143521]">{rep.sellerName}</strong> reported by{' '}
                        <span>{rep.reporterName}</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                          rep.status === 'OPEN'
                            ? 'bg-[#fee2e2] text-[#991b1b]'
                            : rep.status === 'RESOLVED'
                            ? 'bg-[#ecf7ed] text-[#1e582e]'
                            : 'bg-[#f4f1ea] text-[#5d6a60]'
                        }`}
                      >
                        {rep.status}
                      </span>
                    </div>

                    <p className="text-[#3f4d42]">{rep.reason}</p>

                    {rep.status === 'OPEN' ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={reportNotes[rep.id] || ''}
                          onChange={(e) =>
                            setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="Resolution note..."
                          className="w-full px-2.5 py-1.5 bg-white border border-[#d6cec0] rounded-lg"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleResolveReport(rep, 'RESOLVED')}
                            className="px-3 py-1.5 font-bold text-white bg-[#143521] rounded-lg"
                          >
                            Mark Resolved
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleResolveReport(rep, 'DISMISSED')}
                            className="px-3 py-1.5 font-bold text-[#5d6a60] bg-white border border-[#d6cec0] rounded-lg"
                          >
                            Dismiss
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleToggleSuspension(rep.sellerId, true, rep.sellerName)}
                            className="px-3 py-1.5 font-bold text-[#991b1b] bg-[#fee2e2] rounded-lg"
                          >
                            Suspend Seller
                          </button>
                        </div>
                      </div>
                    ) : (
                      rep.adminNote && (
                        <div className="text-[#5d6a60] italic">Admin Note: {rep.adminNote}</div>
                      )
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
